//! Reads one Claude Code transcript.

use crate::names::command_names;
use crate::{Interval, Ms};
use anyhow::{Context, Result};
use serde::Deserialize;
use serde_json::value::RawValue;
use std::borrow::Cow;
use std::collections::HashMap;
use std::io::{BufRead, BufReader};
use std::path::Path;

/// Shown instead of command names when a background task is a subagent.
const SUBAGENT: &str = "(subagent)";

/// What a running tool means for its session.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToolKind {
    Human,
    Command,
    Subagent,
    Background,
    Other,
}

impl ToolKind {
    fn of(tool: &str) -> Self {
        let name = tool.rsplit("__").next().unwrap_or(tool);
        match name {
            "AskUserQuestion" | "ExitPlanMode" | "request_secret" => Self::Human,
            "Bash" => Self::Command,
            "Agent" | "Task" | "delegate_task" => Self::Subagent,
            "Monitor" | "TaskOutput" | "t3_background_wait" | "t3_thread_wait" => Self::Background,
            _ => Self::Other,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Origin {
    Human,
    TaskNotification,
    /// Another agent or a schedule.
    Automatic,
    /// Sent through T3, which knows by whom.
    T3,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Prompt {
    pub at: Ms,
    pub origin: Origin,
    pub branch: String,
    /// Names of the background commands that this message says have finished.
    pub finished: Vec<String>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct ToolCall {
    pub kind: ToolKind,
    pub time: Interval,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CommandCall {
    pub id: String,
    pub time: Interval,
    pub ok: bool,
    pub backgrounded: bool,
    pub names: Vec<String>,
    pub text: String,
    pub branch: String,
}

#[derive(Debug, Default)]
pub struct Transcript {
    pub session_id: String,
    pub cwd: String,
    pub prompts: Vec<Prompt>,
    /// Every time the session did something, in order.
    pub activity: Vec<Ms>,
    pub calls: Vec<ToolCall>,
    pub commands: Vec<CommandCall>,
    /// Starts of calls without a result.
    pub open_calls: Vec<Ms>,
    pub retries: Vec<Interval>,
    /// Whether the last turn has ended.
    pub turn_ended: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Row<'a> {
    #[serde(borrow, rename = "type")]
    kind: Cow<'a, str>,
    #[serde(borrow)]
    subtype: Option<Cow<'a, str>>,
    #[serde(borrow)]
    timestamp: Option<Cow<'a, str>>,
    #[serde(borrow)]
    session_id: Option<Cow<'a, str>>,
    #[serde(borrow)]
    cwd: Option<Cow<'a, str>>,
    #[serde(borrow)]
    git_branch: Option<Cow<'a, str>>,
    #[serde(borrow)]
    turn_origin: Option<Cow<'a, str>>,
    #[serde(borrow)]
    tool_use_id: Option<Cow<'a, str>>,
    #[serde(borrow)]
    message: Option<Message<'a>>,
    #[serde(borrow)]
    tool_use_result: Option<&'a RawValue>,
    retry_in_ms: Option<f64>,
}

#[derive(Deserialize)]
struct Message<'a> {
    #[serde(borrow)]
    content: Option<&'a RawValue>,
}

#[derive(Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Block {
    ToolUse {
        id: String,
        name: String,
        #[serde(default)]
        input: Input,
    },
    ToolResult {
        tool_use_id: String,
        is_error: Option<bool>,
    },
    #[serde(other)]
    Other,
}

#[derive(Default, Deserialize)]
struct Input {
    command: Option<serde_json::Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BashResult {
    background_task_id: Option<String>,
}

struct OpenCall {
    requested: Ms,
    kind: ToolKind,
    command: String,
    branch: String,
}

pub fn read(path: &Path) -> Result<Transcript> {
    let file = std::fs::File::open(path).with_context(|| format!("open {}", path.display()))?;
    parse(BufReader::with_capacity(1 << 20, file)).with_context(|| format!("read {}", path.display()))
}

pub fn parse(mut input: impl BufRead) -> Result<Transcript> {
    let mut transcript = Transcript::default();
    let mut open: HashMap<String, OpenCall> = HashMap::new();
    let mut started: HashMap<String, Ms> = HashMap::new();
    let mut results = Vec::new();
    let mut notified: HashMap<Ms, Vec<String>> = HashMap::new();
    let mut line = Vec::new();
    while {
        line.clear();
        input.read_until(b'\n', &mut line)? > 0
    } {
        // The last line can still be incomplete. It is read again when the file grows.
        let text = String::from_utf8_lossy(&line);
        let Ok(row) = serde_json::from_str::<Row>(&text) else { continue };
        let Some(at) = row.timestamp.as_deref().and_then(parse_time) else { continue };
        let branch = || row.git_branch.as_deref().unwrap_or_default().to_owned();
        match row.kind.as_ref() {
            "call-started" => {
                started.extend(row.tool_use_id.map(|id| (id.into_owned(), at)));
                continue;
            }
            "assistant" | "user" => {}
            "system" => {
                match row.subtype.as_deref() {
                    Some("api_error") => {
                        let wait = row.retry_in_ms.unwrap_or_default() as Ms;
                        transcript.retries.push(Interval { start: at, end: at + wait });
                        transcript.activity.push(at);
                    }
                    Some("stop_hook_summary") => transcript.turn_ended = true,
                    _ => {}
                }
                continue;
            }
            _ => continue,
        }
        if transcript.session_id.is_empty() {
            transcript.session_id = row.session_id.as_deref().unwrap_or_default().to_owned();
            transcript.cwd = row.cwd.as_deref().unwrap_or_default().to_owned();
        }
        // Content is either text or a list of blocks.
        let blocks: Vec<Block> = row
            .message
            .as_ref()
            .and_then(|message| message.content)
            .and_then(|content| serde_json::from_str(content.get()).ok())
            .unwrap_or_default();
        if row.kind == "assistant" {
            transcript.activity.push(at);
            transcript.turn_ended = false;
        }
        let mut has_result = false;
        for block in blocks {
            match block {
                Block::ToolUse { id, name, input } if row.kind == "assistant" => {
                    let command = match input.command {
                        Some(serde_json::Value::String(command)) => command,
                        _ => String::new(),
                    };
                    let call =
                        OpenCall { requested: at, kind: ToolKind::of(&name), command, branch: branch() };
                    open.entry(id).or_insert(call);
                }
                Block::ToolResult { tool_use_id, is_error } => {
                    has_result = true;
                    transcript.activity.push(at);
                    let backgrounded = row
                        .tool_use_result
                        .and_then(|result| serde_json::from_str::<BashResult>(result.get()).ok())
                        .is_some_and(|result| result.background_task_id.is_some());
                    results.push((tool_use_id, at, !is_error.unwrap_or(false), backgrounded));
                }
                _ => {}
            }
        }
        if let Some(origin) = row.turn_origin.as_deref()
            && row.kind == "user"
            && !has_result
        {
            let origin = match origin {
                "human" => Origin::Human,
                "task_notification" => Origin::TaskNotification,
                "sdk" => Origin::T3,
                _ => Origin::Automatic,
            };
            if origin == Origin::TaskNotification {
                let content = row.message.as_ref().and_then(|message| message.content);
                let calls = content.map(|content| notified_calls(content.get())).unwrap_or_default();
                notified.entry(at).or_default().extend(calls);
            }
            transcript.prompts.push(Prompt { at, origin, branch: branch(), finished: Vec::new() });
            transcript.turn_ended = false;
        }
    }
    // `call-started` can follow the call, and even its result, so starts are resolved last.
    let mut background = HashMap::from([(SUBAGENT.to_owned(), vec![SUBAGENT.to_owned()])]);
    let start_of = |id: &str, requested: Ms| started.get(id).copied().unwrap_or(requested);
    for (id, end, ok, backgrounded) in results {
        let Some(call) = open.remove(&id) else { continue };
        let start = Some(start_of(&id, call.requested)).filter(|start| *start <= end);
        let time = Interval { start: start.unwrap_or(call.requested).min(end), end };
        transcript.calls.push(ToolCall { kind: call.kind, time });
        let names = command_names(&call.command);
        if notified.values().flatten().any(|notified| *notified == id) {
            background.insert(id.clone(), names.clone());
        }
        if call.kind == ToolKind::Command {
            transcript.commands.push(CommandCall {
                id,
                time,
                ok,
                backgrounded,
                names,
                text: call.command,
                branch: call.branch,
            });
        }
    }
    transcript.open_calls = open.iter().map(|(id, call)| start_of(id, call.requested)).collect();
    transcript.activity.sort_unstable();
    transcript.prompts.sort_by_key(|prompt| prompt.at);
    transcript.prompts.dedup_by_key(|prompt| prompt.at);
    for prompt in &mut transcript.prompts {
        let calls = notified.get(&prompt.at).into_iter().flatten();
        prompt.finished = calls.filter_map(|id| background.get(id)).flatten().cloned().collect();
    }
    Ok(transcript)
}

/// The calls that started the background tasks in a notification, or `SUBAGENT`.
fn notified_calls(content: &str) -> Vec<String> {
    let tasks = content.split("<task-notification>").skip(1);
    tasks
        .filter_map(|task| {
            // These can lack the call, or name a later message to the subagent.
            if task.contains("<summary>Agent ") {
                return Some(SUBAGENT.to_owned());
            }
            Some(task.split_once("<tool-use-id>")?.1.split_once('<')?.0.to_owned())
        })
        .collect()
}

pub fn parse_time(text: &str) -> Option<Ms> {
    text.parse::<jiff::Timestamp>().ok().map(|time| time.as_millisecond())
}

/// The repository a working directory belongs to, also when it is a worktree of it.
pub fn project_of(cwd: &str) -> String {
    let parts: Vec<&str> = cwd.split('/').filter(|part| !part.is_empty()).collect();
    let after = |folders: &[&str]| {
        parts.windows(folders.len() + 1).find(|w| w[..folders.len()] == *folders).map(|w| w[folders.len()])
    };
    let project = after(&[".t3", "worktrees"])
        .or_else(|| after(&[".t3", "projects"]))
        .or_else(|| after(&["orca", "workspaces"]))
        .or_else(|| after(&["Git", "worktrees"]))
        .or_else(|| after(&["Git"]))
        .unwrap_or("other");
    project.strip_suffix("-worktrees").unwrap_or(project).to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(second: u32) -> String {
        format!("2026-12-22T09:00:{second:02}Z")
    }

    fn ms(second: u32) -> Ms {
        parse_time(&at(second)).unwrap()
    }

    fn transcript(rows: &[String]) -> Transcript {
        parse(rows.join("\n").as_bytes()).unwrap()
    }

    fn call(second: u32, id: &str, tool: &str, command: &str) -> String {
        format!(
            r#"{{"type":"assistant","timestamp":"{}","sessionId":"s","cwd":"/a/Git/p","gitBranch":"b","message":{{"content":[{{"type":"tool_use","id":"{id}","name":"{tool}","input":{{"command":"{command}"}}}}]}}}}"#,
            at(second)
        )
    }

    fn result(second: u32, id: &str, error: bool, extra: &str) -> String {
        format!(
            r#"{{"type":"user","timestamp":"{}","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}","is_error":{error}}}]}}{extra}}}"#,
            at(second)
        )
    }

    fn started(second: u32, id: &str) -> String {
        format!(r#"{{"type":"call-started","timestamp":"{}","toolUseId":"{id}"}}"#, at(second))
    }

    #[test]
    fn call_started_wins_before_and_after_the_call() {
        let parsed = transcript(&[
            call(1, "a", "Bash", "ls"),
            started(5, "a"),
            started(6, "b"),
            call(7, "b", "Bash", "git status"),
            call(8, "c", "Bash", "wc"),
            result(9, "a", false, ""),
            result(9, "b", true, ""),
            result(9, "c", false, r#","toolUseResult":{"backgroundTaskId":"x"}"#),
        ]);
        let summary: Vec<_> = parsed
            .commands
            .iter()
            .map(|c| (c.id.as_str(), c.time.start, c.ok, c.backgrounded, c.names.join(" | ")))
            .collect();
        assert_eq!(
            summary,
            [
                ("a", ms(5), true, false, "ls".to_owned()),
                ("b", ms(6), false, false, "git status".to_owned()),
                ("c", ms(8), true, true, "wc".to_owned()),
            ]
        );
        assert_eq!((parsed.session_id.as_str(), parsed.cwd.as_str()), ("s", "/a/Git/p"));
    }

    #[test]
    fn a_notification_names_the_command_that_finished() {
        let notification = |second, tasks: &[&str]| {
            let tags: String =
                tasks.iter().map(|task| format!("<task-notification>{task}</task-notification>")).collect();
            format!(
                r#"{{"type":"user","timestamp":"{}","turnOrigin":"task_notification","message":{{"content":"{tags}"}}}}"#,
                at(second)
            )
        };
        let parsed = transcript(&[
            call(1, "a", "Bash", "pytest secret | tail"),
            result(2, "a", false, ""),
            notification(
                5,
                &["<tool-use-id>a</tool-use-id>", "<task-id>x</task-id><summary>Agent y finished</summary>"],
            ),
            notification(6, &["<tool-use-id>missing</tool-use-id>"]),
        ]);
        let finished: Vec<_> = parsed.prompts.iter().map(|prompt| prompt.finished.join(" | ")).collect();
        assert_eq!(finished, ["pytest | tail | (subagent)", ""]);
    }

    #[test]
    fn tolerates_rows_without_timestamp_and_a_partial_last_line() {
        let parsed = transcript(&[
            r#"{"type":"last-prompt","sessionId":"s"}"#.to_owned(),
            r#"{"type":"user","message":{"content":"x"},"turnOrigin":"human"}"#.to_owned(),
            call(1, "a", "Read", ""),
            r#"{"type":"user","timest"#.to_owned(),
        ]);
        assert_eq!(parsed.prompts, []);
        assert_eq!(parsed.open_calls, [ms(1)]);
    }

    #[test]
    fn finds_the_project_of_worktrees() {
        for (cwd, project) in [
            ("/U/m/Git/t3code/.t3/worktrees/app/t3-1/sub", "app"),
            ("/U/m/Git/t3code/.t3/projects/app", "app"),
            ("/U/m/Git/t3code/apps/server", "t3code"),
            ("/U/m/Git/app-worktrees/x", "app"),
            ("/U/m/Git/worktrees/app/wahoo", "app"),
            ("/U/m/orca/workspaces/app/wahoo", "app"),
            ("/private/tmp", "other"),
        ] {
            assert_eq!(project_of(cwd), project);
        }
    }
}
