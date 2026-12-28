use derive_more::Display;
use thiserror::Error;

use crate::path::{AttachmentPath, NotePath, RelativePath, Segment, SkillName};
use crate::text::Text;
use crate::vault::{Candidates, CanonicalName, Match, Reference, Vault, without_note_suffix};

#[derive(Clone, Copy, Debug)]
pub(crate) struct Wording<'source> {
    fragment: Text<'source>,
    alias: Text<'source>,
}

#[derive(Debug, Display)]
pub(crate) struct Prose(String);

impl Wording<'_> {
    pub(crate) fn of_note(self, note: &NotePath) -> Prose {
        self.of_path(note.as_ref())
    }

    pub(crate) fn of_attachment(self, attachment: &AttachmentPath, reached: &Href) -> Prose {
        let label = self.label(attachment.as_ref());
        Prose(format!("[{label}]({reached}{})", self.anchor()))
    }

    fn of_path(self, path: &RelativePath) -> Prose {
        path.skill_name().map_or_else(
            || Prose(format!("{}{}", self.label(path), self.anchor())),
            |skill| Prose(format!("`/{skill}{}`", self.anchor())),
        )
    }

    fn label(self, path: &RelativePath) -> Prose {
        Prose(if self.alias.is_empty() {
            path.display_name().to_string()
        } else {
            self.alias.to_string()
        })
    }

    fn anchor(self) -> Prose {
        Prose(if self.fragment.is_empty() {
            String::new()
        } else {
            format!("#{}", self.fragment)
        })
    }
}

#[derive(Debug, Display)]
pub(crate) struct Href(String);

impl Href {
    pub(crate) fn between(folder: &RelativePath, target: &RelativePath) -> Self {
        let shared = folder
            .segments()
            .zip(target.segments())
            .take_while(|(left, right)| left == right)
            .count();
        let climbed = folder.segments().skip(shared).map(|_| Segment::from(".."));
        Self(
            climbed
                .chain(target.segments().skip(shared))
                .map(|segment| segment.to_string())
                .collect::<Vec<_>>()
                .join("/"),
        )
    }
}

#[derive(Debug, Error, PartialEq, Eq)]
pub(crate) enum LinkError {
    #[error("no note matches link \"{0}\"")]
    NoNote(Reference),
    #[error("no attachment matches link \"{0}\"")]
    NoAttachment(Reference),
    #[error("link \"{0}\" matches {1}")]
    Ambiguous(Reference, Candidates),
    #[error("link to {0}, which this run does not emit")]
    Unreachable(AttachmentPath),
}

#[derive(Debug)]
pub(crate) enum Link<'source> {
    Prose(Prose),
    Attachment(AttachmentPath, Wording<'source>),
}

pub(crate) fn resolve_link<'source>(
    vault: &Vault<'_>,
    reference: &'source Reference,
) -> Result<Link<'source>, LinkError> {
    let raw = reference.as_ref();
    let (named, alias) = raw.split_once('|').unwrap_or((raw, ""));
    let (addressed, fragment) = named.split_once('#').unwrap_or((named, ""));
    let wording = Wording {
        fragment: Text::from(fragment.trim()),
        alias: Text::from(alias.trim()),
    };
    let wanted = CanonicalName::of_note(Text::from(addressed));
    if wanted.is_empty() {
        return Err(LinkError::NoNote(reference.clone()));
    }
    match Match::from(vault.notes_matching(|note| answers_to(note, &wanted))) {
        Match::One(note) => Ok(Link::Prose(wording.of_note(&note))),
        Match::Many(candidates) => Err(LinkError::Ambiguous(reference.clone(), candidates)),
        Match::None => resolve_attachment(vault, reference, Text::from(addressed), wording),
    }
}

fn answers_to(note: &NotePath, wanted: &CanonicalName) -> bool {
    let path = note.as_ref();
    let is_skill = |name: &SkillName| {
        CanonicalName::of_file(Text::from(format!("@{name}").as_str())) == *wanted
    };
    CanonicalName::of_note(Text::from(path.as_ref())).ends_with(wanted)
        || path.skill_name().as_ref().is_some_and(is_skill)
}

fn resolve_attachment<'source>(
    vault: &Vault<'_>,
    reference: &Reference,
    addressed: Text<'source>,
    wording: Wording<'source>,
) -> Result<Link<'source>, LinkError> {
    let wanted = CanonicalName::of_file(addressed);
    match Match::from(vault.attachments_named(&wanted)) {
        Match::One(attachment) => Ok(Link::Attachment(attachment, wording)),
        Match::Many(candidates) => Err(LinkError::Ambiguous(reference.clone(), candidates)),
        Match::None if has_file_suffix(addressed) => {
            Err(LinkError::NoAttachment(reference.clone()))
        }
        Match::None => {
            let unwritten = unwritten_note(addressed);
            if unwritten.name().is_marked() {
                return Err(LinkError::NoNote(reference.clone()));
            }
            Ok(Link::Prose(wording.of_path(&unwritten)))
        }
    }
}

fn has_file_suffix(addressed: Text<'_>) -> bool {
    let named = without_note_suffix(Text::from(addressed.as_ref().trim()));
    named.as_ref().rsplit_once('.').is_some_and(|(_, suffix)| {
        suffix.starts_with(|first: char| first.is_ascii_alphabetic())
            && suffix.chars().all(|letter| letter.is_ascii_alphanumeric())
    })
}

fn unwritten_note(addressed: Text<'_>) -> RelativePath {
    let unified = addressed.as_ref().trim().replace('\\', "/");
    let name = unified
        .rsplit('/')
        .find(|segment| !segment.is_empty())
        .unwrap_or_default();
    let bare = without_note_suffix(Text::from(name));
    RelativePath::default().join(Segment::from(format!("{bare}.md").as_str()))
}
