use std::collections::BTreeMap;

use derive_more::{Display, From, Into};

use crate::status::Completeness;
use crate::time::Moment;

#[derive(Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct FilePath(String);

#[derive(Clone, Copy, Debug, From, Into, PartialEq, Eq)]
pub(crate) struct FileSize(i64);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct FileVersion {
    pub size: FileSize,
    pub modified: Moment,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct KnownFile {
    pub path: FilePath,
    pub version: FileVersion,
    pub completeness: Completeness,
}

#[derive(Debug, Default)]
pub(crate) struct KnownFiles(BTreeMap<FilePath, FileVersion>);

impl KnownFiles {
    pub(crate) fn is_done(&self, path: &FilePath, version: FileVersion) -> bool {
        self.0.get(path) == Some(&version)
    }
}

impl FromIterator<KnownFile> for KnownFiles {
    fn from_iter<Files>(iter: Files) -> Self
    where
        Files: IntoIterator<Item = KnownFile>,
    {
        Self(
            iter.into_iter()
                .filter(|file| file.completeness == Completeness::Complete)
                .map(|file| (file.path, file.version))
                .collect(),
        )
    }
}
