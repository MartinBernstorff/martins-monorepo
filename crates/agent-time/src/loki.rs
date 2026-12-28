use std::collections::BTreeMap;

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use derive_more::{Display, From};
use serde::Serialize;
use serde_json::{Value, json};

use crate::error::TrackError;
use crate::groups::Groups;
use crate::http::{Answer, Authorization, Endpoint, Patience, Post};
use crate::identity::ProjectName;
use crate::naming::JoinedNames;
use crate::rows::{Batch, CommandRow, StateName, StateRow};
use crate::time::{Length, Moment};

#[derive(Clone, Debug, Display, From, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct Host(String);

#[derive(Clone, Copy, Debug, Default, Display, From, PartialEq, Eq)]
pub(crate) struct EventCount(usize);

impl EventCount {
    pub(crate) const fn plus(self, other: Self) -> Self {
        Self(self.0.saturating_add(other.0))
    }
}

#[derive(Clone, Display, From)]
pub(crate) struct User(String);

#[derive(Clone, Display, From)]
pub(crate) struct Token(String);

pub(crate) struct Loki {
    pub endpoint: Endpoint,
    pub user: User,
    pub token: Token,
    pub host: Host,
}

#[derive(Debug, Display)]
pub(crate) struct Unreachable(String);

pub(crate) enum PushError {
    Offline(Unreachable),
    Rejected(TrackError),
}

#[derive(Clone, Copy, Debug, Display, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Command,
    State,
}

#[derive(Debug, Serialize, PartialEq, Eq, PartialOrd, Ord)]
struct Labels {
    host: Host,
    kind: Kind,
    project: ProjectName,
    service_name: Service,
    #[serde(skip_serializing_if = "Option::is_none")]
    state: Option<StateName>,
}

#[derive(Debug, Serialize, PartialEq, Eq, PartialOrd, Ord)]
enum Service {
    #[serde(rename = "agent-time")]
    AgentTime,
}

struct Event {
    labels: Labels,
    at: Moment,
    line: Line,
    metadata: Value,
}

#[derive(Display)]
struct Line(String);

impl Event {
    fn of_state(host: &Host, row: &StateRow) -> Self {
        let length = row.time.length();
        let mut metadata = json!({
            "seconds": length.to_string(),
            "wait_seconds": row.wait.to_string(),
            "session_id": row.session.to_string(),
            "branch": row.branch.to_string(),
            "sleep": row.sleep.to_string(),
        });
        if let Some(fields) = metadata.as_object_mut()
            && !row.commands.is_empty()
        {
            let commands = row.commands.shortened().to_string();
            fields.extend([("commands".to_owned(), Value::String(commands))]);
        }
        Self {
            labels: Labels {
                host: host.clone(),
                kind: Kind::State,
                project: row.project.clone(),
                service_name: Service::AgentTime,
                state: Some(row.state.clone()),
            },
            at: row.time.start.plus(Length::from(1)),
            line: Line(format!("{} {length}s", row.state)),
            metadata,
        }
    }

    fn of_command(host: &Host, groups: &Groups, row: &CommandRow) -> Self {
        let commands = if row.names.is_empty() {
            JoinedNames::from("<builtin>")
        } else {
            row.names.shortened()
        };
        Self {
            labels: Labels {
                host: host.clone(),
                kind: Kind::Command,
                project: row.project.clone(),
                service_name: Service::AgentTime,
                state: None,
            },
            at: row.start,
            line: Line(commands.to_string()),
            metadata: json!({
                "commands": commands.to_string(),
                "group": groups.of(&row.names).to_string(),
                "seconds": row.duration.to_string(),
                "asleep_seconds": row.asleep.to_string(),
                "awake_seconds": row.duration.minus(row.asleep).to_string(),
                "result": row.outcome.to_string(),
                "backgrounded": row.placement.to_string(),
                "agent": row.agent.to_string(),
                "call_id": row.call.to_string(),
                "session_id": row.session.to_string(),
                "branch": row.branch.to_string(),
                "sleep": row.sleep.to_string(),
            }),
        }
    }
}

fn body(events: impl Iterator<Item = Event>) -> Value {
    let mut streams: BTreeMap<Labels, Vec<Value>> = BTreeMap::new();
    for event in events {
        let nanoseconds = i64::from(event.at).saturating_mul(1_000_000);
        streams.entry(event.labels).or_default().push(json!([
            nanoseconds.to_string(),
            event.line.to_string(),
            event.metadata
        ]));
    }
    let listed: Vec<Value> = streams
        .iter()
        .map(|(labels, values)| json!({ "stream": labels, "values": values }))
        .collect();
    json!({ "streams": listed })
}

impl Loki {
    pub(crate) fn push_states(&self, rows: &Batch<'_, StateRow>) -> Result<(), PushError> {
        self.push(&body(
            rows.iter().map(|row| Event::of_state(&self.host, row)),
        ))
    }

    pub(crate) fn push_commands(
        &self,
        groups: &Groups,
        rows: &Batch<'_, CommandRow>,
    ) -> Result<(), PushError> {
        self.push(&body(
            rows.iter()
                .map(|row| Event::of_command(&self.host, groups, row)),
        ))
    }

    fn push(&self, body: &Value) -> Result<(), PushError> {
        let credentials = STANDARD.encode(format!("{}:{}", self.user, self.token));
        let mut response = Post {
            endpoint: &self.endpoint,
            authorization: &Authorization::from(format!("Basic {credentials}")),
            body,
            patience: Patience::HalfAMinute,
        }
        .send()
        .map_err(|error| PushError::Offline(Unreachable(error.to_string())))?;
        let status = response.status();
        if status.is_success() {
            return Ok(());
        }
        let message = response.body_mut().read_to_string().unwrap_or_default();
        Err(PushError::Rejected(TrackError::LokiRejected(
            status,
            Answer::from(message.trim()),
        )))
    }
}
