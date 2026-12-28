use std::borrow::Cow;

use derive_more::{AsRef, From};
use serde::Deserialize;
use serde_json::from_str;
use serde_json::value::{RawValue, Value};

use crate::identity::{Branch, CallId, SessionId, WorkingDirectory};
use crate::shell::CommandText;
use crate::status::{Outcome, Placement};
use crate::time::{Length, Moment};

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum RowKind {
    CallStarted,
    Assistant,
    User,
    System,
    #[serde(other)]
    Other,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Subtype {
    ApiError,
    StopHookSummary,
    #[serde(other)]
    Other,
}

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum TurnOrigin {
    Human,
    TaskNotification,
    Sdk,
    #[serde(other)]
    Other,
}

#[derive(Debug, Deserialize)]
#[serde(transparent)]
pub(crate) struct Timestamp<'line>(#[serde(borrow)] Cow<'line, str>);

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(transparent)]
pub(crate) struct RetryDelay(f64);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Row<'line> {
    #[serde(rename = "type")]
    pub kind: RowKind,
    pub subtype: Option<Subtype>,
    #[serde(borrow)]
    pub timestamp: Option<Timestamp<'line>>,
    pub session_id: Option<SessionId>,
    pub cwd: Option<WorkingDirectory>,
    pub git_branch: Option<Branch>,
    pub turn_origin: Option<TurnOrigin>,
    pub tool_use_id: Option<CallId>,
    #[serde(borrow)]
    pub message: Option<Message<'line>>,
    #[serde(borrow)]
    pub tool_use_result: Option<&'line RawValue>,
    pub retry_in_ms: Option<RetryDelay>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct Message<'line> {
    #[serde(borrow)]
    pub content: Option<&'line RawValue>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub(crate) enum Block {
    ToolUse {
        id: CallId,
        name: ToolName,
        #[serde(default)]
        input: Input,
    },
    ToolResult {
        tool_use_id: CallId,
        is_error: Option<ErrorFlag>,
    },
    #[serde(other)]
    Other,
}

#[derive(AsRef, Debug, Deserialize, From)]
#[as_ref(str)]
#[from(&str)]
#[serde(transparent)]
pub(crate) struct ToolName(String);

#[derive(Clone, Copy, Debug, Deserialize)]
#[serde(transparent)]
pub(crate) struct ErrorFlag(bool);

#[derive(Debug, Default, Deserialize)]
pub(crate) struct Input {
    command: Option<Value>,
}

#[derive(AsRef, Debug, Deserialize)]
#[as_ref(str)]
#[serde(transparent)]
struct BackgroundTask(String);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct BashResult {
    background_task_id: Option<BackgroundTask>,
}

#[derive(AsRef, Clone, Copy, Debug, Default, From)]
#[as_ref(str)]
pub(crate) struct Content<'line>(&'line str);

#[derive(Debug, Default, derive_more::IntoIterator)]
pub(crate) struct Blocks(Vec<Block>);

impl<'line> Row<'line> {
    pub(crate) fn parse(line: Content<'line>) -> Option<Self> {
        from_str(line.0).ok()
    }

    pub(crate) fn at(&self) -> Option<Moment> {
        self.timestamp.as_ref()?.0.parse().ok()
    }

    pub(crate) fn retry_delay(&self) -> Length {
        self.retry_in_ms.unwrap_or_default().into()
    }

    pub(crate) fn content(&self) -> Content<'line> {
        self.message
            .as_ref()
            .and_then(|message| message.content)
            .map_or_else(Content::default, |content| Content(content.get()))
    }

    pub(crate) fn blocks(&self) -> Blocks {
        Blocks(from_str(self.content().0).unwrap_or_default())
    }

    pub(crate) fn placement(&self) -> Placement {
        let is_background = self
            .tool_use_result
            .and_then(|result| from_str::<BashResult>(result.get()).ok())
            .is_some_and(|result| result.background_task_id.is_some());
        Placement::from(is_background)
    }
}

impl From<RetryDelay> for Length {
    fn from(delay: RetryDelay) -> Self {
        let whole = format!("{:.0}", delay.0.trunc());
        let limit = if delay.0.is_sign_negative() {
            i64::MIN
        } else {
            i64::MAX
        };
        Self::from(whole.parse().unwrap_or(limit))
    }
}

impl From<Option<ErrorFlag>> for Outcome {
    fn from(flag: Option<ErrorFlag>) -> Self {
        Self::from(!flag.is_some_and(|error| error.0))
    }
}

impl Input {
    pub(crate) fn into_command(self) -> CommandText {
        match self.command {
            Some(Value::String(command)) => CommandText::from(command),
            Some(
                Value::Null
                | Value::Bool(_)
                | Value::Number(_)
                | Value::Array(_)
                | Value::Object(_),
            )
            | None => CommandText::default(),
        }
    }
}
