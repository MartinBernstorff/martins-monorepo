//! Sends events to Grafana Cloud Loki. Only the fields listed here ever leave the Mac.

use crate::Ms;
use crate::groups::Groups;
use crate::store::{CommandRow, StateRow};
use anyhow::{Result, anyhow};
use base64::Engine;
use serde_json::{Value, json};
use std::collections::BTreeMap;

pub const SERVICE: &str = "agent-time";
pub const BATCH: usize = 1_000;
const MAX_NAMES_LENGTH: usize = 500;

pub struct Loki {
    pub url: String,
    pub user: String,
    pub token: String,
}

pub enum PushError {
    /// Nothing is wrong, so the next run sends it.
    Offline(String),
    Rejected(anyhow::Error),
}

struct Event {
    labels: BTreeMap<&'static str, String>,
    at: Ms,
    line: String,
    metadata: Value,
}

fn seconds(ms: Ms) -> String {
    format!("{}.{:03}", ms / 1_000, ms % 1_000)
}

fn shorten(names: &str) -> String {
    names.chars().take(MAX_NAMES_LENGTH).collect()
}

fn state_event(host: &str, row: &StateRow) -> Event {
    let length = seconds(row.time.end - row.time.start);
    let mut metadata = json!({
        "seconds": length,
        "wait_seconds": seconds(row.wait),
        "session_id": row.session_id,
        "branch": row.branch,
        "sleep": if row.sleep_known { "known" } else { "unknown" },
    });
    if !row.commands.is_empty() {
        metadata["commands"] = shorten(&row.commands).into();
    }
    Event {
        labels: BTreeMap::from([
            ("service_name", SERVICE.to_owned()),
            ("host", host.to_owned()),
            ("kind", "state".to_owned()),
            ("state", row.state.clone()),
            ("project", row.project.clone()),
        ]),
        // LogQL ranges exclude their start, so a piece from exactly 10:00 would count as 9 to 10.
        at: row.time.start + 1,
        line: format!("{} {length}s", row.state),
        metadata,
    }
}

fn command_event(host: &str, groups: &Groups, row: &CommandRow) -> Event {
    let names: String = match row.names.as_str() {
        "" => "<builtin>".to_owned(),
        names => shorten(names),
    };
    Event {
        labels: BTreeMap::from([
            ("service_name", SERVICE.to_owned()),
            ("host", host.to_owned()),
            ("kind", "command".to_owned()),
            ("project", row.project.clone()),
        ]),
        at: row.start,
        line: names.clone(),
        metadata: json!({
            "commands": names,
            "group": groups.of(&row.names),
            "seconds": seconds(row.duration),
            "asleep_seconds": seconds(row.asleep),
            "awake_seconds": seconds(row.duration - row.asleep),
            "result": if row.ok { "success" } else { "failure" },
            "backgrounded": row.backgrounded.to_string(),
            "agent": row.agent,
            "call_id": row.call_id,
            "session_id": row.session_id,
            "branch": row.branch,
            "sleep": if row.sleep_known { "known" } else { "unknown" },
        }),
    }
}

fn body(events: impl Iterator<Item = Event>) -> Value {
    let mut streams: BTreeMap<BTreeMap<&str, String>, Vec<Value>> = BTreeMap::new();
    for event in events {
        let value = json!([(event.at * 1_000_000).to_string(), event.line, event.metadata]);
        streams.entry(event.labels).or_default().push(value);
    }
    let streams: Vec<Value> =
        streams.into_iter().map(|(stream, values)| json!({ "stream": stream, "values": values })).collect();
    json!({ "streams": streams })
}

impl Loki {
    pub fn push_states(&self, host: &str, rows: &[StateRow]) -> Result<(), PushError> {
        self.push(&body(rows.iter().map(|row| state_event(host, row))))
    }

    pub fn push_commands(&self, host: &str, groups: &Groups, rows: &[CommandRow]) -> Result<(), PushError> {
        self.push(&body(rows.iter().map(|row| command_event(host, groups, row))))
    }

    fn push(&self, body: &Value) -> Result<(), PushError> {
        let credentials =
            base64::engine::general_purpose::STANDARD.encode(format!("{}:{}", self.user, self.token));
        let response = ureq::post(&self.url)
            .config()
            .http_status_as_error(false)
            .timeout_global(Some(std::time::Duration::from_secs(30)))
            .build()
            .header("Authorization", &format!("Basic {credentials}"))
            .header("Content-Type", "application/json")
            .send(body.to_string().as_bytes());
        let mut response = response.map_err(|error| PushError::Offline(error.to_string()))?;
        let status = response.status();
        if status.is_success() {
            return Ok(());
        }
        let message = response.body_mut().read_to_string().unwrap_or_default();
        Err(PushError::Rejected(anyhow!("Loki answered {status}: {}", message.trim())))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Interval;

    #[test]
    fn groups_events_into_streams_with_few_labels() {
        let state = |start, name: &str| StateRow {
            session_id: "s".to_owned(),
            time: Interval { start, end: start + 1_234 },
            state: name.to_owned(),
            wait: 5_000,
            project: "p".to_owned(),
            branch: "b".to_owned(),
            sleep_known: false,
            commands: if name == "background" { "pytest".to_owned() } else { String::new() },
        };
        let waiting = state_event("mac", &state(1, "background"));
        assert_eq!(waiting.metadata["commands"], "pytest");
        let rows = [state(1, "human"), state(2, "model"), state(3, "human")];
        let body = body(rows.iter().map(|row| state_event("mac", row)));
        let streams = body["streams"].as_array().unwrap();
        assert_eq!(streams.len(), 2);
        let metadata = json!({
            "seconds": "1.234", "wait_seconds": "5.000", "session_id": "s", "branch": "b", "sleep": "unknown"
        });
        let values = [1, 3].map(|at| json!([format!("{}000000", at + 1), "human 1.234s", metadata]));
        assert_eq!(
            streams[0],
            json!({
                "stream": {
                    "service_name": "agent-time", "host": "mac", "kind": "state", "state": "human", "project": "p"
                },
                "values": values,
            })
        );
    }
}
