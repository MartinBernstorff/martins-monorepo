use core::fmt::Display;
use std::collections::BTreeMap;

use crate::error::RunError;
use crate::failure::{Failure, Failures, Note, Outcome};
use crate::job::Job;
use crate::ledger::{Admission, Claim, Ledger, Mode};
use crate::path::{RelativePath, RelativePaths};
use crate::renderer::{Landing, Renderer};
use crate::structural::{Claimants, misplacement};
use crate::summary::{Noun, Summary, Tally};
use crate::vault::Vault;

struct Mirrored {
    claims: Claims,
    failures: Failures,
}

struct Claims(Vec<Claim>);

fn mirror(job: &Job, files: &RelativePaths) -> Mirrored {
    let mut failures = Failures::default();
    let mut contenders = BTreeMap::<RelativePath, Vec<RelativePath>>::new();
    let mut order = Vec::new();
    for file in files {
        if let Some(misplaced) = misplacement(file) {
            failures.push(refused(job, misplaced.path, &misplaced.mark));
            continue;
        }
        let destination = file.unmarked();
        let claimants = contenders.entry(destination.clone()).or_default();
        if claimants.is_empty() {
            order.push(destination);
        }
        claimants.push(file.clone());
    }
    let mut claims = Vec::new();
    for destination in order {
        let claimants = contenders.remove(&destination).unwrap_or_default();
        if let [only] = claimants.as_slice() {
            claims.push(Claim {
                source: only.clone().into(),
                target: destination.into(),
            });
        } else {
            let named = Claimants::from(RelativePaths::from(claimants)).joined();
            let reason = format!("refusing to write: claimed by {named}");
            failures.push(refused(job, destination, &reason));
        }
    }
    Mirrored {
        claims: Claims(claims),
        failures,
    }
}

fn refused(job: &Job, site: RelativePath, reason: &impl Display) -> Failure {
    let failure = Failure {
        site,
        note: Note::of(reason),
        outcome: Outcome::ContentFailure,
    };
    job.journal.error(&failure);
    failure
}

pub(crate) fn render(job: &Job) -> Result<Outcome, RunError> {
    let files = job.input_dir.files()?;
    let mut summary = Summary::default();
    let mut ledger = Ledger::open(&job.output_dir, job.journal, job.policy);
    let Mirrored {
        claims: Claims(claims),
        mut failures,
    } = mirror(job, &files);
    let produced = claims.iter().map(|claim| claim.target.clone()).collect();
    if let Some(takeover) = ledger.take_over(&produced) {
        summary.warn(&takeover);
    }
    failures.extend(ledger.settle_orphans(&produced)?);
    let vault = Vault::index(&job.input_dir, &files);
    let landings = vault
        .attachments()
        .iter()
        .map(|found| Landing {
            attachment: found.clone(),
            destination: found.as_ref().unmarked().into(),
        })
        .collect();
    failures.extend(ledger.claim(claims.iter().cloned())?);
    let renderer = Renderer {
        vault: &vault,
        shell: &job.shell(),
        journal: job.journal,
    };
    let mut written = Vec::new();
    for claim in &claims {
        if ledger.admit(&claim.target, &mut failures) == Admission::Refused {
            continue;
        }
        let artifact = renderer.artifact(
            claim.source.as_ref(),
            &claim.target,
            &landings,
            &mut failures,
        )?;
        ledger.land(claim, &artifact, &mut failures)?;
        written.push(claim);
        let verb = match job.policy.mode {
            Mode::Write => "rendered",
            Mode::Check => "checked",
        };
        job.journal.info(&format_args!("{verb} {}", claim.source));
    }
    ledger.close()?;
    for failure in &failures {
        summary.fail(failure);
    }
    summary.close(Tally::of(Noun::File, written), job.journal);
    Ok(failures.worst())
}
