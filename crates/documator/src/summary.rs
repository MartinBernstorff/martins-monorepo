use core::fmt::Display as Displayed;

use derive_more::Display;

use crate::journal::{Journal, Level};

#[derive(Clone, Copy, Debug, Display)]
pub(crate) enum Noun {
    #[display("file")]
    File,
    #[display("warning")]
    Warning,
    #[display("error")]
    Error,
}

#[derive(Clone, Copy, Debug, Display)]
#[display("{count} {noun}{}", if *count == 1 { "" } else { "s" })]
pub(crate) struct Tally {
    count: Count,
    noun: Noun,
}

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq)]
struct Count(usize);

impl PartialEq<usize> for Count {
    fn eq(&self, other: &usize) -> bool {
        self.0 == *other
    }
}

impl Tally {
    pub(crate) fn of(noun: Noun, counted: impl IntoIterator) -> Self {
        Self {
            count: Count(counted.into_iter().count()),
            noun,
        }
    }
}

#[derive(Debug, Display)]
struct Line(String);

#[derive(Debug, Default)]
struct Replayed(Vec<Line>);

#[derive(Debug, Default)]
pub(crate) struct Summary {
    warnings: Replayed,
    errors: Replayed,
}

impl Summary {
    pub(crate) fn warn(&mut self, problem: &impl Displayed) {
        self.warnings.0.push(Line(problem.to_string()));
    }

    pub(crate) fn fail(&mut self, problem: &impl Displayed) {
        self.errors.0.push(Line(problem.to_string()));
    }

    pub(crate) fn close(&self, produced: Tally, journal: Journal) {
        let level = if !self.errors.0.is_empty() {
            Level::Error
        } else if !self.warnings.0.is_empty() {
            Level::Warning
        } else {
            Level::Info
        };
        let warnings = Tally::of(Noun::Warning, &self.warnings.0);
        let errors = Tally::of(Noun::Error, &self.errors.0);
        journal.log(level, &format_args!("{produced}, {warnings}, {errors}"));
        self.warnings
            .0
            .iter()
            .for_each(|warning| journal.warning(warning));
        self.errors.0.iter().for_each(|error| journal.error(error));
    }
}
