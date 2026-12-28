use core::fmt::{Display, Formatter, Result as FormatResult};

use thiserror::Error;

use crate::heading::HeadingText;
use crate::path::NotePath;
use crate::sections::SectionError;
use crate::target::{HeadingPath, Target};
use crate::text::Text;
use crate::vault::{Candidates, CanonicalName, Match, Reference, Vault};

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Chain {
    entered: Entered,
    current: Target,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct Entered(Vec<Target>);

impl Chain {
    pub(crate) fn starting_at(note: NotePath) -> Self {
        Self {
            entered: Entered::default(),
            current: Target::whole(note),
        }
    }

    pub(crate) const fn note(&self) -> &NotePath {
        self.current.note()
    }

    pub(crate) fn entering(&self, target: Target) -> Self {
        let mut entered = self.entered.clone();
        entered.0.push(self.current.clone());
        Self {
            entered,
            current: target,
        }
    }

    fn contains(&self, target: &Target) -> bool {
        self.current == *target || self.entered.0.contains(target)
    }
}

impl Display for Chain {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        self.entered
            .0
            .iter()
            .try_for_each(|target| write!(formatter, "{target} -> "))?;
        write!(formatter, "{}", self.current)
    }
}

#[derive(Debug, Error, PartialEq, Eq)]
pub(crate) enum EmbedError {
    #[error("no note matches transclusion \"{0}\"")]
    NoMatch(Reference),
    #[error("transclusion \"{0}\" matches {1}")]
    Ambiguous(Reference, Candidates),
    #[error("transclusion \"{0}\" names an empty section")]
    EmptySection(Reference),
    #[error("transclusion \"{0}\" names a block reference, which is unsupported")]
    BlockReference(Reference),
    #[error("transclusion cycle: {0}")]
    Cycle(Chain),
    #[error(transparent)]
    Section(#[from] SectionError),
}

#[derive(Debug)]
pub(crate) enum Embed {
    Note(Target),
    Attachment,
}

pub(crate) fn resolve_embed(
    vault: &Vault<'_>,
    reference: &Reference,
    chain: &Chain,
) -> Result<Embed, EmbedError> {
    let addressed = reference.as_ref().split('|').next().unwrap_or_default();
    let mut parts = addressed.split('#').map(Text::from);
    let named = parts.next().unwrap_or_default();
    let path = parts.map(HeadingText::from).collect::<HeadingPath>();
    let wanted = CanonicalName::of_note(named);
    if wanted.is_empty() {
        return Err(EmbedError::NoMatch(reference.clone()));
    }
    let matching = vault.notes_matching(|note| {
        CanonicalName::of_note(Text::from(note.as_ref().as_ref())).ends_with(&wanted)
    });
    let note = match Match::from(matching) {
        Match::One(note) => note,
        Match::Many(candidates) => {
            return Err(EmbedError::Ambiguous(reference.clone(), candidates));
        }
        Match::None => {
            let attached = vault.attachments_named(&CanonicalName::of_file(named));
            return if attached.iter().next().is_some() {
                Ok(Embed::Attachment)
            } else {
                Err(EmbedError::NoMatch(reference.clone()))
            };
        }
    };
    if path.is_block_reference() {
        return Err(EmbedError::BlockReference(reference.clone()));
    }
    if path.has_empty_section() {
        return Err(EmbedError::EmptySection(reference.clone()));
    }
    let target = Target::new(note, path);
    if chain.contains(&target) {
        return Err(EmbedError::Cycle(chain.entering(target)));
    }
    Ok(Embed::Note(target))
}
