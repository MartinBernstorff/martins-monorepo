use core::time::Duration;
use std::collections::BTreeMap;

use rusqlite::{Connection, OpenFlags};

use crate::error::{Location, TrackError};
use crate::identity::{CallId, SessionId};
use crate::report::Since;
use crate::store::{CallDuration, Durations};
use crate::time::{Length, Moment};
use crate::timeline::Sender;

#[derive(Clone, Copy, Debug)]
struct Message {
    started: Moment,
    sender: Sender,
}

#[derive(Debug, Default)]
struct Messages(Vec<Message>);

#[derive(Debug, Default)]
pub(crate) struct Senders(BTreeMap<SessionId, Messages>);

pub(crate) struct T3Database {
    connection: Connection,
}

impl T3Database {
    pub(crate) fn open(location: Location) -> Result<Self, TrackError> {
        let connection =
            Connection::open_with_flags(location.as_ref(), OpenFlags::SQLITE_OPEN_READ_ONLY)
                .map_err(|error| TrackError::DatabaseNotOpened(location, error))?;
        connection.busy_timeout(Duration::from_secs(30))?;
        Ok(Self { connection })
    }

    pub(crate) fn senders(&self) -> Result<Senders, TrackError> {
        let mut query = self.connection.prepare(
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
        let mut senders = Senders::default();
        while let Some(row) = rows.next()? {
            let session: Option<String> = row.get(0)?;
            let started: String = row.get(1)?;
            let created_by: Option<String> = row.get(2)?;
            if let Some(id) = session
                && let Ok(at) = started.parse()
            {
                let sender = match created_by.as_deref() {
                    Some("user") => Sender::Human,
                    Some(_) => Sender::External,
                    None => Sender::Unknown,
                };
                senders.add(
                    SessionId::from(id),
                    Message {
                        started: at,
                        sender,
                    },
                );
            }
        }
        Ok(senders.sorted())
    }

    pub(crate) fn command_durations(&self, since: &Since) -> Result<Durations, TrackError> {
        let mut query = self.connection.prepare(
            "SELECT json_extract(payload_json, '$.nativeItemRef.nativeId'),
                    json_extract(payload_json, '$.startedAt'), json_extract(payload_json, '$.completedAt')
             FROM orchestration_v2_projection_turn_items
             WHERE type = 'command_execution' AND updated_at > ?",
        )?;
        let mut rows = query.query([since.to_string()])?;
        let mut durations = Vec::new();
        while let Some(row) = rows.next()? {
            let call: Option<String> = row.get(0)?;
            let started: Option<String> = row.get(1)?;
            let completed: Option<String> = row.get(2)?;
            if let (Some(id), Some(Ok(start)), Some(Ok(end))) = (
                call,
                started.map(|text| text.parse::<Moment>()),
                completed.map(|text| text.parse::<Moment>()),
            ) {
                durations.push(CallDuration {
                    call: CallId::from(id),
                    duration: end.since(start),
                });
            }
        }
        Ok(durations.into_iter().collect())
    }
}

impl Senders {
    fn add(&mut self, session: SessionId, message: Message) {
        self.0.entry(session).or_default().0.push(message);
    }

    fn sorted(mut self) -> Self {
        for messages in self.0.values_mut() {
            messages.0.sort_by_key(|message| message.started);
        }
        self
    }

    pub(crate) fn sender(&self, session: &SessionId, at: Moment, now: Moment) -> Sender {
        let latest_start = at.plus(Length::of_seconds::<2>());
        let latest = self.0.get(session).and_then(|messages| {
            let later = messages
                .0
                .partition_point(|message| message.started <= latest_start);
            messages.0.get(..later)?.last()
        });
        match latest {
            Some(message) if at.since(message.started) < Length::of_minutes::<2>() => {
                message.sender
            }
            Some(_) | None if now.since(at) < Length::of_minutes::<10>() => Sender::Pending,
            Some(_) | None => Sender::Unknown,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn matches_a_message_to_the_latest_run_before_it() {
        let mut unsorted = Senders::default();
        for (at, sender) in [(500_000, Sender::External), (1_000, Sender::Human)] {
            let started = Moment::from(at);
            unsorted.add("s".into(), Message { started, sender });
        }
        let senders = unsorted.sorted();
        let now = Moment::from(10_000_000);
        let sender = |session: &str, at: i64| senders.sender(&session.into(), at.into(), now);
        assert_eq!(sender("s", 1_500), Sender::Human);
        assert_eq!(sender("s", 499_000), Sender::External);
        assert_eq!(sender("s", 300_000), Sender::Unknown);
        assert_eq!(sender("other", 1_500), Sender::Unknown);
        assert_eq!(sender("other", 9_999_000), Sender::Pending);
    }
}
