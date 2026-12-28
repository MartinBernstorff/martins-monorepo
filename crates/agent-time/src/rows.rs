use core::slice::Chunks;

use derive_more::{Display, From, IntoIterator};
use serde::Serialize;

use crate::identity::{AgentName, Branch, CallId, ProjectName, SessionId};
use crate::loki::EventCount;
use crate::naming::JoinedNames;
use crate::status::{Outcome, Placement, SleepRecord};
use crate::time::{Interval, Length, Moment};

#[derive(Clone, Debug, Display, From, Serialize, PartialEq, Eq, PartialOrd, Ord)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct StateName(String);

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct StateRow {
    pub session: SessionId,
    pub time: Interval,
    pub state: StateName,
    pub wait: Length,
    pub project: ProjectName,
    pub branch: Branch,
    pub sleep: SleepRecord,
    pub commands: JoinedNames,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct CommandRow {
    pub call: CallId,
    pub session: SessionId,
    pub agent: AgentName,
    pub start: Moment,
    pub duration: Length,
    pub asleep: Length,
    pub sleep: SleepRecord,
    pub outcome: Outcome,
    pub placement: Placement,
    pub names: JoinedNames,
    pub project: ProjectName,
    pub branch: Branch,
}

#[derive(Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[into_iterator(owned, ref)]
pub(crate) struct Rows<Entry>(Vec<Entry>);

#[derive(Clone, Copy, Debug)]
pub(crate) struct Batch<'rows, Entry>(&'rows [Entry]);

impl<Entry> Rows<Entry> {
    pub(crate) fn batches(&self) -> impl Iterator<Item = Batch<'_, Entry>> {
        let batches: Chunks<'_, Entry> = self.0.chunks(1_000);
        batches.map(Batch)
    }
}

impl<Entry> Batch<'_, Entry> {
    pub(crate) fn iter(&self) -> impl Iterator<Item = &Entry> {
        self.0.iter()
    }

    pub(crate) fn count(&self) -> EventCount {
        EventCount::from(self.0.len())
    }
}
