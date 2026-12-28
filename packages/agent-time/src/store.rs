//! The local database, which keeps everything.

use crate::sleep::Event;
use crate::timeline::Piece;
use crate::transcript::CommandCall;
use crate::{Interval, Ms, overlap_with_all};
use anyhow::{Context, Result};
use rusqlite::{Connection, Row, params};
use std::collections::HashMap;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::Path;

const SCHEMA: &str = "
CREATE TABLE IF NOT EXISTS files (
    path TEXT PRIMARY KEY, size INTEGER NOT NULL, modified_ms INTEGER NOT NULL, complete INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS states (
    session_id TEXT NOT NULL, start_ms INTEGER NOT NULL, end_ms INTEGER NOT NULL, state TEXT NOT NULL,
    wait_ms INTEGER NOT NULL, project TEXT NOT NULL, branch TEXT NOT NULL, sleep_known INTEGER NOT NULL,
    loki TEXT NOT NULL, commands TEXT NOT NULL DEFAULT '', PRIMARY KEY (session_id, start_ms)
) STRICT;
CREATE TABLE IF NOT EXISTS commands (
    call_id TEXT PRIMARY KEY, session_id TEXT NOT NULL, agent TEXT NOT NULL, start_ms INTEGER NOT NULL,
    duration_ms INTEGER NOT NULL, asleep_ms INTEGER NOT NULL, sleep_known INTEGER NOT NULL,
    ok INTEGER NOT NULL, backgrounded INTEGER NOT NULL, names TEXT NOT NULL, command TEXT NOT NULL,
    project TEXT NOT NULL, branch TEXT NOT NULL, loki TEXT NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS sleep_events (
    at_ms INTEGER NOT NULL, event TEXT NOT NULL, PRIMARY KEY (at_ms, event)
) STRICT;
CREATE TABLE IF NOT EXISTS sleep_coverage (start_ms INTEGER PRIMARY KEY, end_ms INTEGER NOT NULL) STRICT;
CREATE INDEX IF NOT EXISTS states_loki ON states (loki, start_ms);
CREATE INDEX IF NOT EXISTS commands_loki ON commands (loki, start_ms);
";

/// Whether Loki has a row: `pending`, `sent`, or `too_old` to be accepted.
const PENDING: &str = "pending";
const SENT: &str = "sent";
const TOO_OLD: &str = "too_old";
pub const NAME_SEPARATOR: &str = " | ";

pub struct Store {
    connection: Connection,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct FileVersion {
    pub size: i64,
    pub modified: Ms,
}

pub struct Session<'a> {
    pub id: &'a str,
    pub agent: &'a str,
    pub project: &'a str,
}

/// When the Mac slept, and when that is known.
#[derive(Debug, Default)]
pub struct Sleep {
    pub intervals: Vec<Interval>,
    pub coverage: Vec<Interval>,
}

impl Sleep {
    fn covers(&self, time: Interval) -> bool {
        self.coverage.iter().any(|known| known.start <= time.start && time.end <= known.end)
    }
}

#[derive(Debug, PartialEq)]
pub struct StateRow {
    pub session_id: String,
    pub time: Interval,
    pub state: String,
    pub wait: Ms,
    pub project: String,
    pub branch: String,
    pub sleep_known: bool,
    pub commands: String,
}

/// Has no command text, so that nothing can send it.
#[derive(Debug, PartialEq)]
pub struct CommandRow {
    pub call_id: String,
    pub session_id: String,
    pub agent: String,
    pub start: Ms,
    pub duration: Ms,
    pub asleep: Ms,
    pub sleep_known: bool,
    pub ok: bool,
    pub backgrounded: bool,
    pub names: String,
    pub project: String,
    pub branch: String,
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        // Commands can contain secrets, so only the user can read the database.
        if let Some(folder) = path.parent() {
            std::fs::DirBuilder::new().recursive(true).mode(0o700).create(folder)?;
        }
        std::fs::OpenOptions::new().create(true).append(true).mode(0o600).open(path)?;
        let connection = Connection::open(path).with_context(|| format!("open {}", path.display()))?;
        connection.busy_timeout(std::time::Duration::from_secs(30))?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.execute_batch(SCHEMA)?;
        // Databases from before states had commands.
        if !connection.column_exists(None, "states", "commands")? {
            connection.execute_batch("ALTER TABLE states ADD COLUMN commands TEXT NOT NULL DEFAULT ''")?;
        }
        Ok(Self { connection })
    }

    /// Runs `work` in one transaction, so a run that stops halfway leaves nothing behind.
    pub fn transaction<T>(&mut self, work: impl FnOnce(&Store) -> Result<T>) -> Result<T> {
        self.connection.execute_batch("BEGIN IMMEDIATE")?;
        let result = work(self);
        self.connection.execute_batch(if result.is_ok() { "COMMIT" } else { "ROLLBACK" })?;
        result
    }

    pub fn files(&self) -> Result<HashMap<String, (FileVersion, bool)>> {
        let mut query = self.connection.prepare("SELECT path, size, modified_ms, complete FROM files")?;
        let rows = query.query_map([], |row| {
            Ok((row.get(0)?, (FileVersion { size: row.get(1)?, modified: row.get(2)? }, row.get(3)?)))
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn save_file(&self, path: &str, version: FileVersion, complete: bool) -> Result<()> {
        self.connection
            .prepare_cached("INSERT OR REPLACE INTO files VALUES (?, ?, ?, ?)")?
            .execute(params![path, version.size, version.modified, complete])?;
        Ok(())
    }

    pub fn save_sleep_log(&self, log: &crate::sleep::Log, now: Ms) -> Result<()> {
        let Some(first) = log.first else { return Ok(()) };
        let mut insert = self.connection.prepare("INSERT OR IGNORE INTO sleep_events VALUES (?, ?)")?;
        for (at, event) in &log.events {
            insert.execute(params![at, if *event == Event::Sleep { "sleep" } else { "wake" }])?;
        }
        // Joins the periods that overlap this one.
        let start: Ms = self.connection.query_row(
            "SELECT min(?1, coalesce(min(start_ms), ?1)) FROM sleep_coverage WHERE end_ms >= ?1",
            [first],
            |row| row.get(0),
        )?;
        self.connection.execute("DELETE FROM sleep_coverage WHERE end_ms >= ?", [first])?;
        self.connection.execute("INSERT INTO sleep_coverage VALUES (?, ?)", [start, now])?;
        Ok(())
    }

    pub fn sleep(&self, now: Ms) -> Result<Sleep> {
        let mut query = self.connection.prepare("SELECT start_ms, end_ms FROM sleep_coverage ORDER BY 1")?;
        let coverage: Vec<Interval> = query
            .query_map([], |row| Ok(Interval { start: row.get(0)?, end: row.get(1)? }))?
            .collect::<rusqlite::Result<_>>()?;
        let mut query = self.connection.prepare(
            "SELECT at_ms, event FROM sleep_events WHERE at_ms BETWEEN ? AND ? ORDER BY at_ms, event",
        )?;
        let mut intervals = Vec::new();
        // A sleep cannot span two periods: what happened between them is unknown.
        for known in &coverage {
            let events: Vec<(Ms, Event)> = query
                .query_map([known.start, known.end], |row| {
                    let event = if row.get::<_, String>(1)? == "sleep" { Event::Sleep } else { Event::Wake };
                    Ok((row.get(0)?, event))
                })?
                .collect::<rusqlite::Result<_>>()?;
            intervals.extend(crate::sleep::intervals(&events, known.end.min(now)));
        }
        Ok(Sleep { intervals, coverage })
    }

    /// Replaces the session's states. Time that Loki already has is never sent again.
    pub fn save_states(&self, session: &Session, pieces: &[Piece], sleep: &Sleep) -> Result<()> {
        // Both only ever grow, and what is too old comes before what was sent.
        let (too_old_until, sent_until): (Ms, Ms) = self
            .connection
            .prepare_cached(
                "SELECT coalesce(max(end_ms) FILTER (WHERE loki = 'too_old'), 0),
                        coalesce(max(end_ms) FILTER (WHERE loki = 'sent'), 0)
                 FROM states WHERE session_id = ?",
            )?
            .query_row([session.id], |row| Ok((row.get(0)?, row.get(1)?)))?;
        self.connection.prepare_cached("DELETE FROM states WHERE session_id = ?")?.execute([session.id])?;
        let mut insert =
            self.connection.prepare_cached("INSERT INTO states VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")?;
        for piece in pieces {
            let Interval { start, end } = piece.time;
            let old = too_old_until.clamp(start, end);
            let sent = sent_until.clamp(old, end);
            for (start, end, loki) in [(start, old, TOO_OLD), (old, sent, SENT), (sent, end, PENDING)] {
                if end > start {
                    insert.execute(params![
                        session.id,
                        start,
                        end,
                        piece.state.name(),
                        piece.wait,
                        session.project,
                        piece.branch,
                        sleep.covers(piece.time),
                        loki,
                        piece.commands.join(NAME_SEPARATOR)
                    ])?;
                }
            }
        }
        Ok(())
    }

    pub fn save_commands(&self, session: &Session, commands: &[CommandCall], sleep: &Sleep) -> Result<()> {
        let mut upsert = self.connection.prepare_cached(
            "INSERT INTO commands VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
             ON CONFLICT (call_id) DO UPDATE SET session_id = excluded.session_id, agent = excluded.agent,
                start_ms = excluded.start_ms, duration_ms = excluded.duration_ms, asleep_ms = excluded.asleep_ms,
                sleep_known = excluded.sleep_known, ok = excluded.ok, backgrounded = excluded.backgrounded,
                names = excluded.names, command = excluded.command, project = excluded.project,
                branch = excluded.branch",
        )?;
        for command in commands {
            upsert.execute(params![
                command.id,
                session.id,
                session.agent,
                command.time.start,
                command.time.end - command.time.start,
                overlap_with_all(command.time, &sleep.intervals),
                sleep.covers(command.time),
                command.ok,
                command.backgrounded,
                command.names.join(NAME_SEPARATOR),
                command.text,
                session.project,
                command.branch
            ])?;
        }
        Ok(())
    }

    /// Gives up on rows from before `oldest`, which Loki rejects.
    pub fn skip_older_than(&self, oldest: Ms) -> Result<usize> {
        let mut skipped = 0;
        for table in ["states", "commands"] {
            let sql =
                format!("UPDATE {table} SET loki = '{TOO_OLD}' WHERE loki = '{PENDING}' AND start_ms < ?");
            skipped += self.connection.execute(&sql, [oldest])?;
        }
        Ok(skipped)
    }

    pub fn pending_states(&self) -> Result<Vec<StateRow>> {
        self.states("loki = 'pending'", [])
    }

    pub fn states_between(&self, time: Interval) -> Result<Vec<StateRow>> {
        self.states("start_ms < ? AND end_ms > ?", [time.end, time.start])
    }

    fn states(&self, filter: &str, params: impl rusqlite::Params) -> Result<Vec<StateRow>> {
        let mut query = self.connection.prepare(&format!(
            "SELECT session_id, start_ms, end_ms, state, wait_ms, project, branch, sleep_known, commands
             FROM states WHERE {filter} ORDER BY start_ms, session_id"
        ))?;
        let rows = query.query_map(params, |row: &Row| {
            Ok(StateRow {
                session_id: row.get(0)?,
                time: Interval { start: row.get(1)?, end: row.get(2)? },
                state: row.get(3)?,
                wait: row.get(4)?,
                project: row.get(5)?,
                branch: row.get(6)?,
                sleep_known: row.get(7)?,
                commands: row.get(8)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn pending_commands(&self) -> Result<Vec<CommandRow>> {
        let mut query = self.connection.prepare(
            "SELECT call_id, session_id, agent, start_ms, duration_ms, asleep_ms, sleep_known, ok, backgrounded,
                    names, project, branch
             FROM commands WHERE loki = 'pending' ORDER BY start_ms, call_id",
        )?;
        let rows = query.query_map([], |row| {
            Ok(CommandRow {
                call_id: row.get(0)?,
                session_id: row.get(1)?,
                agent: row.get(2)?,
                start: row.get(3)?,
                duration: row.get(4)?,
                asleep: row.get(5)?,
                sleep_known: row.get(6)?,
                ok: row.get(7)?,
                backgrounded: row.get(8)?,
                names: row.get(9)?,
                project: row.get(10)?,
                branch: row.get(11)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Names and time awake of every call since `start`.
    pub fn calls_since(&self, start: Ms) -> Result<Vec<(String, Ms)>> {
        let mut query = self
            .connection
            .prepare("SELECT names, duration_ms - asleep_ms FROM commands WHERE start_ms >= ?")?;
        let rows = query.query_map([start], |row| Ok((row.get(0)?, row.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn command_durations(&self) -> Result<HashMap<String, Ms>> {
        let mut query = self.connection.prepare("SELECT call_id, duration_ms FROM commands")?;
        let rows = query.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn mark_states_sent(&mut self, rows: &[StateRow]) -> Result<()> {
        self.transaction(|store| {
            let sql = format!("UPDATE states SET loki = '{SENT}' WHERE session_id = ? AND start_ms = ?");
            let mut update = store.connection.prepare(&sql)?;
            for row in rows {
                update.execute(params![row.session_id, row.time.start])?;
            }
            Ok(())
        })
    }

    pub fn mark_commands_sent(&mut self, rows: &[CommandRow]) -> Result<()> {
        self.transaction(|store| {
            let sql = format!("UPDATE commands SET loki = '{SENT}' WHERE call_id = ?");
            let mut update = store.connection.prepare(&sql)?;
            for row in rows {
                update.execute([&row.call_id])?;
            }
            Ok(())
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::sleep::Log;
    use crate::timeline::State;

    const SESSION: Session = Session { id: "s", agent: "main", project: "p" };

    fn store() -> (tempfile::TempDir, Store) {
        let folder = tempfile::tempdir().unwrap();
        let store = Store::open(&folder.path().join("a/b.sqlite")).unwrap();
        (folder, store)
    }

    fn piece(start: Ms, end: Ms, state: State) -> Piece {
        Piece {
            time: Interval { start, end },
            state,
            wait: end - start,
            branch: String::new(),
            commands: Vec::new(),
        }
    }

    fn pending(store: &Store) -> Vec<(Ms, Ms)> {
        store.pending_states().unwrap().iter().map(|row| (row.time.start, row.time.end)).collect()
    }

    #[test]
    fn never_sends_the_same_time_twice() {
        let (_folder, mut store) = store();
        let sleep = Sleep::default();
        store.save_states(&SESSION, &[piece(0, 10, State::Model)], &sleep).unwrap();
        store.save_states(&SESSION, &[piece(0, 10, State::Model)], &sleep).unwrap();
        let rows = store.pending_states().unwrap();
        assert_eq!(pending(&store), [(0, 10)]);
        store.mark_states_sent(&rows).unwrap();

        let grown = [piece(0, 15, State::Model), piece(15, 20, State::Tool)];
        store.save_states(&SESSION, &grown, &sleep).unwrap();
        assert_eq!(pending(&store), [(10, 15), (15, 20)]);
    }

    #[test]
    fn sleep_survives_a_shorter_log_but_not_a_hole() {
        let (_folder, store) = store();
        let log = |first, events: &[(Ms, Event)]| Log { first: Some(first), events: events.to_vec() };
        store.save_sleep_log(&log(0, &[(10, Event::Sleep), (20, Event::Wake)]), 50).unwrap();
        store.save_sleep_log(&log(30, &[(60, Event::Sleep)]), 100).unwrap();
        store.save_sleep_log(&log(200, &[(210, Event::Wake), (220, Event::Sleep)]), 230).unwrap();
        let sleep = store.sleep(230).unwrap();
        let span = |start, end| Interval { start, end };
        assert_eq!(sleep.coverage, [span(0, 100), span(200, 230)]);
        assert_eq!(sleep.intervals, [span(10, 20), span(60, 100), span(220, 230)]);
        assert!(sleep.covers(span(5, 100)));
        assert!(!sleep.covers(span(90, 210)));
    }

    #[test]
    fn gives_up_on_rows_that_loki_rejects() {
        let (_folder, mut store) = store();
        let pieces = [piece(0, 10, State::Model), piece(10, 20, State::Tool)];
        store.save_states(&SESSION, &pieces, &Sleep::default()).unwrap();
        assert_eq!(store.skip_older_than(10).unwrap(), 1);
        store.save_states(&SESSION, &pieces, &Sleep::default()).unwrap();
        assert_eq!(pending(&store), [(10, 20)]);

        store.mark_states_sent(&store.pending_states().unwrap()).unwrap();
        store.save_states(&SESSION, &pieces, &Sleep::default()).unwrap();
        assert_eq!(store.states("loki = 'too_old'", []).unwrap().len(), 1);
        assert_eq!(store.states("loki = 'sent'", []).unwrap().len(), 1);
    }
}
