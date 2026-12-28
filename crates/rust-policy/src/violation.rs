use core::fmt::{Display, Formatter, Result as FormatResult};

use derive_more::{Display, From, IntoIterator};

use crate::source::{Position, RepoPath};

#[derive(Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct TypeName(String);

#[derive(Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct Reason(String);

#[derive(Clone, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Problem {
    #[display(
        "[no-comments] comments are not allowed: say it with names, types and tests, or in the crate's docs/. A human can approve a comment by adding `Approved by: @<username>` to it"
    )]
    Comment,
    #[display(
        "[no-primitives] `{_0}` says nothing about what it holds: wrap it in a newtype, `struct Name({_0});`"
    )]
    Primitive(TypeName),
    #[display(
        "[no-primitives] the field of a newtype must be private, so a value can only be built through its conversions"
    )]
    ExposedNewtype,
    #[display("[no-primitives] renaming `{_0}` on import hides it from this check")]
    RenamedPrimitive(TypeName),
    #[display(
        "[no-suppressions] fix the code instead of silencing the lint. A human can approve a suppression with `reason = \"... Approved by: @<username>\"`"
    )]
    Suppression,
    #[display(
        "[no-hidden-items] an item macro hides its contents from every other check: write the items out, use a generic, or use a derive"
    )]
    ItemMacro,
    #[display(
        "[inherit-lints] the crate must inherit the workspace lints: add `[lints]` with `workspace = true`"
    )]
    LintsNotInherited,
    #[display("[inherit-lints] this file overrides the workspace's lint configuration: delete it")]
    LocalLintConfiguration,
    #[display(
        "[crates-only] Rust files belong to a crate in `crates/<name>/`, where the checks reach them"
    )]
    OutsideCrates,
    #[display("[parse] {_0}")]
    Unparsable(Reason),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Finding {
    pub position: Position,
    pub problem: Problem,
}

#[derive(Debug, Default, PartialEq, Eq, IntoIterator)]
pub(crate) struct Findings(Vec<Finding>);

impl Findings {
    pub(crate) fn report(&mut self, position: Position, problem: Problem) {
        self.0.push(Finding { position, problem });
    }
}

impl From<Finding> for Findings {
    fn from(finding: Finding) -> Self {
        Self(vec![finding])
    }
}

impl Extend<Finding> for Findings {
    fn extend<Found>(&mut self, iter: Found)
    where
        Found: IntoIterator<Item = Finding>,
    {
        self.0.extend(iter);
    }
}

impl FromIterator<Finding> for Findings {
    fn from_iter<Found>(iter: Found) -> Self
    where
        Found: IntoIterator<Item = Finding>,
    {
        Self(iter.into_iter().collect())
    }
}

#[derive(Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
#[display("{file}:{position}: {problem}")]
struct Violation {
    file: RepoPath,
    position: Position,
    problem: Problem,
}

#[derive(Debug, Default)]
pub(crate) struct Violations(Vec<Violation>);

impl Violations {
    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn file_under(&mut self, file: &RepoPath, findings: Findings) {
        self.0.extend(findings.into_iter().map(|finding| Violation {
            file: file.clone(),
            position: finding.position,
            problem: finding.problem,
        }));
        self.0.sort();
    }
}

impl Display for Violations {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        self.0
            .iter()
            .try_for_each(|violation| writeln!(formatter, "{violation}"))
    }
}
