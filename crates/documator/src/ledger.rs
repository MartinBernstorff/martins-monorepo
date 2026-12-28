use core::fmt::Display as Displayed;
use std::fs::{
    File, Permissions, create_dir_all, metadata, read, read_dir, remove_dir, remove_file,
    set_permissions, write,
};
use std::io::{Error as IoError, Result as IoResult};
use std::os::unix::fs::PermissionsExt as _;
use std::time::SystemTime;

use derive_more::Display;

use crate::directory::{OutputDir, Site};
use crate::error::RunError;
use crate::failure::{Failure, Failures, Note, Outcome};
use crate::journal::Journal;
use crate::manifest::{Bookkeeping, Destinations, Manifest, clear_claims};
use crate::path::{DestinationPath, RelativePath, TemplatePath};
use crate::summary::{Noun, Tally};
use crate::text::Markdown;
use crate::vault::FileContent;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Mode {
    Write,
    Check,
}

impl From<bool> for Mode {
    fn from(is_check: bool) -> Self {
        if is_check { Self::Check } else { Self::Write }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Adoption {
    Refuse,
    Adopt,
}

impl From<bool> for Adoption {
    fn from(is_adopting: bool) -> Self {
        if is_adopting {
            Self::Adopt
        } else {
            Self::Refuse
        }
    }
}

#[derive(Debug, Display)]
enum Problem {
    #[display("refusing to overwrite: not written by documator (pass --adopt to take ownership)")]
    Untracked,
    #[display("would overwrite: not written by documator (--adopt)")]
    Adoptable,
    #[display("refusing to write: {_0} is not a directory")]
    Obstructed(RelativePath),
    #[display("refusing to write: documator keeps its own bookkeeping there")]
    Reserved,
    #[display("out of date: re-run documator to write it")]
    Stale,
    #[display("no longer produced: re-run documator to prune it")]
    Orphaned,
}

#[derive(Debug, Display)]
#[display(
    "{} {} not previously written by documator",
    if *mode == Mode::Check { "would adopt" } else { "adopted" },
    Tally::of(Noun::File, adopted)
)]
pub(crate) struct Takeover {
    adopted: Destinations,
    mode: Mode,
}

#[derive(Clone, Debug)]
pub(crate) struct Claim {
    pub source: TemplatePath,
    pub target: DestinationPath,
}

#[derive(Debug)]
struct FileMode(Permissions);

impl PartialEq for FileMode {
    fn eq(&self, other: &Self) -> bool {
        self.0.mode() == other.0.mode()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Freshness {
    Current,
    Stale,
}

#[derive(Debug)]
pub(crate) struct Artifact {
    content: FileContent,
    mode: Option<FileMode>,
    modified: Option<Modified>,
}

#[derive(Clone, Copy, Debug)]
struct Modified(SystemTime);

impl Artifact {
    pub(crate) const fn verbatim(content: FileContent) -> Self {
        Self {
            content,
            mode: None,
            modified: None,
        }
    }

    pub(crate) fn copy_of(source: &Site) -> Result<Self, RunError> {
        let load = || -> IoResult<Self> {
            let copied = metadata(source)?;
            Ok(Self {
                content: FileContent::from(read(source)?),
                mode: Some(FileMode(copied.permissions())),
                modified: Some(Modified(copied.modified()?)),
            })
        };
        load().map_err(|error| RunError::unreadable(source, error))
    }

    fn compare(&self, site: &Site) -> IoResult<Freshness> {
        if !site.is_file() || read(site)? != *self.content.as_ref() {
            return Ok(Freshness::Stale);
        }
        let landed = FileMode(metadata(site)?.permissions());
        Ok(match &self.mode {
            Some(mode) if *mode != landed => Freshness::Stale,
            Some(_) | None => Freshness::Current,
        })
    }

    fn write_to(&self, site: &Site) -> IoResult<()> {
        create_dir_all(site.parent())?;
        let replaces_a_copy = self.mode.is_some() && site.is_file();
        if replaces_a_copy {
            remove_file(site)?;
        }
        write(site, self.content.as_ref())?;
        if let Some(modified) = self.modified {
            File::options()
                .write(true)
                .open(site)?
                .set_modified(modified.0)?;
        }
        if let Some(mode) = &self.mode {
            set_permissions(site, mode.0.clone())?;
        }
        Ok(())
    }
}

impl From<Markdown> for Artifact {
    fn from(text: Markdown) -> Self {
        Self::verbatim(FileContent::from(text.to_string().into_bytes()))
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Policy {
    pub mode: Mode,
    pub adoption: Adoption,
}

pub(crate) struct Ledger<'run> {
    output_dir: &'run OutputDir,
    journal: Journal,
    policy: Policy,
    tracked: Destinations,
    owned: Destinations,
    refused: Destinations,
    written: Manifest,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Admission {
    Admitted,
    Refused,
}

impl<'run> Ledger<'run> {
    pub(crate) fn open(output_dir: &'run OutputDir, journal: Journal, policy: Policy) -> Self {
        let tracked = Manifest::read(output_dir, journal).destinations();
        let mut owned = tracked.clone();
        owned.absorb(Manifest::read_claims(output_dir).destinations());
        Self {
            output_dir,
            journal,
            policy,
            tracked,
            owned,
            refused: Destinations::default(),
            written: Manifest::default(),
        }
    }

    pub(crate) fn take_over(&mut self, produced: &Destinations) -> Option<Takeover> {
        if self.policy.adoption == Adoption::Refuse {
            return None;
        }
        let adopted = produced
            .into_iter()
            .filter(|target| matches!(self.refusal(target), Some(Problem::Untracked)))
            .cloned()
            .collect::<Destinations>();
        if adopted.is_empty() {
            return None;
        }
        if self.policy.mode == Mode::Write {
            for target in &adopted {
                self.journal.info(&format_args!("adopted {target}"));
            }
            self.owned.absorb(adopted.clone());
        }
        Some(Takeover {
            adopted,
            mode: self.policy.mode,
        })
    }

    pub(crate) fn settle_orphans(&self, produced: &Destinations) -> Result<Failures, RunError> {
        let orphans = self
            .tracked
            .without(produced)
            .filter(|target| self.site(target).is_file());
        match self.policy.mode {
            Mode::Check => Ok(orphans
                .map(|target| self.fail(target, &Problem::Orphaned, Outcome::ContentFailure))
                .collect()),
            Mode::Write => {
                let mut emptied = Destinations::default();
                for target in orphans {
                    self.prune(target)?;
                    emptied.insert(target.as_ref().parent().into());
                }
                for folder in &emptied {
                    self.remove_emptied(folder.as_ref())?;
                }
                Ok(Failures::default())
            }
        }
    }

    fn prune(&self, target: &DestinationPath) -> Result<(), RunError> {
        self.journal.info(&format_args!("pruned {target}"));
        let site = self.site(target);
        remove_file(&site).map_err(|error| RunError::unwritable(&site, error))
    }

    fn remove_emptied(&self, folder: &RelativePath) -> Result<(), RunError> {
        let mut current = folder.clone();
        while !current.is_root() {
            let site = self.output_dir.at(&current);
            let failed = |error: IoError| RunError::unwritable(&site, error);
            if !site.is_dir() || read_dir(&site).map_err(failed)?.next().is_some() {
                break;
            }
            remove_dir(&site).map_err(failed)?;
            current = current.parent();
        }
        Ok(())
    }

    pub(crate) fn claim(
        &mut self,
        claims: impl IntoIterator<Item = Claim>,
    ) -> Result<Failures, RunError> {
        let mut failures = Failures::default();
        if self.policy.mode == Mode::Check {
            return Ok(failures);
        }
        let mut claimed = Manifest::default();
        for claim in claims {
            match self.blocked(&claim.target) {
                None => claimed.record(claim.source, claim.target),
                Some(failure) => {
                    failures.push(failure);
                    self.refused.insert(claim.target);
                }
            }
        }
        claimed.write(self.output_dir, Bookkeeping::Claims)?;
        Ok(failures)
    }

    pub(crate) fn admit(&self, target: &DestinationPath, failures: &mut Failures) -> Admission {
        if self.refused.contains(target) {
            return Admission::Refused;
        }
        let blocked = self.blocked(target);
        let admission = if blocked.is_some() {
            Admission::Refused
        } else {
            Admission::Admitted
        };
        failures.extend(blocked);
        admission
    }

    pub(crate) fn land(
        &mut self,
        claim: &Claim,
        artifact: &Artifact,
        failures: &mut Failures,
    ) -> Result<(), RunError> {
        let site = self.site(&claim.target);
        match self.policy.mode {
            Mode::Write => artifact
                .write_to(&site)
                .map_err(|error| RunError::unwritable(&site, error))?,
            Mode::Check => {
                let freshness = artifact
                    .compare(&site)
                    .map_err(|error| RunError::unreadable(&site, error))?;
                if freshness == Freshness::Stale {
                    failures.push(self.fail(
                        &claim.target,
                        &Problem::Stale,
                        Outcome::ContentFailure,
                    ));
                }
            }
        }
        self.owned.insert(claim.target.clone());
        self.written
            .record(claim.source.clone(), claim.target.clone());
        Ok(())
    }

    pub(crate) fn close(self) -> Result<(), RunError> {
        if self.policy.mode == Mode::Write {
            self.written.write(self.output_dir, Bookkeeping::Manifest)?;
            clear_claims(self.output_dir)?;
        }
        Ok(())
    }

    fn site(&self, target: &DestinationPath) -> Site {
        self.output_dir.at(target.as_ref())
    }

    fn refusal(&self, target: &DestinationPath) -> Option<Problem> {
        if Bookkeeping::reserves(target) {
            return Some(Problem::Reserved);
        }
        if self.site(target).is_occupied() && !self.owned.contains(target) {
            return Some(Problem::Untracked);
        }
        let mut ancestor = RelativePath::default();
        let parent = target.as_ref().parent();
        for segment in parent.segments() {
            ancestor = ancestor.join(segment);
            let occupied = self.output_dir.at(&ancestor);
            if occupied.is_occupied() && !occupied.is_dir() {
                return Some(Problem::Obstructed(ancestor));
            }
        }
        None
    }

    fn blocked(&self, target: &DestinationPath) -> Option<Failure> {
        let refusal = self.refusal(target)?;
        let is_adoptable =
            matches!(refusal, Problem::Untracked) && self.policy.adoption == Adoption::Adopt;
        Some(if is_adoptable {
            self.fail(target, &Problem::Adoptable, Outcome::ContentFailure)
        } else {
            self.fail(target, &refusal, Outcome::ImpossibleRun)
        })
    }

    fn fail(
        &self,
        target: &DestinationPath,
        problem: &impl Displayed,
        outcome: Outcome,
    ) -> Failure {
        let failure = Failure {
            site: target.as_ref().clone(),
            note: Note::of(problem),
            outcome,
        };
        self.journal.error(&failure);
        failure
    }
}
