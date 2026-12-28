use core::fmt::Display as Displayed;

use derive_more::{Display, IntoIterator};

use crate::path::RelativePath;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Outcome {
    #[default]
    Clean,
    ContentFailure,
    ImpossibleRun,
}

#[derive(Clone, Debug, Display)]
pub(crate) struct Note(String);

impl Note {
    pub(crate) fn of(reason: &impl Displayed) -> Self {
        Self(reason.to_string())
    }
}

#[derive(Clone, Debug, Display)]
#[display("{site}: {note}")]
pub(crate) struct Failure {
    pub site: RelativePath,
    pub note: Note,
    pub outcome: Outcome,
}

#[derive(Debug, Default, IntoIterator)]
#[into_iterator(owned, ref)]
pub(crate) struct Failures(Vec<Failure>);

impl Failures {
    pub(crate) fn push(&mut self, failure: Failure) {
        self.0.push(failure);
    }

    pub(crate) fn worst(&self) -> Outcome {
        self.0
            .iter()
            .map(|failure| failure.outcome)
            .max()
            .unwrap_or_default()
    }
}

impl From<Failure> for Failures {
    fn from(failure: Failure) -> Self {
        Self(vec![failure])
    }
}

impl Extend<Failure> for Failures {
    fn extend<Found>(&mut self, iter: Found)
    where
        Found: IntoIterator<Item = Failure>,
    {
        self.0.extend(iter);
    }
}

impl FromIterator<Failure> for Failures {
    fn from_iter<Found>(iter: Found) -> Self
    where
        Found: IntoIterator<Item = Failure>,
    {
        Self(iter.into_iter().collect())
    }
}
