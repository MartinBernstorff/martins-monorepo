use crate::directory::directory_conflict;
use crate::directory::{InputDir, OutputDir};
use crate::error::RunError;
use crate::execution::{Shell, Timeout};
use crate::failure::Outcome;
use crate::interrupt::Interrupt;
use crate::journal::Journal;
use crate::ledger::Policy;
use crate::render::render;
use crate::skills::skills;

#[derive(Clone, Copy, Debug)]
pub(crate) enum Layout {
    Mirrored,
    Skills,
}

pub(crate) struct Job {
    pub layout: Layout,
    pub input_dir: InputDir,
    pub output_dir: OutputDir,
    pub policy: Policy,
    pub timeout: Timeout,
    pub journal: Journal,
    pub interrupt: Interrupt,
}

impl Job {
    pub(crate) fn run(&self) -> Result<Outcome, RunError> {
        self.require_separate_directories()?;
        match self.layout {
            Layout::Mirrored => render(self),
            Layout::Skills => skills(self),
        }
    }

    pub(crate) fn require_separate_directories(&self) -> Result<(), RunError> {
        directory_conflict(&self.input_dir, &self.output_dir)?
            .map_or(Ok(()), |conflict| Err(RunError::Conflict(conflict)))
    }

    pub(crate) const fn shell(&self) -> Shell<'_> {
        Shell {
            timeout: self.timeout,
            interrupt: &self.interrupt,
        }
    }
}
