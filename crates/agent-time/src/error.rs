use core::error::Error as _;
use std::io::Error as IoError;
use std::path::{Path, PathBuf};
use std::process::ExitStatus;
use std::string::FromUtf8Error;
use std::time::SystemTimeError;

use core::num::TryFromIntError;

use derive_more::{AsRef, Display, From};
use glob::{GlobError, PatternError};
use jiff::Error as TimeError;
use rayon::ThreadPoolBuildError;
use rusqlite::Error as SqlError;
use serde_json::Error as JsonError;
use thiserror::Error;
use ureq::Error as HttpError;
use ureq::http::StatusCode;

use crate::http::Answer;
use crate::loki::EventCount;
use crate::report::Since;

#[derive(AsRef, Clone, Debug, Display, From)]
#[as_ref(Path)]
#[display("{}", _0.display())]
pub(crate) struct Location(PathBuf);

#[derive(Debug, Error)]
pub(crate) enum TrackError {
    #[error("HOME is not set")]
    HomeNotSet,
    #[error("path is not UTF-8")]
    PathNotUtf8,
    #[error("run pmset")]
    PmsetNotRun(#[source] IoError),
    #[error("pmset failed: {0}")]
    PmsetFailed(ExitStatus),
    #[error("open {0}")]
    DatabaseNotOpened(Location, #[source] SqlError),
    #[error("open {0}")]
    TranscriptNotOpened(Location, #[source] IoError),
    #[error("read {0}")]
    TranscriptNotRead(Location, #[source] IoError),
    #[error("Loki answered {0}: {1}")]
    LokiRejected(StatusCode, Answer),
    #[error("Grafana answered {0}: {1}")]
    GrafanaRejected(StatusCode, Answer),
    #[error("sent {0} events, but not all")]
    PartlySent(EventCount, #[source] Box<Self>),
    #[error("no command is in both databases since {0}")]
    NothingToCompare(Since),
    #[error(transparent)]
    Io(#[from] IoError),
    #[error(transparent)]
    Sql(#[from] SqlError),
    #[error(transparent)]
    Json(#[from] JsonError),
    #[error(transparent)]
    Http(#[from] HttpError),
    #[error(transparent)]
    Time(#[from] TimeError),
    #[error(transparent)]
    ModifiedBefore1970(#[from] SystemTimeError),
    #[error(transparent)]
    OutOfRange(#[from] TryFromIntError),
    #[error(transparent)]
    Pattern(#[from] PatternError),
    #[error(transparent)]
    Unlisted(#[from] GlobError),
    #[error(transparent)]
    Threads(#[from] ThreadPoolBuildError),
    #[error(transparent)]
    HostNotUtf8(#[from] FromUtf8Error),
}

impl Location {
    pub(crate) fn below(&self, folder: &Self) -> Self {
        Self(self.0.join(&folder.0))
    }
}

#[derive(Debug, Display)]
pub(crate) struct Causes(String);

impl From<&TrackError> for Causes {
    fn from(error: &TrackError) -> Self {
        let mut causes = Vec::new();
        let mut next = error.source();
        while let Some(cause) = next {
            causes.push(cause.to_string());
            next = cause.source();
        }
        Self(match causes.as_slice() {
            [] => String::new(),
            [only] => format!("\n\nCaused by:\n    {only}"),
            several => several
                .iter()
                .enumerate()
                .fold("\n\nCaused by:".to_owned(), |text, (index, cause)| {
                    format!("{text}\n{index: >5}: {cause}")
                }),
        })
    }
}
