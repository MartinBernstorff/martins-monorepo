use derive_more::{AsRef, Display, From};
use proc_macro2::Span;
use syn::spanned::Spanned;

#[derive(AsRef, Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[as_ref(str)]
pub(crate) struct RepoPath(String);

#[derive(AsRef, Debug, From)]
#[as_ref(str)]
pub(crate) struct FileText(String);

#[derive(Clone, Copy, Debug, AsRef, From)]
#[as_ref(str)]
pub(crate) struct Snippet<'source>(&'source str);

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
struct Line(usize);

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
struct Column(usize);

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
#[display("{line}:{column}")]
pub(crate) struct Position {
    line: Line,
    column: Column,
}

impl Position {
    pub(crate) const START: Self = Self {
        line: Line(1),
        column: Column(1),
    };

    pub(crate) fn of(node: &impl Spanned) -> Self {
        Self::from(node.span())
    }

    pub(crate) fn after(self, passed: Snippet<'_>) -> Self {
        passed
            .as_ref()
            .chars()
            .fold(self, |position, character| match character {
                '\n' => Self {
                    line: Line(position.line.0.saturating_add(1)),
                    column: Column(1),
                },
                _ => Self {
                    line: position.line,
                    column: Column(position.column.0.saturating_add(1)),
                },
            })
    }
}

impl From<Span> for Position {
    fn from(span: Span) -> Self {
        let start = span.start();
        Self {
            line: Line(start.line),
            column: Column(start.column.saturating_add(1)),
        }
    }
}
