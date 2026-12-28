use std::io::Error as IoError;

use derive_more::Display;
use notify::Error as NotifyError;
use thiserror::Error;

use crate::directory::{DirectoryConflict, Site};

#[derive(Debug, Display)]
pub(crate) enum Attempt {
    #[display("read")]
    Read,
    #[display("write")]
    Write,
    #[display("run a command in")]
    Run,
}

#[derive(Debug, Error)]
pub(crate) enum RunError {
    #[error("cannot {attempt} {site}: {error}")]
    Io {
        attempt: Attempt,
        site: Site,
        error: IoError,
    },
    #[error("{0}")]
    Conflict(DirectoryConflict),
    #[error("{0} is not UTF-8")]
    NotUnicode(Site),
    #[error("{0} contains a file name that is not UTF-8")]
    UnrepresentableName(Site),
    #[error("cannot watch the input directory: {0}")]
    Watch(#[from] NotifyError),
    #[error("cannot listen for interrupts: {0}")]
    Signals(#[from] ctrlc::Error),
    #[error("interrupted")]
    Interrupted,
}

impl RunError {
    pub(crate) fn unreadable(site: &Site, error: IoError) -> Self {
        Self::failed(Attempt::Read, site, error)
    }

    pub(crate) fn unwritable(site: &Site, error: IoError) -> Self {
        Self::failed(Attempt::Write, site, error)
    }

    pub(crate) fn failed(attempt: Attempt, site: &Site, error: IoError) -> Self {
        Self::Io {
            attempt,
            site: site.clone(),
            error,
        }
    }
}
