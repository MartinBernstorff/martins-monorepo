use core::fmt::Display;
use std::collections::BTreeMap;

use crate::directory::Site;
use crate::embed::{Chain, Embed, EmbedError, resolve_embed};
use crate::error::RunError;
use crate::execution::{Executed, Marker, Shell};
use crate::failure::{Failure, Failures, Note, Outcome};
use crate::frontmatter::partition;
use crate::journal::Journal;
use crate::ledger::Artifact;
use crate::link::{Href, Link, LinkError, resolve_link};
use crate::parsing::{Block, parse};
use crate::path::{AttachmentPath, DestinationPath, NotePath, RelativePath};
use crate::sections::{emitted, section};
use crate::target::Target;
use crate::text::{Markdown, Text};
use crate::variables::{Command, Scope};
use crate::vault::{Reference, Vault};

#[derive(Debug, Default)]
pub(crate) struct Landings(BTreeMap<AttachmentPath, DestinationPath>);

impl FromIterator<Landing> for Landings {
    fn from_iter<Landed>(iter: Landed) -> Self
    where
        Landed: IntoIterator<Item = Landing>,
    {
        Self(
            iter.into_iter()
                .map(|landing| (landing.attachment, landing.destination))
                .collect(),
        )
    }
}

pub(crate) struct Landing {
    pub attachment: AttachmentPath,
    pub destination: DestinationPath,
}

#[derive(Clone)]
pub(crate) struct Origin<'run> {
    pub chain: Chain,
    pub document: &'run DestinationPath,
    pub landings: &'run Landings,
}

impl Origin<'_> {
    fn reach(&self, attachment: &AttachmentPath) -> Option<Href> {
        self.landings
            .0
            .get(attachment)
            .map(|landed| Href::between(&self.document.as_ref().parent(), landed.as_ref()))
    }
}

#[derive(Debug, Default)]
pub(crate) struct Rendered {
    pub text: Markdown,
    pub failures: Failures,
}

impl From<Markdown> for Rendered {
    fn from(text: Markdown) -> Self {
        Self {
            text,
            failures: Failures::default(),
        }
    }
}

pub(crate) struct Renderer<'run> {
    pub vault: &'run Vault<'run>,
    pub shell: &'run Shell<'run>,
    pub journal: Journal,
}

impl Renderer<'_> {
    pub(crate) fn artifact(
        &self,
        source: &RelativePath,
        document: &DestinationPath,
        landings: &Landings,
        failures: &mut Failures,
    ) -> Result<Artifact, RunError> {
        if !source.is_markdown() {
            return Artifact::copy_of(&self.vault.site_of(source));
        }
        let note = NotePath::from(source.clone());
        let written = self.vault.read(&note)?;
        let authored = partition(written.text());
        let kept = format!("{}{}", authored.preamble, emitted(authored.body));
        let origin = Origin {
            chain: Chain::starting_at(note),
            document,
            landings,
        };
        let rendered = self.render(kept.as_str().into(), &origin)?;
        failures.extend(rendered.failures);
        Ok(Artifact::from(with_notice(rendered.text.text(), source)))
    }

    pub(crate) fn render(
        &self,
        source: Text<'_>,
        origin: &Origin<'_>,
    ) -> Result<Rendered, RunError> {
        self.shell.interrupt.check()?;
        let mut rendered = Rendered::default();
        let mut scope = Scope::default();
        for block in parse(source) {
            let step = self.render_block(block, origin, &mut scope)?;
            rendered.text.append(&step.text);
            rendered.failures.extend(step.failures);
        }
        Ok(rendered)
    }

    fn render_block(
        &self,
        block: Block,
        origin: &Origin<'_>,
        scope: &mut Scope,
    ) -> Result<Rendered, RunError> {
        Ok(match block {
            Block::Passthrough(text) => Rendered::from(text),
            Block::Declaration {
                source,
                declaration,
            } => match scope.declare(&declaration) {
                Ok(()) => Rendered::default(),
                Err(error) => self.rejected_block(&source, &error, origin),
            },
            Block::Executable { source, command } => match scope.expand(&command) {
                Ok(expanded) => self.execute(&expanded, origin, |folder| {
                    self.shell.block(&expanded, folder)
                })?,
                Err(error) => self.rejected_block(&source, &error, origin),
            },
            Block::Span { source, command } => match scope.expand(&command) {
                Ok(expanded) => self.execute(&expanded, origin, |folder| {
                    self.shell.span(&expanded, folder)
                })?,
                Err(error) => self.rejected_inline(&source, &error, origin),
            },
            Block::Transclusion(reference) => self.transclude(&reference, origin)?,
            Block::Link { source, reference } => self.link(&source, &reference, origin),
            Block::Invalid { source, reason } => self.rejected_block(&source, &reason, origin),
        })
    }

    fn execute(
        &self,
        command: &Command,
        origin: &Origin<'_>,
        run: impl Fn(&Site) -> Result<Executed, RunError>,
    ) -> Result<Rendered, RunError> {
        let note = origin.chain.note();
        self.journal
            .info(&format_args!("executing {command} in {note}"));
        let executed = run(&self.vault.folder_of(note))?;
        let mut rendered = Rendered::from(executed.markdown);
        if let Some(failure) = executed.failure {
            rendered.failures.push(self.fail(
                &format_args!("{command}: {failure}"),
                origin,
                Outcome::ContentFailure,
            ));
        }
        Ok(rendered)
    }

    fn rejected_block(
        &self,
        source: &Markdown,
        reason: &impl Display,
        origin: &Origin<'_>,
    ) -> Rendered {
        Rendered {
            text: Markdown::from(format!("{source}\n{}\n", Marker(reason))),
            failures: Failures::from(self.fail(reason, origin, Outcome::ContentFailure)),
        }
    }

    fn rejected_inline(
        &self,
        source: &Markdown,
        reason: &impl Display,
        origin: &Origin<'_>,
    ) -> Rendered {
        Rendered {
            text: Markdown::from(format!("{source} {}", Marker(reason))),
            failures: Failures::from(self.fail(reason, origin, Outcome::ContentFailure)),
        }
    }

    fn fail(&self, reason: &impl Display, origin: &Origin<'_>, outcome: Outcome) -> Failure {
        let failure = Failure {
            site: origin.chain.note().as_ref().clone(),
            note: Note::of(reason),
            outcome,
        };
        self.journal.error(&failure);
        failure
    }

    fn link(&self, source: &Markdown, reference: &Reference, origin: &Origin<'_>) -> Rendered {
        let emitted = resolve_link(self.vault, reference).and_then(|link| match link {
            Link::Prose(prose) => Ok(prose),
            Link::Attachment(attachment, wording) => origin.reach(&attachment).map_or_else(
                || Err(LinkError::Unreachable(attachment.clone())),
                |reached| Ok(wording.of_attachment(&attachment, &reached)),
            ),
        });
        match emitted {
            Ok(prose) => Rendered::from(Markdown::from(prose.to_string())),
            Err(error) => self.rejected_inline(source, &error, origin),
        }
    }

    fn transclude(&self, reference: &Reference, origin: &Origin<'_>) -> Result<Rendered, RunError> {
        match resolve_embed(self.vault, reference, &origin.chain) {
            Ok(Embed::Attachment) => {
                Ok(Rendered::from(Markdown::from(format!("![[{reference}]]"))))
            }
            Ok(Embed::Note(target)) => self.transclude_note(target, origin),
            Err(error) => Ok(self.unresolved(&error, origin)),
        }
    }

    fn transclude_note(&self, target: Target, origin: &Origin<'_>) -> Result<Rendered, RunError> {
        self.journal.info(&format_args!(
            "transcluding {target} into {}",
            origin.chain.note()
        ));
        let source = self.vault.read(target.note())?;
        let lent = if target.is_whole() {
            emitted(partition(source.text()).body)
        } else {
            match section(source.text(), &target) {
                Ok(lent) => lent,
                Err(error) => return Ok(self.unresolved(&EmbedError::from(error), origin)),
            }
        };
        let entered = Origin {
            chain: origin.chain.entering(target),
            ..origin.clone()
        };
        self.render(lent.text(), &entered)
    }

    fn unresolved(&self, error: &EmbedError, origin: &Origin<'_>) -> Rendered {
        Rendered {
            text: Markdown::from(Marker(error).to_string()),
            failures: Failures::from(self.fail(error, origin, Outcome::ImpossibleRun)),
        }
    }
}

pub(crate) fn with_notice(source: Text<'_>, template: &impl Display) -> Markdown {
    let split = partition(source);
    Markdown::from(format!(
        "{}<!-- Generated by documator from {template} — edit the template, not this file. -->\n{}",
        split.preamble, split.body
    ))
}
