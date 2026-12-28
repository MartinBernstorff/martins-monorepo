use core::fmt::Debug;
use std::fs::{read_dir, read_to_string};
use std::process::{Command, Stdio};

use derive_more::{Display, IntoIterator};
use serde::Deserialize;
use serde_json::from_str;

use crate::tree::{Content, EntryPath, Sandbox, Tree};

#[derive(Clone, Debug, Deserialize, Display)]
#[serde(transparent)]
struct Argument(String);

#[derive(Clone, Debug, Deserialize)]
#[serde(transparent)]
struct Arguments(Vec<Argument>);

#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq)]
#[serde(transparent)]
struct ExitStatus(i32);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(transparent)]
struct Log(Vec<Content>);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(transparent)]
struct Removed(Vec<EntryPath>);

#[derive(Debug, Deserialize, Display)]
#[serde(transparent)]
struct Name(String);

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Scenario {
    name: Name,
    args: Arguments,
    before: Tree,
    #[serde(flatten)]
    expected: Run,
}

#[derive(Debug, Deserialize, PartialEq, Eq)]
struct Run {
    exit: ExitStatus,
    log: Option<Log>,
    changed: Tree,
    removed: Removed,
}

#[derive(Debug, Display)]
pub(crate) struct Mismatch(String);

#[derive(Debug, IntoIterator)]
pub(crate) struct Mismatches(Vec<Mismatch>);

#[derive(Debug, Deserialize)]
#[serde(transparent)]
pub(crate) struct Suite(Vec<Scenario>);

#[derive(Debug, IntoIterator)]
pub(crate) struct Suites(Vec<Suite>);

impl Suites {
    pub(crate) fn recorded() -> Self {
        let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/scenarios");
        Self(
            read_dir(folder)
                .unwrap()
                .map(|file| read_to_string(file.unwrap().path()).unwrap())
                .map(|json| from_str(&json).unwrap())
                .collect(),
        )
    }
}

impl Suite {
    pub(crate) fn mismatches(&self) -> Mismatches {
        Mismatches(self.0.iter().filter_map(Scenario::mismatch).collect())
    }
}

impl Scenario {
    fn run(&self) -> Run {
        let sandbox = Sandbox::holding(&self.before).unwrap();
        let start = sandbox.snapshot().unwrap();
        let finished = Command::new(env!("CARGO_BIN_EXE_documator"))
            .args(self.args.0.iter().map(ToString::to_string))
            .current_dir(sandbox.root())
            .stdin(Stdio::null())
            .output()
            .unwrap();
        let end = sandbox.snapshot().unwrap();
        let stderr = String::from_utf8(finished.stderr).unwrap();
        let logged = sandbox.anonymized(&stderr.into());
        Run {
            exit: ExitStatus(finished.status.code().unwrap()),
            log: self.expected.log.as_ref().map(|_log| {
                Log(logged
                    .lines()
                    .map(|line| line.without_timestamp())
                    .collect())
            }),
            changed: end.changed_since(&start),
            removed: Removed(start.paths_missing_from(&end).cloned().collect()),
        }
    }

    fn mismatch(&self) -> Option<Mismatch> {
        let actual = self.run();
        (actual != self.expected).then(|| {
            Mismatch(format!(
                "{}\nexpected: {:#?}\nactual: {actual:#?}",
                self.name, self.expected
            ))
        })
    }
}
