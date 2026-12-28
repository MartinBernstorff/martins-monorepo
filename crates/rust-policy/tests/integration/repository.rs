use std::fs::{create_dir_all, write};
use std::process::Command;

use derive_more::{Display, From};
use tempfile::TempDir;

#[derive(Clone, Copy, Debug, From)]
pub(crate) struct FilePath(&'static str);

#[derive(Clone, Copy, Debug, From)]
pub(crate) struct Content(&'static str);

#[derive(Debug, Display, PartialEq, Eq, From)]
#[from(String, &str)]
pub(crate) struct Report(String);

#[derive(Debug)]
pub(crate) struct Repository(TempDir);

impl Report {
    pub(crate) fn contains(&self, wanted: &Self) -> bool {
        self.0.contains(&wanted.0)
    }
}

impl Repository {
    pub(crate) fn new() -> Self {
        let repository = Self(TempDir::new().unwrap());
        let initialized = Command::new("git")
            .args(["init", "--quiet"])
            .current_dir(repository.0.path())
            .status()
            .unwrap();
        assert!(initialized.success(), "git init failed");
        repository
    }

    pub(crate) fn with(self, file: FilePath, content: Content) -> Self {
        let site = self.0.path().join(file.0);
        create_dir_all(site.parent().unwrap()).unwrap();
        write(site, content.0).unwrap();
        self
    }

    pub(crate) fn violations(&self) -> Report {
        let checked = Command::new(env!("CARGO_BIN_EXE_rust-policy"))
            .current_dir(self.0.path())
            .output()
            .unwrap();
        let report = String::from_utf8(checked.stderr).unwrap();
        assert_eq!(checked.status.success(), report.is_empty(), "{report}");
        Report(report)
    }
}
