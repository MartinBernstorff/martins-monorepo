use std::collections::BTreeMap;

use derive_more::{Display, IntoIterator};

use crate::embed::Chain;
use crate::error::RunError;
use crate::failure::{Failures, Outcome};
use crate::frontmatter::{Declared, compose, partition};
use crate::job::Job;
use crate::ledger::{Admission, Artifact, Claim, Ledger, Mode};
use crate::path::{
    DestinationPath, NotePath, PathClass, RelativePath, RelativePaths, Segment, SkillName,
};
use crate::renderer::{Landing, Landings, Origin, Renderer, with_notice};
use crate::sections::emitted;
use crate::structural::{
    Claimants, Collision, Derived, StructuralFailure, StructuralFailures, misplacement,
};
use crate::summary::{Noun, Summary, Tally};
use crate::text::Markdown;
use crate::vault::Vault;

#[derive(Debug)]
struct Template {
    derived: Derived,
    bundle: RelativePaths,
}

#[derive(Debug, Default, IntoIterator)]
struct Templates(Vec<Template>);

fn templates(job: &Job, folder: &RelativePath) -> Result<Templates, RunError> {
    let entries = job
        .input_dir
        .entries(folder)?
        .into_iter()
        .filter(|entry| entry.class() == PathClass::Open)
        .collect::<RelativePaths>();
    let manifest = folder.join(Segment::from("SKILL.md"));
    if entries.contains(&manifest)
        && job.input_dir.at(&manifest).is_file()
        && let Some(derived) = Derived::from_path(manifest)
    {
        let bundle = bundle_of(job, &derived, folder)?;
        return Ok(Templates(vec![Template { derived, bundle }]));
    }
    let mut found = Templates::default();
    for entry in &entries {
        if job.input_dir.at(entry).is_dir() {
            found.0.extend(templates(job, entry)?);
        }
    }
    found.0.extend(
        entries
            .into_iter()
            .filter(|entry| entry.is_markdown() && job.input_dir.at(entry).is_file())
            .filter_map(Derived::from_path)
            .map(|derived| Template {
                derived,
                bundle: RelativePaths::default(),
            }),
    );
    Ok(found)
}

fn bundle_of(
    job: &Job,
    derived: &Derived,
    folder: &RelativePath,
) -> Result<RelativePaths, RunError> {
    Ok(job
        .input_dir
        .files_below(folder)?
        .into_iter()
        .filter(|path| *path != derived.source && path.class() == PathClass::Open)
        .filter(|path| misplacement(path).is_none())
        .collect())
}

fn without_invalid_names(templates: Templates, structural: &mut StructuralFailures) -> Templates {
    let mut named = Templates::default();
    for template in templates {
        if template.derived.name.is_valid() {
            named.0.push(template);
        } else {
            structural.push(StructuralFailure::InvalidName(template.derived));
        }
    }
    named
}

fn without_collisions(templates: Templates, structural: &mut StructuralFailures) -> Templates {
    let mut order = Vec::<SkillName>::new();
    let mut claims = BTreeMap::<SkillName, Vec<Template>>::new();
    for template in templates {
        let name = template.derived.name.clone();
        let claimants = claims.entry(name.clone()).or_default();
        if claimants.is_empty() {
            order.push(name);
        }
        claimants.push(template);
    }
    let mut unique = Templates::default();
    for name in order {
        let mut claimants = claims.remove(&name).unwrap_or_default().into_iter();
        let Some(first) = claimants.next() else {
            continue;
        };
        let rest = claimants
            .map(|template| template.derived.source)
            .collect::<RelativePaths>();
        if (&rest).into_iter().next().is_none() {
            unique.0.push(first);
        } else {
            structural.push(StructuralFailure::Collision(Collision {
                name,
                first: first.derived.source,
                rest: Claimants::from(rest),
            }));
        }
    }
    unique
}

#[derive(Debug)]
struct Skill {
    template: Template,
    declared: Declared,
    body: Markdown,
}

fn read_skill(vault: &Vault<'_>, template: Template) -> Result<Skill, StructuralFailure> {
    let derived = template.derived.clone();
    let written = match vault.read(&NotePath::from(derived.source.clone())) {
        Ok(written) => written,
        Err(error) => return Err(StructuralFailure::Unreadable(derived, error.into())),
    };
    let authored = partition(written.text());
    let declared = Declared::from(authored.declared);
    if declared.has_name() {
        return Err(StructuralFailure::DeclaredName(derived));
    }
    if declared.has_empty_description() {
        return Err(StructuralFailure::EmptyDescription(derived));
    }
    if authored.body.is_blank() {
        return Err(StructuralFailure::EmptyTemplate(derived));
    }
    Ok(Skill {
        template,
        declared,
        body: Markdown::from(authored.body),
    })
}

#[derive(Clone, Copy, Debug, Display)]
enum Verb {
    #[display("compiled")]
    Compiled,
    #[display("bundled")]
    Bundled,
    #[display("checked")]
    Checked,
}

struct Output {
    verb: Verb,
    claim: Claim,
    artifact: Artifact,
}

struct Compiler<'run> {
    renderer: Renderer<'run>,
    failures: Failures,
    outputs: Outputs,
}

struct Outputs(Vec<Output>);

struct Folder<'skill> {
    name: &'skill SkillName,
    source: RelativePath,
}

impl Folder<'_> {
    fn destination_of(&self, path: &RelativePath) -> DestinationPath {
        RelativePath::default()
            .join(Segment::from(self.name.as_ref()))
            .join_path(&path.below(&self.source))
            .into()
    }
}

impl Compiler<'_> {
    fn compile(&mut self, skill: &Skill) -> Result<(), RunError> {
        let derived = &skill.template.derived;
        let folder = Folder {
            name: &derived.name,
            source: derived.source.parent(),
        };
        let landings = (&skill.template.bundle)
            .into_iter()
            .filter(|path| !path.is_markdown())
            .map(|path| Landing {
                attachment: path.clone().into(),
                destination: folder.destination_of(path),
            })
            .collect::<Landings>();
        let target = DestinationPath::from(
            RelativePath::default()
                .join(Segment::from(derived.name.as_ref()))
                .join(Segment::from("SKILL.md")),
        );
        let origin = Origin {
            chain: Chain::starting_at(derived.source.clone().into()),
            document: &target,
            landings: &landings,
        };
        let rendered = self
            .renderer
            .render(emitted(skill.body.text()).text(), &origin)?;
        self.failures.extend(rendered.failures);
        let composed = compose(&derived.name, &skill.declared, &rendered.text);
        self.outputs.0.push(Output {
            verb: Verb::Compiled,
            artifact: Artifact::from(with_notice(composed.text(), &derived.source)),
            claim: Claim {
                source: derived.source.clone().into(),
                target,
            },
        });
        for path in &skill.template.bundle {
            self.bundle(path, folder.destination_of(path), &landings)?;
        }
        Ok(())
    }

    fn bundle(
        &mut self,
        path: &RelativePath,
        target: DestinationPath,
        landings: &Landings,
    ) -> Result<(), RunError> {
        let artifact = if path.is_markdown() {
            let note = NotePath::from(path.clone());
            let written = self.renderer.vault.read(&note)?;
            let authored = partition(written.text());
            let kept = format!("{}{}", authored.preamble, emitted(authored.body));
            let origin = Origin {
                chain: Chain::starting_at(note),
                document: &target,
                landings,
            };
            let rendered = self.renderer.render(kept.as_str().into(), &origin)?;
            self.failures.extend(rendered.failures);
            Artifact::from(with_notice(rendered.text.text(), path))
        } else {
            Artifact::verbatim(self.renderer.vault.read_attachment(&path.clone().into())?)
        };
        self.outputs.0.push(Output {
            verb: Verb::Bundled,
            artifact,
            claim: Claim {
                source: path.clone().into(),
                target,
            },
        });
        Ok(())
    }
}

fn error_report() -> Claim {
    let path = RelativePath::default().join(Segment::from("documator-errors.md"));
    Claim {
        source: path.clone().into(),
        target: path.into(),
    }
}

struct Validated {
    skills: Skills,
    structural: StructuralFailures,
}

struct Skills(Vec<Skill>);

fn validated(job: &Job, files: &RelativePaths, vault: &Vault<'_>) -> Result<Validated, RunError> {
    let mut structural = StructuralFailures::default();
    structural.extend(
        files
            .into_iter()
            .filter_map(misplacement)
            .map(StructuralFailure::Misplaced),
    );
    let found = templates(job, &RelativePath::default())?;
    let named = without_invalid_names(found, &mut structural);
    let unique = without_collisions(named, &mut structural);
    let mut skills = Vec::new();
    for template in unique {
        match read_skill(vault, template) {
            Ok(skill) => skills.push(skill),
            Err(failure) => structural.push(failure),
        }
    }
    for failure in &structural {
        job.journal.error(failure);
    }
    Ok(Validated {
        skills: Skills(skills),
        structural,
    })
}

fn compiled(
    job: &Job,
    vault: &Vault<'_>,
    skills: &Skills,
    failures: &mut Failures,
) -> Result<Outputs, RunError> {
    let mut compiler = Compiler {
        renderer: Renderer {
            vault,
            shell: &job.shell(),
            journal: job.journal,
        },
        failures: Failures::default(),
        outputs: Outputs(Vec::new()),
    };
    for skill in &skills.0 {
        compiler.compile(skill)?;
    }
    failures.extend(compiler.failures);
    Ok(compiler.outputs)
}

fn land(
    job: &Job,
    outputs: &Outputs,
    ledger: &mut Ledger<'_>,
    failures: &mut Failures,
) -> Result<Tally, RunError> {
    let mut landed = Vec::new();
    for output in &outputs.0 {
        let claim = &output.claim;
        if ledger.admit(&claim.target, failures) == Admission::Refused {
            continue;
        }
        ledger.land(claim, &output.artifact, failures)?;
        landed.push(claim);
        let verb = match job.policy.mode {
            Mode::Write => output.verb,
            Mode::Check => Verb::Checked,
        };
        job.journal.info(&format_args!(
            "{verb} {} into {}",
            claim.source, claim.target
        ));
    }
    Ok(Tally::of(Noun::File, landed))
}

pub(crate) fn skills(job: &Job) -> Result<Outcome, RunError> {
    let files = job.input_dir.files()?;
    let vault = Vault::index(&job.input_dir, &files).without_invisible_notes();
    let Validated { skills, structural } = validated(job, &files, &vault)?;
    let mut failures = Failures::default();
    let outputs = compiled(job, &vault, &skills, &mut failures)?;
    let report = (!structural.is_empty()).then(error_report);
    let claims = || {
        let artifacts = outputs.0.iter().map(|output| &output.claim);
        artifacts.chain(&report).cloned()
    };
    let produced = claims().map(|claim| claim.target).collect();
    let mut summary = Summary::default();
    let mut ledger = Ledger::open(&job.output_dir, job.journal, job.policy);
    failures.extend(ledger.settle_orphans(&produced)?);
    if let Some(takeover) = ledger.take_over(&produced) {
        summary.warn(&takeover);
    }
    failures.extend(ledger.claim(claims())?);
    let landed = land(job, &outputs, &mut ledger, &mut failures)?;
    if let Some(claim) = &report
        && ledger.admit(&claim.target, &mut failures) == Admission::Admitted
    {
        ledger.land(claim, &Artifact::from(structural.report()), &mut failures)?;
    }
    ledger.close()?;
    for failure in &structural {
        summary.fail(failure);
    }
    for failure in &failures {
        summary.fail(failure);
    }
    summary.close(landed, job.journal);
    let structural_outcome = if structural.is_empty() {
        Outcome::Clean
    } else {
        Outcome::ContentFailure
    };
    Ok(failures.worst().max(structural_outcome))
}
