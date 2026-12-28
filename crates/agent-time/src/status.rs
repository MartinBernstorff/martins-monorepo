use derive_more::Display;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Turn {
    #[default]
    Running,
    Ended,
}

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq)]
pub(crate) enum Outcome {
    #[display("success")]
    Success,
    #[display("failure")]
    Failure,
}

impl From<bool> for Outcome {
    fn from(is_success: bool) -> Self {
        if is_success {
            Self::Success
        } else {
            Self::Failure
        }
    }
}

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq)]
pub(crate) enum Placement {
    #[display("false")]
    Foreground,
    #[display("true")]
    Background,
}

impl From<bool> for Placement {
    fn from(is_background: bool) -> Self {
        if is_background {
            Self::Background
        } else {
            Self::Foreground
        }
    }
}

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq)]
pub(crate) enum SleepRecord {
    #[display("known")]
    Known,
    #[display("unknown")]
    Unknown,
}

impl From<bool> for SleepRecord {
    fn from(is_known: bool) -> Self {
        if is_known { Self::Known } else { Self::Unknown }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Completeness {
    #[default]
    Partial,
    Complete,
}

impl From<bool> for Completeness {
    fn from(is_complete: bool) -> Self {
        if is_complete {
            Self::Complete
        } else {
            Self::Partial
        }
    }
}
