//! One run: read what changed, save it, and send what is new.

use crate::groups::Groups;
use crate::loki::{BATCH, Loki, PushError};
use crate::store::{FileVersion, Session, Sleep, Store};
use crate::t3::Senders;
use crate::timeline::{self, Timeline};
use crate::transcript::{self, Transcript, project_of};
use crate::{Ms, sleep};
use anyhow::{Context, Result};
use rayon::prelude::*;
use std::path::{Path, PathBuf};

/// Loki rejects older entries. Confirmed for Grafana Cloud, with a margin for the time a run takes.
const LOKI_MAX_AGE: Ms = 7 * DAY - 600_000;
const DAY: Ms = 24 * 3_600_000;
const GROUPED_PERIOD: Ms = 30 * DAY;
/// Keeps the Mac responsive, and the memory for parsed transcripts small.
const THREADS: usize = 4;
const FILES_AT_ONCE: usize = 64;

pub struct Sources {
    pub transcripts: PathBuf,
    pub t3: PathBuf,
}

struct File {
    path: PathBuf,
    version: FileVersion,
    is_main: bool,
}

#[derive(Debug, Default, PartialEq)]
pub struct Collected {
    pub files: usize,
    pub commands: usize,
}

fn changed_files(root: &Path, store: &Store, rebuild: bool) -> Result<Vec<File>> {
    let known = store.files()?;
    let mut files = Vec::new();
    for (pattern, is_main) in [("*/*.jsonl", true), ("*/*/subagents/**/*.jsonl", false)] {
        let pattern = root.join(pattern);
        for path in glob::glob(pattern.to_str().context("path is not UTF-8")?)? {
            let path = path?;
            let metadata = std::fs::metadata(&path)?;
            let modified = metadata.modified()?.duration_since(std::time::UNIX_EPOCH)?.as_millis() as Ms;
            let version = FileVersion { size: metadata.len() as i64, modified };
            let done = known.get(path.to_string_lossy().as_ref()) == Some(&(version, true));
            if rebuild || !done {
                files.push(File { path, version, is_main });
            }
        }
    }
    Ok(files)
}

/// `sleep_log` is the output of `pmset -g log`.
pub fn collect(
    store: &mut Store,
    sources: &Sources,
    sleep_log: &str,
    now: Ms,
    rebuild: bool,
) -> Result<Collected> {
    store.transaction(|store| store.save_sleep_log(&sleep::parse_log(sleep_log), now))?;
    let sleep = store.sleep(now)?;
    let files = changed_files(&sources.transcripts, store, rebuild)?;
    let senders = Senders::read(&sources.t3)?;
    let pool = rayon::ThreadPoolBuilder::new().num_threads(THREADS).build()?;
    let mut collected = Collected { files: files.len(), commands: 0 };
    for files in files.chunks(FILES_AT_ONCE) {
        let parsed: Vec<(Transcript, Timeline)> = pool.install(|| {
            files.par_iter().map(|file| read(file, &senders, &sleep, now)).collect::<Result<_>>()
        })?;
        collected.commands += parsed.iter().map(|(transcript, _)| transcript.commands.len()).sum::<usize>();
        store.transaction(|store| {
            for (file, (transcript, timeline)) in files.iter().zip(&parsed) {
                save(store, file, transcript, timeline, &sleep)?;
            }
            Ok(())
        })?;
    }
    Ok(collected)
}

fn read(file: &File, senders: &Senders, sleep: &Sleep, now: Ms) -> Result<(Transcript, Timeline)> {
    let transcript = transcript::read(&file.path)?;
    let timeline = if file.is_main {
        let sender = |at| senders.sender(&transcript.session_id, at, now);
        timeline::build(&transcript, sender, &sleep.intervals, now)
    } else {
        Timeline { pieces: Vec::new(), complete: true }
    };
    Ok((transcript, timeline))
}

fn save(
    store: &Store,
    file: &File,
    transcript: &Transcript,
    timeline: &Timeline,
    sleep: &Sleep,
) -> Result<()> {
    let session = Session {
        id: &transcript.session_id,
        agent: if file.is_main { "main" } else { "subagent" },
        project: &project_of(&transcript.cwd),
    };
    if file.is_main && !session.id.is_empty() {
        store.save_states(&session, &timeline.pieces, sleep)?;
    }
    store.save_commands(&session, &transcript.commands, sleep)?;
    store.save_file(&file.path.to_string_lossy(), file.version, timeline.complete)
}

/// Sends what Loki does not have yet. Returns how many events it accepted.
pub fn send(store: &mut Store, loki: &Loki, host: &str, now: Ms) -> Result<usize> {
    store.skip_older_than(now - LOKI_MAX_AGE)?;
    let mut sent = 0;
    let mut rejected = Vec::new();
    let states = store.pending_states()?;
    for rows in states.chunks(BATCH) {
        match loki.push_states(host, rows) {
            Ok(()) => store.mark_states_sent(rows)?,
            Err(PushError::Offline(reason)) => return offline(sent, &reason),
            Err(PushError::Rejected(error)) => {
                rejected.push(error);
                continue;
            }
        }
        sent += rows.len();
    }
    let commands = store.pending_commands()?;
    let groups = Groups::new(store.calls_since(now - GROUPED_PERIOD)?);
    for rows in commands.chunks(BATCH) {
        match loki.push_commands(host, &groups, rows) {
            Ok(()) => store.mark_commands_sent(rows)?,
            Err(PushError::Offline(reason)) => return offline(sent, &reason),
            Err(PushError::Rejected(error)) => {
                rejected.push(error);
                continue;
            }
        }
        sent += rows.len();
    }
    match rejected.into_iter().next() {
        Some(error) => Err(error.context(format!("sent {sent} events, but not all"))),
        None => Ok(sent),
    }
}

fn offline(sent: usize, reason: &str) -> Result<usize> {
    println!("Could not reach Loki, so the next run sends the rest: {reason}");
    Ok(sent)
}
