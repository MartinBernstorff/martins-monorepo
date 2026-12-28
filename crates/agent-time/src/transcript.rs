use core::mem::take;
use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufRead, BufReader, Result as IoResult};

use derive_more::{From, IntoIterator};

use crate::error::{Location, TrackError};
use crate::identity::{Branch, CallId, SessionId, WorkingDirectory};
use crate::naming::{CommandName, CommandNames};
use crate::row::{Block, Content, Row, RowKind, Subtype, ToolName, TurnOrigin};
use crate::shell::CommandText;
use crate::status::{Outcome, Placement, Turn};
use crate::time::{Interval, Moment};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ToolKind {
    Human,
    Command,
    Subagent,
    Background,
    Other,
}

impl From<&ToolName> for ToolKind {
    fn from(tool: &ToolName) -> Self {
        let full = tool.as_ref();
        let name = full.rsplit_once("__").map_or(full, |(_, name)| name);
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
pub(crate) enum Origin {
    Human,
    TaskNotification,
    Automatic,
    T3,
}

impl From<TurnOrigin> for Origin {
    fn from(origin: TurnOrigin) -> Self {
        match origin {
            TurnOrigin::Human => Self::Human,
            TurnOrigin::TaskNotification => Self::TaskNotification,
            TurnOrigin::Sdk => Self::T3,
            TurnOrigin::Other => Self::Automatic,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Prompt {
    pub at: Moment,
    pub origin: Origin,
    pub branch: Branch,
    pub finished: CommandNames,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct ToolCall {
    pub kind: ToolKind,
    pub time: Interval,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct CommandCall {
    pub id: CallId,
    pub time: Interval,
    pub outcome: Outcome,
    pub placement: Placement,
    pub names: CommandNames,
    pub text: CommandText,
    pub branch: Branch,
}

#[derive(Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[into_iterator(ref)]
pub(crate) struct Prompts(Vec<Prompt>);

#[derive(Debug, Default, From, IntoIterator)]
#[into_iterator(ref)]
pub(crate) struct ToolCalls(Vec<ToolCall>);

#[derive(Debug, Default, IntoIterator)]
#[into_iterator(ref)]
pub(crate) struct CommandCalls(Vec<CommandCall>);

#[derive(Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[into_iterator(ref)]
pub(crate) struct Moments(Vec<Moment>);

#[derive(Debug, Default, From, IntoIterator)]
#[into_iterator(ref)]
pub(crate) struct Retries(Vec<Interval>);

#[derive(Debug, Default)]
pub(crate) struct Transcript {
    pub session: SessionId,
    pub directory: WorkingDirectory,
    pub prompts: Prompts,
    pub activity: Moments,
    pub calls: ToolCalls,
    pub commands: CommandCalls,
    pub open_calls: Moments,
    pub retries: Retries,
    pub turn: Turn,
}

impl Prompts {
    pub(crate) fn push(&mut self, prompt: Prompt) {
        self.0.push(prompt);
    }
}

impl Moments {
    pub(crate) fn push(&mut self, moment: Moment) {
        self.0.push(moment);
    }

    pub(crate) fn last_within(&self, from: Moment, until: Option<Moment>) -> Option<Moment> {
        let before = until.map_or(self.0.len(), |end| self.0.partition_point(|at| *at < end));
        self.0
            .get(..before)?
            .last()
            .copied()
            .filter(|at| *at >= from)
    }
}

impl Transcript {
    pub(crate) fn read(location: Location) -> Result<Self, TrackError> {
        let file = match File::open(location.as_ref()) {
            Ok(file) => file,
            Err(error) => return Err(TrackError::TranscriptNotOpened(location, error)),
        };
        Self::parse(BufReader::with_capacity(0x0010_0000, file))
            .map_err(|error| TrackError::TranscriptNotRead(location, error))
    }

    pub(crate) fn parse(mut input: impl BufRead) -> IoResult<Self> {
        let mut reader = Reader::default();
        let mut line = Vec::new();
        while input.read_until(b'\n', &mut line)? > 0 {
            let text = String::from_utf8_lossy(&line);
            if let Some(row) = Row::parse(Content::from(text.as_ref()))
                && let Some(at) = row.at()
            {
                reader.read(row, at);
            }
            line.clear();
        }
        Ok(reader.finish())
    }
}

struct OpenCall {
    requested: Moment,
    kind: ToolKind,
    command: CommandText,
    branch: Branch,
}

#[derive(Default)]
struct OpenCalls(BTreeMap<CallId, OpenCall>);

impl OpenCalls {
    fn add(&mut self, id: CallId, call: OpenCall) {
        let _: &mut OpenCall = self.0.entry(id).or_insert(call);
    }
}

#[derive(Default)]
struct Starts(BTreeMap<CallId, Moment>);

impl Starts {
    fn of(&self, id: &CallId, requested: Moment) -> Moment {
        self.0.get(id).copied().unwrap_or(requested)
    }
}

struct CallResult {
    id: CallId,
    at: Moment,
    outcome: Outcome,
    placement: Placement,
}

#[derive(Default)]
struct CallResults(Vec<CallResult>);

enum Finished {
    Subagent,
    Call(CallId),
}

#[derive(Default)]
struct Notifications(BTreeMap<Moment, FinishedTasks>);

#[derive(Default, IntoIterator)]
#[into_iterator(owned, ref)]
struct FinishedTasks(Vec<Finished>);

#[derive(Default)]
struct NamesByCall(BTreeMap<CallId, CommandNames>);

impl From<Content<'_>> for FinishedTasks {
    fn from(content: Content<'_>) -> Self {
        let tasks = content.as_ref().split("<task-notification>").skip(1);
        Self(
            tasks
                .filter_map(|task| {
                    if task.contains("<summary>Agent ") {
                        return Some(Finished::Subagent);
                    }
                    let (_, after) = task.split_once("<tool-use-id>")?;
                    let (id, _) = after.split_once('<')?;
                    Some(Finished::Call(CallId::from(id)))
                })
                .collect(),
        )
    }
}

impl NamesByCall {
    fn finished(&self, tasks: &FinishedTasks) -> CommandNames {
        let mut names = CommandNames::default();
        for task in tasks {
            match task {
                Finished::Subagent => {
                    names.append(&CommandNames::from(CommandName::from("(subagent)")));
                }
                Finished::Call(id) => {
                    self.0
                        .get(id)
                        .into_iter()
                        .for_each(|command| names.append(command));
                }
            }
        }
        names
    }
}

#[derive(Default)]
struct Reader {
    transcript: Transcript,
    open: OpenCalls,
    starts: Starts,
    results: CallResults,
    notifications: Notifications,
}

impl Reader {
    fn read(&mut self, row: Row<'_>, at: Moment) {
        match row.kind {
            RowKind::CallStarted => self.starts.0.extend(row.tool_use_id.map(|id| (id, at))),
            RowKind::System => self.read_system(&row, at),
            RowKind::Assistant => {
                self.identify(&row);
                self.transcript.activity.push(at);
                self.transcript.turn = Turn::Running;
                self.read_blocks(&row, at);
            }
            RowKind::User => {
                self.identify(&row);
                let known_results = self.results.0.len();
                self.read_blocks(&row, at);
                if let Some(origin) = row.turn_origin
                    && self.results.0.len() == known_results
                {
                    self.read_prompt(row, Origin::from(origin), at);
                }
            }
            RowKind::Other => {}
        }
    }

    fn identify(&mut self, row: &Row<'_>) {
        if self.transcript.session.is_empty() {
            self.transcript.session = row.session_id.clone().unwrap_or_default();
            self.transcript.directory = row.cwd.clone().unwrap_or_default();
        }
    }

    fn read_system(&mut self, row: &Row<'_>, at: Moment) {
        match row.subtype {
            Some(Subtype::ApiError) => {
                self.transcript.retries.0.push(Interval {
                    start: at,
                    end: at.plus(row.retry_delay()),
                });
                self.transcript.activity.push(at);
            }
            Some(Subtype::StopHookSummary) => self.transcript.turn = Turn::Ended,
            Some(Subtype::Other) | None => {}
        }
    }

    fn read_blocks(&mut self, row: &Row<'_>, at: Moment) {
        for block in row.blocks() {
            match block {
                Block::ToolUse { id, name, input } if row.kind == RowKind::Assistant => {
                    self.open.add(
                        id,
                        OpenCall {
                            requested: at,
                            kind: ToolKind::from(&name),
                            command: input.into_command(),
                            branch: row.git_branch.clone().unwrap_or_default(),
                        },
                    );
                }
                Block::ToolResult {
                    tool_use_id,
                    is_error,
                } => {
                    self.transcript.activity.push(at);
                    self.results.0.push(CallResult {
                        id: tool_use_id,
                        at,
                        outcome: Outcome::from(is_error),
                        placement: row.placement(),
                    });
                }
                Block::ToolUse { .. } | Block::Other => {}
            }
        }
    }

    fn read_prompt(&mut self, row: Row<'_>, origin: Origin, at: Moment) {
        if origin == Origin::TaskNotification {
            let tasks = FinishedTasks::from(row.content());
            self.notifications.0.entry(at).or_default().0.extend(tasks);
        }
        self.transcript.prompts.push(Prompt {
            at,
            origin,
            branch: row.git_branch.unwrap_or_default(),
            finished: CommandNames::default(),
        });
        self.transcript.turn = Turn::Running;
    }

    fn finish(mut self) -> Transcript {
        let names = self.resolve_results();
        let mut transcript = self.transcript;
        transcript.open_calls = Moments(
            self.open
                .0
                .iter()
                .map(|(id, call)| self.starts.of(id, call.requested))
                .collect(),
        );
        transcript.activity.0.sort_unstable();
        transcript.prompts.0.sort_by_key(|prompt| prompt.at);
        transcript.prompts.0.dedup_by_key(|prompt| prompt.at);
        for prompt in &mut transcript.prompts.0 {
            if let Some(tasks) = self.notifications.0.get(&prompt.at) {
                prompt.finished = names.finished(tasks);
            }
        }
        transcript
    }

    fn resolve_results(&mut self) -> NamesByCall {
        let mut names_by_call = NamesByCall::default();
        for result in take(&mut self.results.0) {
            let Some(call) = self.open.0.remove(&result.id) else {
                continue;
            };
            let started = self.starts.of(&result.id, call.requested);
            let start = if started <= result.at {
                started
            } else {
                call.requested.min(result.at)
            };
            let time = Interval {
                start,
                end: result.at,
            };
            self.transcript.calls.0.push(ToolCall {
                kind: call.kind,
                time,
            });
            let names = CommandNames::from(&call.command);
            names_by_call.0.extend([(result.id.clone(), names.clone())]);
            if call.kind == ToolKind::Command {
                self.transcript.commands.0.push(CommandCall {
                    id: result.id,
                    time,
                    outcome: result.outcome,
                    placement: result.placement,
                    names,
                    text: call.command,
                    branch: call.branch,
                });
            }
        }
        names_by_call
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Clone, Copy, derive_more::From)]
    struct Second(u8);

    #[derive(derive_more::Display)]
    struct Line(String);

    fn at(second: Second) -> Moment {
        stamp(second).to_string().parse().unwrap()
    }

    fn stamp(second: Second) -> Line {
        Line(format!("2026-12-22T09:00:{:02}Z", second.0))
    }

    fn transcript<const COUNT: usize>(rows: Lines<COUNT>) -> Transcript {
        let text = rows.0.map(|row| row.0).join("\n");
        Transcript::parse(text.as_bytes()).unwrap()
    }

    struct Lines<const COUNT: usize>([Line; COUNT]);

    fn call(second: Second, id: &CallId, tool: &ToolName, command: &CommandText) -> Line {
        let (time, name) = (stamp(second), tool.as_ref());
        Line(format!(
            r#"{{"type":"assistant","timestamp":"{time}","sessionId":"s","cwd":"/a/Git/p","gitBranch":"b","message":{{"content":[{{"type":"tool_use","id":"{id}","name":"{name}","input":{{"command":"{command}"}}}}]}}}}"#
        ))
    }

    fn bash(second: Second, id: &CallId, command: &CommandText) -> Line {
        call(second, id, &ToolName::from("Bash"), command)
    }

    fn result(second: Second, id: &CallId, outcome: Outcome, placement: Placement) -> Line {
        let is_error = outcome == Outcome::Failure;
        let extra = match placement {
            Placement::Foreground => "",
            Placement::Background => r#","toolUseResult":{"backgroundTaskId":"x"}"#,
        };
        Line(format!(
            r#"{{"type":"user","timestamp":"{}","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}","is_error":{is_error}}}]}}{extra}}}"#,
            stamp(second)
        ))
    }

    fn started(second: Second, id: &CallId) -> Line {
        Line(format!(
            r#"{{"type":"call-started","timestamp":"{}","toolUseId":"{id}"}}"#,
            stamp(second)
        ))
    }

    fn notification(second: Second, content: Content<'_>) -> Line {
        Line(format!(
            r#"{{"type":"user","timestamp":"{}","turnOrigin":"task_notification","message":{{"content":"{}"}}}}"#,
            stamp(second),
            content.as_ref()
        ))
    }

    #[test]
    fn call_started_wins_before_and_after_the_call() {
        let (before, after, never) = ("a".into(), "b".into(), "c".into());
        let (success, failure) = (Outcome::Success, Outcome::Failure);
        let parsed = transcript(Lines([
            bash(1.into(), &before, &"ls".into()),
            started(5.into(), &before),
            started(6.into(), &after),
            bash(7.into(), &after, &"git status".into()),
            bash(8.into(), &never, &"wc".into()),
            result(9.into(), &before, success, Placement::Foreground),
            result(9.into(), &after, failure, Placement::Foreground),
            result(9.into(), &never, success, Placement::Background),
        ]));
        let expect = |id: &CallId, start: u8, outcome, placement, text: &str| CommandCall {
            id: id.clone(),
            time: Interval {
                start: at(start.into()),
                end: at(9.into()),
            },
            outcome,
            placement,
            names: CommandNames::from(CommandName::from(text)),
            text: text.into(),
            branch: "b".into(),
        };
        assert_eq!(
            parsed.commands.0,
            [
                expect(&before, 5, success, Placement::Foreground, "ls"),
                expect(&after, 6, failure, Placement::Foreground, "git status"),
                expect(&never, 8, success, Placement::Background, "wc"),
            ]
        );
        assert_eq!(parsed.session, "s".into());
        assert_eq!(parsed.directory, "/a/Git/p".into());
    }

    #[test]
    fn a_notification_names_the_command_that_finished() {
        let parsed = transcript(Lines([
            bash(1.into(), &"a".into(), &"pytest secret | tail".into()),
            result(
                2.into(),
                &"a".into(),
                Outcome::Success,
                Placement::Foreground,
            ),
            notification(
                5.into(),
                "<task-notification><tool-use-id>a</tool-use-id></task-notification>\
                 <task-notification><task-id>x</task-id>\
                 <summary>Agent y finished</summary></task-notification>"
                    .into(),
            ),
            notification(
                6.into(),
                "<task-notification><tool-use-id>missing</tool-use-id></task-notification>".into(),
            ),
        ]));
        let finished: Vec<_> = parsed
            .prompts
            .0
            .iter()
            .map(|prompt| prompt.finished.joined())
            .collect();
        assert_eq!(finished, ["pytest | tail | (subagent)".into(), "".into()]);
    }

    #[test]
    fn tolerates_rows_without_timestamp_and_a_partial_last_line() {
        let read = ToolName::from("Read");
        let parsed = transcript(Lines([
            Line(r#"{"type":"last-prompt","sessionId":"s"}"#.to_owned()),
            Line(r#"{"type":"user","message":{"content":"x"},"turnOrigin":"human"}"#.to_owned()),
            call(1.into(), &"a".into(), &read, &"".into()),
            Line(r#"{"type":"user","timest"#.to_owned()),
        ]));
        assert_eq!(parsed.prompts, Prompts::default());
        assert_eq!(parsed.open_calls, Moments(vec![at(1.into())]));
    }
}
