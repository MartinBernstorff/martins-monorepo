//! Who sent each message, and when each command ran, according to T3 Code.

use crate::Ms;
use crate::timeline::Sender;
use crate::transcript::parse_time;
use anyhow::{Context, Result};
use rusqlite::{Connection, OpenFlags};
use std::collections::HashMap;
use std::path::Path;

/// A message reaches the transcript shortly after its run starts.
const CLOCK_SLACK: Ms = 2_000;
const MAX_DELAY: Ms = 120_000;
/// How long to wait for a missing message before calling its sender unknown.
const GRACE: Ms = 600_000;

#[derive(Debug, Default)]
pub struct Senders {
    by_session: HashMap<String, Vec<(Ms, Sender)>>,
}

fn open(path: &Path) -> Result<Connection> {
    let connection = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .with_context(|| format!("open {}", path.display()))?;
    connection.busy_timeout(std::time::Duration::from_secs(30))?;
    Ok(connection)
}

impl Senders {
    pub fn read(path: &Path) -> Result<Self> {
        let connection = open(path)?;
        let mut query = connection.prepare(
            "SELECT json_extract(thread.payload_json, '$.nativeThreadRef.nativeId'),
                    coalesce(json_extract(run.payload_json, '$.startedAt'), run.requested_at),
                    json_extract(message.payload_json, '$.createdBy')
             FROM orchestration_v2_projection_runs run
             JOIN orchestration_v2_projection_provider_threads thread
               ON thread.provider_thread_id = run.provider_thread_id
             JOIN orchestration_v2_projection_messages message
               ON message.message_id = json_extract(run.payload_json, '$.userMessageId')",
        )?;
        let mut rows = query.query([])?;
        let mut messages = Vec::new();
        while let Some(row) = rows.next()? {
            let session: Option<String> = row.get(0)?;
            let started: String = row.get(1)?;
            let created_by: Option<String> = row.get(2)?;
            let (Some(session), Some(at)) = (session, parse_time(&started)) else { continue };
            let sender = match created_by.as_deref() {
                Some("user") => Sender::Human,
                Some(_) => Sender::External,
                None => Sender::Unknown,
            };
            messages.push((session, at, sender));
        }
        Ok(Self::new(messages))
    }

    fn new(messages: Vec<(String, Ms, Sender)>) -> Self {
        let mut by_session: HashMap<String, Vec<(Ms, Sender)>> = HashMap::new();
        for (session, at, sender) in messages {
            by_session.entry(session).or_default().push((at, sender));
        }
        for messages in by_session.values_mut() {
            messages.sort_by_key(|(at, _)| *at);
        }
        Self { by_session }
    }

    pub fn sender(&self, session: &str, at: Ms, now: Ms) -> Sender {
        let messages = self.by_session.get(session).map_or(&[][..], Vec::as_slice);
        let last = messages.partition_point(|(started, _)| *started <= at + CLOCK_SLACK).checked_sub(1);
        match last.map(|last| messages[last]) {
            Some((started, sender)) if at - started < MAX_DELAY => sender,
            _ if now - at < GRACE => Sender::Pending,
            _ => Sender::Unknown,
        }
    }
}

/// Command durations by tool call ID, for comparing with ours.
pub fn command_durations(path: &Path, since: &str) -> Result<HashMap<String, Ms>> {
    let connection = open(path)?;
    let mut query = connection.prepare(
        "SELECT json_extract(payload_json, '$.nativeItemRef.nativeId'),
                json_extract(payload_json, '$.startedAt'), json_extract(payload_json, '$.completedAt')
         FROM orchestration_v2_projection_turn_items
         WHERE type = 'command_execution' AND updated_at > ?",
    )?;
    let mut rows = query.query([since])?;
    let mut durations = HashMap::new();
    while let Some(row) = rows.next()? {
        let values: (Option<String>, Option<String>, Option<String>) =
            (row.get(0)?, row.get(1)?, row.get(2)?);
        if let (Some(id), Some(start), Some(end)) = values
            && let (Some(start), Some(end)) = (parse_time(&start), parse_time(&end))
        {
            durations.insert(id, end - start);
        }
    }
    Ok(durations)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_a_message_to_the_latest_run_before_it() {
        let run = |at, sender| ("s".to_owned(), at, sender);
        let senders = Senders::new(vec![run(500_000, Sender::External), run(1_000, Sender::Human)]);
        let now = 10_000_000;
        assert_eq!(senders.sender("s", 1_500, now), Sender::Human);
        assert_eq!(senders.sender("s", 499_000, now), Sender::External);
        assert_eq!(senders.sender("s", 300_000, now), Sender::Unknown);
        assert_eq!(senders.sender("other", 1_500, now), Sender::Unknown);
        assert_eq!(senders.sender("other", now - 1_000, now), Sender::Pending);
    }
}
