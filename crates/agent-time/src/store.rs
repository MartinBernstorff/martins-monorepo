use core::time::Duration;
use std::collections::BTreeMap;
use std::fs::{DirBuilder, OpenOptions};
use std::os::unix::fs::{DirBuilderExt as _, OpenOptionsExt as _};

use derive_more::{Display, IntoIterator};
use rusqlite::{Connection, Params, Result as SqlResult, Row, params};

use crate::error::{Location, TrackError};
use crate::file::{FilePath, FileVersion, KnownFile, KnownFiles};
use crate::groups::{TimedCall, TimedCalls};
use crate::identity::{AgentName, CallId, ProjectName, SessionId};
use crate::rows::{Batch, CommandRow, Rows, StateRow};
use crate::sleep::{Change, LoggedSleep, SleepEvent, SleepEvents};
use crate::status::{Completeness, Outcome, Placement, SleepRecord};
use crate::time::{Interval, Intervals, Length, Moment};
use crate::timeline::Pieces;
use crate::transcript::CommandCalls;

#[derive(Clone, Copy, Debug)]
struct Sql(&'static str);

const SCHEMA: Sql = Sql("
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
");

const ADD_STATE_COMMANDS: Sql =
    Sql("ALTER TABLE states ADD COLUMN commands TEXT NOT NULL DEFAULT ''");

const UPSERT_COMMAND: Sql = Sql(
    "INSERT INTO commands VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
     ON CONFLICT (call_id) DO UPDATE SET session_id = excluded.session_id, agent = excluded.agent,
        start_ms = excluded.start_ms, duration_ms = excluded.duration_ms, asleep_ms = excluded.asleep_ms,
        sleep_known = excluded.sleep_known, ok = excluded.ok, backgrounded = excluded.backgrounded,
        names = excluded.names, command = excluded.command, project = excluded.project,
        branch = excluded.branch",
);

const PENDING_COMMANDS: Sql = Sql(
    "SELECT call_id, session_id, agent, start_ms, duration_ms, asleep_ms, sleep_known, ok, backgrounded,
            names, project, branch
     FROM commands WHERE loki = 'pending' ORDER BY start_ms, call_id",
);

const SETTLED_UNTIL: Sql = Sql(
    "SELECT coalesce(max(end_ms) FILTER (WHERE loki = 'too_old'), 0),
            coalesce(max(end_ms) FILTER (WHERE loki = 'sent'), 0)
     FROM states WHERE session_id = ?",
);

#[derive(Clone, Copy, Debug, Display)]
enum Delivery {
    #[display("pending")]
    Pending,
    #[display("sent")]
    Sent,
    #[display("too_old")]
    TooOld,
}

#[derive(Clone, Copy, Debug)]
struct Delivered {
    time: Interval,
    delivery: Delivery,
}

#[derive(Clone, Copy, Debug)]
struct Settled {
    too_old_until: Moment,
    sent_until: Moment,
}

impl Settled {
    fn split(self, time: Interval) -> impl Iterator<Item = Delivered> {
        let old = self.too_old_until.clamp(time.start, time.end);
        let sent = self.sent_until.clamp(old, time.end);
        [
            (time.start, old, Delivery::TooOld),
            (old, sent, Delivery::Sent),
            (sent, time.end, Delivery::Pending),
        ]
        .into_iter()
        .map(|(start, end, delivery)| Delivered {
            time: Interval { start, end },
            delivery,
        })
        .filter(|part| !part.time.is_empty())
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Session {
    pub id: SessionId,
    pub agent: AgentName,
    pub project: ProjectName,
}

#[derive(Debug, Default)]
pub(crate) struct Sleep {
    pub intervals: Intervals,
    pub coverage: Intervals,
}

impl Sleep {
    pub(crate) fn record(&self, time: Interval) -> SleepRecord {
        SleepRecord::from(self.coverage.cover(time))
    }
}

#[derive(Clone, Debug)]
pub(crate) struct CallDuration {
    pub call: CallId,
    pub duration: Length,
}

#[derive(Debug, Default, IntoIterator)]
pub(crate) struct Durations(BTreeMap<CallId, Length>);

impl Durations {
    pub(crate) fn of(&self, call: &CallId) -> Option<Length> {
        self.0.get(call).copied()
    }
}

impl FromIterator<CallDuration> for Durations {
    fn from_iter<Calls>(iter: Calls) -> Self
    where
        Calls: IntoIterator<Item = CallDuration>,
    {
        Self(
            iter.into_iter()
                .map(|call| (call.call, call.duration))
                .collect(),
        )
    }
}

pub(crate) struct Store {
    connection: Connection,
}

impl Store {
    pub(crate) fn open(location: Location) -> Result<Self, TrackError> {
        if let Some(folder) = location.as_ref().parent() {
            DirBuilder::new()
                .recursive(true)
                .mode(0o700)
                .create(folder)?;
        }
        drop(
            OpenOptions::new()
                .create(true)
                .append(true)
                .mode(0o600)
                .open(location.as_ref())?,
        );
        let connection = Connection::open(location.as_ref())
            .map_err(|error| TrackError::DatabaseNotOpened(location, error))?;
        connection.busy_timeout(Duration::from_secs(30))?;
        connection.pragma_update(None, "journal_mode", "WAL")?;
        connection.execute_batch(SCHEMA.0)?;
        if !connection.column_exists(None, "states", "commands")? {
            connection.execute_batch(ADD_STATE_COMMANDS.0)?;
        }
        Ok(Self { connection })
    }

    pub(crate) fn transaction<Output>(
        &self,
        work: impl FnOnce(&Self) -> Result<Output, TrackError>,
    ) -> Result<Output, TrackError> {
        self.connection.execute_batch("BEGIN IMMEDIATE")?;
        let result = work(self);
        self.connection
            .execute_batch(if result.is_ok() { "COMMIT" } else { "ROLLBACK" })?;
        result
    }

    pub(crate) fn files(&self) -> Result<KnownFiles, TrackError> {
        let mut query = self
            .connection
            .prepare("SELECT path, size, modified_ms, complete FROM files")?;
        let files = query.query_map([], |row| {
            Ok(KnownFile {
                path: FilePath::from(row.get::<_, String>(0)?),
                version: FileVersion {
                    size: row.get::<_, i64>(1)?.into(),
                    modified: row.get::<_, i64>(2)?.into(),
                },
                completeness: row.get::<_, bool>(3)?.into(),
            })
        })?;
        Ok(files.collect::<Result<_, _>>()?)
    }

    pub(crate) fn save_file(&self, file: &KnownFile) -> Result<(), TrackError> {
        let _: usize = self.connection.execute(
            "INSERT OR REPLACE INTO files VALUES (?, ?, ?, ?)",
            params![
                file.path.to_string(),
                i64::from(file.version.size),
                i64::from(file.version.modified),
                file.completeness == Completeness::Complete
            ],
        )?;
        Ok(())
    }

    pub(crate) fn save_sleep_log(&self, log: &LoggedSleep, now: Moment) -> Result<(), TrackError> {
        let Some(first) = log.first.map(i64::from) else {
            return Ok(());
        };
        let mut insert = self
            .connection
            .prepare("INSERT OR IGNORE INTO sleep_events VALUES (?, ?)")?;
        for event in &log.events {
            let _: usize =
                insert.execute(params![i64::from(event.at), event.change.to_string()])?;
        }
        let start: i64 = self.connection.query_row(
            "SELECT min(?1, coalesce(min(start_ms), ?1)) FROM sleep_coverage WHERE end_ms >= ?1",
            [first],
            |row| row.get(0),
        )?;
        let _: usize = self
            .connection
            .execute("DELETE FROM sleep_coverage WHERE end_ms >= ?", [first])?;
        let _: usize = self.connection.execute(
            "INSERT INTO sleep_coverage VALUES (?, ?)",
            [start, i64::from(now)],
        )?;
        Ok(())
    }

    pub(crate) fn sleep(&self, now: Moment) -> Result<Sleep, TrackError> {
        let mut periods = self
            .connection
            .prepare("SELECT start_ms, end_ms FROM sleep_coverage ORDER BY 1")?;
        let coverage: Vec<Interval> = periods.query_map([], interval)?.collect::<Result<_, _>>()?;
        let mut intervals = Intervals::default();
        for known in &coverage {
            let events = self.sleep_events(*known)?;
            intervals.extend(events.intervals(known.end.min(now)));
        }
        Ok(Sleep {
            intervals,
            coverage: Intervals::from(coverage),
        })
    }

    fn sleep_events(&self, period: Interval) -> Result<SleepEvents, TrackError> {
        let mut query = self.connection.prepare(
            "SELECT at_ms, event FROM sleep_events WHERE at_ms BETWEEN ? AND ? ORDER BY at_ms, event",
        )?;
        let events = query
            .query_map([i64::from(period.start), i64::from(period.end)], |row| {
                Ok(SleepEvent {
                    at: row.get::<_, i64>(0)?.into(),
                    change: if row.get::<_, String>(1)? == Change::Sleep.to_string() {
                        Change::Sleep
                    } else {
                        Change::Wake
                    },
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(SleepEvents::from(events))
    }

    fn settled(&self, session: &SessionId) -> Result<Settled, TrackError> {
        let settled = self
            .connection
            .query_row(SETTLED_UNTIL.0, [session.as_ref()], |row| {
                Ok(Settled {
                    too_old_until: row.get::<_, i64>(0)?.into(),
                    sent_until: row.get::<_, i64>(1)?.into(),
                })
            })?;
        Ok(settled)
    }

    pub(crate) fn save_states(
        &self,
        session: &Session,
        pieces: &Pieces,
        sleep: &Sleep,
    ) -> Result<(), TrackError> {
        let settled = self.settled(&session.id)?;
        let _: usize = self.connection.execute(
            "DELETE FROM states WHERE session_id = ?",
            [session.id.as_ref()],
        )?;
        let mut insert = self
            .connection
            .prepare("INSERT INTO states VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")?;
        for piece in pieces {
            for part in settled.split(piece.time) {
                let _: usize = insert.execute(params![
                    session.id.to_string(),
                    i64::from(part.time.start),
                    i64::from(part.time.end),
                    piece.state.to_string(),
                    i64::from(piece.wait),
                    session.project.to_string(),
                    piece.branch.to_string(),
                    sleep.record(piece.time) == SleepRecord::Known,
                    part.delivery.to_string(),
                    piece.commands.joined().to_string()
                ])?;
            }
        }
        Ok(())
    }

    pub(crate) fn save_commands(
        &self,
        session: &Session,
        commands: &CommandCalls,
        sleep: &Sleep,
    ) -> Result<(), TrackError> {
        let mut upsert = self.connection.prepare(UPSERT_COMMAND.0)?;
        for command in commands {
            let _: usize = upsert.execute(params![
                command.id.to_string(),
                session.id.to_string(),
                session.agent.to_string(),
                i64::from(command.time.start),
                i64::from(command.time.length()),
                i64::from(sleep.intervals.overlap(command.time)),
                sleep.record(command.time) == SleepRecord::Known,
                command.outcome == Outcome::Success,
                command.placement == Placement::Background,
                command.names.joined().to_string(),
                command.text.to_string(),
                session.project.to_string(),
                command.branch.to_string()
            ])?;
        }
        Ok(())
    }

    pub(crate) fn skip_older_than(&self, oldest: Moment) -> Result<(), TrackError> {
        for table in ["states", "commands"] {
            let _: usize = self.connection.execute(
                &format!(
                    "UPDATE {table} SET loki = 'too_old' WHERE loki = 'pending' AND start_ms < ?"
                ),
                [i64::from(oldest)],
            )?;
        }
        Ok(())
    }

    pub(crate) fn pending_states(&self) -> Result<Rows<StateRow>, TrackError> {
        self.states(Sql("loki = 'pending'"), [])
    }

    pub(crate) fn states_between(&self, time: Interval) -> Result<Rows<StateRow>, TrackError> {
        self.states(
            Sql("start_ms < ? AND end_ms > ?"),
            [i64::from(time.end), i64::from(time.start)],
        )
    }

    fn states(&self, filter: Sql, values: impl Params) -> Result<Rows<StateRow>, TrackError> {
        let mut query = self.connection.prepare(&format!(
            "SELECT start_ms, end_ms, session_id, state, wait_ms, project, branch, sleep_known, commands
             FROM states WHERE {} ORDER BY start_ms, session_id",
            filter.0
        ))?;
        let rows = query
            .query_map(values, state_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Rows::from(rows))
    }

    pub(crate) fn pending_commands(&self) -> Result<Rows<CommandRow>, TrackError> {
        let mut query = self.connection.prepare(PENDING_COMMANDS.0)?;
        let rows = query
            .query_map([], command_row)?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Rows::from(rows))
    }

    pub(crate) fn calls_since(&self, start: Moment) -> Result<TimedCalls, TrackError> {
        let mut query = self
            .connection
            .prepare("SELECT names, duration_ms - asleep_ms FROM commands WHERE start_ms >= ?")?;
        let calls = query
            .query_map([i64::from(start)], |row| {
                Ok(TimedCall {
                    names: row.get::<_, String>(0)?.into(),
                    awake: row.get::<_, i64>(1)?.into(),
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(TimedCalls::from(calls))
    }

    pub(crate) fn command_durations(&self) -> Result<Durations, TrackError> {
        let mut query = self
            .connection
            .prepare("SELECT call_id, duration_ms FROM commands")?;
        let durations = query
            .query_map([], |row| {
                Ok(CallDuration {
                    call: row.get::<_, String>(0)?.into(),
                    duration: row.get::<_, i64>(1)?.into(),
                })
            })?
            .collect::<Result<_, _>>()?;
        Ok(durations)
    }

    pub(crate) fn mark_states_sent(&self, rows: &Batch<'_, StateRow>) -> Result<(), TrackError> {
        self.transaction(|store| {
            let mut update = store
                .connection
                .prepare("UPDATE states SET loki = 'sent' WHERE session_id = ? AND start_ms = ?")?;
            for row in rows.iter() {
                let _: usize =
                    update.execute(params![row.session.to_string(), i64::from(row.time.start)])?;
            }
            Ok(())
        })
    }

    pub(crate) fn mark_commands_sent(
        &self,
        rows: &Batch<'_, CommandRow>,
    ) -> Result<(), TrackError> {
        self.transaction(|store| {
            let mut update = store
                .connection
                .prepare("UPDATE commands SET loki = 'sent' WHERE call_id = ?")?;
            for row in rows.iter() {
                let _: usize = update.execute([row.call.as_ref()])?;
            }
            Ok(())
        })
    }
}

fn interval(row: &Row<'_>) -> SqlResult<Interval> {
    Ok(Interval {
        start: row.get::<_, i64>(0)?.into(),
        end: row.get::<_, i64>(1)?.into(),
    })
}

fn state_row(row: &Row<'_>) -> SqlResult<StateRow> {
    Ok(StateRow {
        time: interval(row)?,
        session: row.get::<_, String>(2)?.into(),
        state: row.get::<_, String>(3)?.into(),
        wait: row.get::<_, i64>(4)?.into(),
        project: row.get::<_, String>(5)?.into(),
        branch: row.get::<_, String>(6)?.into(),
        sleep: row.get::<_, bool>(7)?.into(),
        commands: row.get::<_, String>(8)?.into(),
    })
}

fn command_row(row: &Row<'_>) -> SqlResult<CommandRow> {
    Ok(CommandRow {
        call: row.get::<_, String>(0)?.into(),
        session: row.get::<_, String>(1)?.into(),
        agent: row.get::<_, String>(2)?.into(),
        start: row.get::<_, i64>(3)?.into(),
        duration: row.get::<_, i64>(4)?.into(),
        asleep: row.get::<_, i64>(5)?.into(),
        sleep: row.get::<_, bool>(6)?.into(),
        outcome: row.get::<_, bool>(7)?.into(),
        placement: row.get::<_, bool>(8)?.into(),
        names: row.get::<_, String>(9)?.into(),
        project: row.get::<_, String>(10)?.into(),
        branch: row.get::<_, String>(11)?.into(),
    })
}

#[cfg(test)]
mod tests {
    use tempfile::{TempDir, tempdir};

    use super::*;
    use crate::naming::CommandNames;
    use crate::timeline::{Piece, State};

    struct Sandbox {
        store: Store,
        _folder: TempDir,
    }

    fn sandbox() -> Sandbox {
        let folder = tempdir().unwrap();
        Sandbox {
            store: Store::open(folder.path().join("a/b.sqlite").into()).unwrap(),
            _folder: folder,
        }
    }

    fn session() -> Session {
        Session {
            id: "s".into(),
            agent: "main".into(),
            project: ProjectName::from("p"),
        }
    }

    fn span(start: Moment, end: Moment) -> Interval {
        Interval { start, end }
    }

    fn piece(start: Moment, end: Moment, state: State) -> Piece {
        let time = span(start, end);
        Piece {
            time,
            state,
            wait: time.length(),
            branch: "b".into(),
            commands: CommandNames::default(),
        }
    }

    fn pending(store: &Store) -> Intervals {
        let times = store.pending_states().unwrap();
        Intervals::from(times.into_iter().map(|row| row.time).collect::<Vec<_>>())
    }

    fn mark_all_sent(store: &Store) {
        for batch in store.pending_states().unwrap().batches() {
            store.mark_states_sent(&batch).unwrap();
        }
    }

    #[test]
    fn never_sends_the_same_time_twice() {
        let Sandbox { store, _folder } = sandbox();
        let save = |pieces: Vec<Piece>| {
            store
                .save_states(&session(), &pieces.into(), &Sleep::default())
                .unwrap();
        };
        save(vec![piece(0.into(), 10.into(), State::Model)]);
        save(vec![piece(0.into(), 10.into(), State::Model)]);
        assert_eq!(pending(&store), vec![span(0.into(), 10.into())].into());
        mark_all_sent(&store);

        save(vec![
            piece(0.into(), 15.into(), State::Model),
            piece(15.into(), 20.into(), State::Tool),
        ]);
        assert_eq!(
            pending(&store),
            vec![span(10.into(), 15.into()), span(15.into(), 20.into())].into()
        );
    }

    #[test]
    fn sleep_survives_a_shorter_log_but_not_a_hole() {
        let Sandbox { store, _folder } = sandbox();
        let save = |first: i64, events: Vec<(i64, Change)>, now: i64| {
            let log = LoggedSleep {
                first: Some(first.into()),
                events: events
                    .into_iter()
                    .map(|(at, change)| SleepEvent {
                        at: at.into(),
                        change,
                    })
                    .collect::<Vec<_>>()
                    .into(),
            };
            store.save_sleep_log(&log, now.into()).unwrap();
        };
        save(0, vec![(10, Change::Sleep), (20, Change::Wake)], 50);
        save(30, vec![(60, Change::Sleep)], 100);
        save(200, vec![(210, Change::Wake), (220, Change::Sleep)], 230);
        let sleep = store.sleep(230.into()).unwrap();
        assert_eq!(
            sleep.coverage,
            vec![span(0.into(), 100.into()), span(200.into(), 230.into())].into()
        );
        assert_eq!(
            sleep.intervals,
            vec![
                span(10.into(), 20.into()),
                span(60.into(), 100.into()),
                span(220.into(), 230.into())
            ]
            .into()
        );
        assert_eq!(sleep.record(span(5.into(), 100.into())), SleepRecord::Known);
        assert_eq!(
            sleep.record(span(90.into(), 210.into())),
            SleepRecord::Unknown
        );
    }

    #[test]
    fn gives_up_on_rows_that_loki_rejects() {
        let Sandbox { store, _folder } = sandbox();
        let pieces = Pieces::from(vec![
            piece(0.into(), 10.into(), State::Model),
            piece(10.into(), 20.into(), State::Tool),
        ]);
        let save = || {
            store
                .save_states(&session(), &pieces, &Sleep::default())
                .unwrap();
        };
        save();
        store.skip_older_than(10.into()).unwrap();
        save();
        assert_eq!(pending(&store), vec![span(10.into(), 20.into())].into());

        mark_all_sent(&store);
        save();
        let times = |filter: Sql| store.states(filter, []).unwrap().into_iter().count();
        assert_eq!(times(Sql("loki = 'too_old'")), 1);
        assert_eq!(times(Sql("loki = 'sent'")), 1);
    }

    #[test]
    fn a_database_from_before_states_had_commands_is_upgraded() {
        let folder = tempdir().unwrap();
        let path = folder.path().join("old.sqlite");
        let old = SCHEMA.0.replace(" commands TEXT NOT NULL DEFAULT '',", "");
        let connection = Connection::open(&path).unwrap();
        connection.execute_batch(&old).unwrap();
        let _: usize = connection
            .execute(
                "INSERT INTO states VALUES ('s', 0, 10, 'model', 10, 'p', 'b', 1, 'sent')",
                [],
            )
            .unwrap();
        for _ in 0_i32..2_i32 {
            let store = Store::open(path.clone().into()).unwrap();
            let rows = store.states(Sql("loki = 'sent'"), []).unwrap();
            let commands: Vec<_> = rows.into_iter().map(|row| row.commands).collect();
            assert_eq!(commands, ["".into()]);
        }
    }
}
