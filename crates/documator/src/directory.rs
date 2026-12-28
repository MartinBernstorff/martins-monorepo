use core::str::FromStr;
use std::fs::{canonicalize, metadata, read_dir};
use std::io::Error as IoError;
use std::path::{Path, PathBuf};

use derive_more::{AsRef, Display, From};
use thiserror::Error;

use crate::error::RunError;
use crate::path::{RelativePath, RelativePaths, Segment};

#[derive(AsRef, Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[as_ref(Path)]
#[display("{}", _0.display())]
pub(crate) struct Site(PathBuf);

#[derive(Debug, Error)]
pub(crate) enum InvalidDirectory {
    #[error("path does not exist: {0}")]
    Missing(Site),
    #[error("path is not a directory: {0}")]
    NotADirectory(Site),
}

#[derive(Clone, Debug)]
struct ExistingDirectory(PathBuf);

impl ExistingDirectory {
    fn at(&self, path: &RelativePath) -> Site {
        if path.is_root() {
            Site(self.0.clone())
        } else {
            Site(self.0.join(path))
        }
    }
}

impl FromStr for ExistingDirectory {
    type Err = InvalidDirectory;

    fn from_str(raw: &str) -> Result<Self, InvalidDirectory> {
        let path = PathBuf::from(raw);
        if !path.exists() {
            return Err(InvalidDirectory::Missing(Site(path)));
        }
        if !path.is_dir() {
            return Err(InvalidDirectory::NotADirectory(Site(path)));
        }
        Ok(Self(path))
    }
}

#[derive(Clone, Debug)]
pub(crate) struct InputDir(ExistingDirectory);

#[derive(Clone, Debug)]
pub(crate) struct OutputDir(ExistingDirectory);

impl FromStr for InputDir {
    type Err = InvalidDirectory;

    fn from_str(raw: &str) -> Result<Self, InvalidDirectory> {
        raw.parse().map(Self)
    }
}

impl FromStr for OutputDir {
    type Err = InvalidDirectory;

    fn from_str(raw: &str) -> Result<Self, InvalidDirectory> {
        raw.parse().map(Self)
    }
}

impl InputDir {
    pub(crate) fn root(&self) -> Site {
        self.at(&RelativePath::default())
    }

    pub(crate) fn at(&self, path: &RelativePath) -> Site {
        self.0.at(path)
    }

    pub(crate) fn entries(&self, folder: &RelativePath) -> Result<RelativePaths, RunError> {
        let site = self.at(folder);
        let unlisted = |error: IoError| RunError::unreadable(&site, error);
        read_dir(&site)
            .map_err(unlisted)?
            .map(|entry| {
                let name = entry.map_err(unlisted)?.file_name();
                let segment = name
                    .to_str()
                    .ok_or_else(|| RunError::UnrepresentableName(site.clone()))?;
                Ok(folder.join(Segment::from(segment)))
            })
            .collect::<Result<RelativePaths, RunError>>()
            .map(RelativePaths::sorted)
    }

    pub(crate) fn trail(&self) -> Result<Trail, RunError> {
        Trail::starting_at(&self.root())
    }

    pub(crate) fn files_below(&self, folder: &RelativePath) -> Result<RelativePaths, RunError> {
        let trail = Trail::starting_at(&self.at(folder))?;
        self.files_along(folder, &trail).map(RelativePaths::sorted)
    }

    fn files_along(&self, folder: &RelativePath, trail: &Trail) -> Result<RelativePaths, RunError> {
        let mut files = RelativePaths::default();
        for entry in self.entries(folder)? {
            let site = self.at(&entry);
            if let Some(entered) = trail.entering(&site)? {
                files.extend(self.files_along(&entry, &entered)?);
            }
            if site.is_file() {
                files.extend([entry]);
            }
        }
        Ok(files)
    }

    pub(crate) fn files(&self) -> Result<RelativePaths, RunError> {
        self.files_below(&RelativePath::default())
    }
}

impl OutputDir {
    pub(crate) fn root(&self) -> Site {
        self.at(&RelativePath::default())
    }

    pub(crate) fn at(&self, path: &RelativePath) -> Site {
        self.0.at(path)
    }
}

#[derive(Clone, Debug)]
pub(crate) struct Trail(Vec<Site>);

impl Trail {
    fn starting_at(folder: &Site) -> Result<Self, RunError> {
        Ok(Self(vec![folder.resolved()?]))
    }

    pub(crate) fn entering(&self, folder: &Site) -> Result<Option<Self>, RunError> {
        if !folder.is_dir() {
            return Ok(None);
        }
        let resolved = folder.resolved()?;
        let leads_back = self
            .0
            .iter()
            .any(|visited| visited.0.starts_with(&resolved.0));
        if leads_back {
            return Ok(None);
        }
        let mut entered = self.clone();
        entered.0.push(resolved);
        Ok(Some(entered))
    }
}

impl Site {
    pub(crate) fn is_occupied(&self) -> bool {
        self.0.exists() || self.0.is_symlink()
    }

    pub(crate) fn is_file(&self) -> bool {
        metadata(&self.0).is_ok_and(|found| found.is_file())
    }

    pub(crate) fn is_dir(&self) -> bool {
        self.0.is_dir()
    }

    pub(crate) fn is_editor_or_tool_file(&self) -> bool {
        let is_in_a_tool_directory = self.0.components().any(|component| {
            matches!(
                component.as_os_str().to_str(),
                Some(".git" | ".hg" | ".svn" | ".idea" | ".venv" | "node_modules" | "__pycache__")
            )
        });
        let name = self
            .0
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_default();
        let is_swap_file = name
            .rsplit_once('.')
            .is_some_and(|(_, suffix)| suffix.len() == 3 && suffix.starts_with("sw"));
        is_in_a_tool_directory
            || is_swap_file
            || name.ends_with('~')
            || name.starts_with(".#")
            || name == ".DS_Store"
    }

    pub(crate) fn parent(&self) -> Self {
        Self(
            self.0
                .parent()
                .map_or_else(|| self.0.clone(), Path::to_path_buf),
        )
    }

    fn resolved(&self) -> Result<Self, RunError> {
        canonicalize(&self.0)
            .map(Self)
            .map_err(|error| RunError::unreadable(self, error))
    }
}

#[derive(Debug, Display)]
pub(crate) enum ConflictReason {
    #[display("input and output directories are the same")]
    Identical,
    #[display("output directory is nested inside the input directory")]
    OutputNestedInInput,
}

#[derive(Debug, Display)]
#[display("{reason}: input={input} output={output}")]
pub(crate) struct DirectoryConflict {
    reason: ConflictReason,
    input: Site,
    output: Site,
}

pub(crate) fn directory_conflict(
    input_dir: &InputDir,
    output_dir: &OutputDir,
) -> Result<Option<DirectoryConflict>, RunError> {
    let input = input_dir.root().resolved()?;
    let output = output_dir.root().resolved()?;
    let reason = if input == output {
        ConflictReason::Identical
    } else if output.0.starts_with(&input.0) {
        ConflictReason::OutputNestedInInput
    } else {
        return Ok(None);
    };
    Ok(Some(DirectoryConflict {
        reason,
        input,
        output,
    }))
}
