use std::fs::read;

use derive_more::{AsRef, Display, From};

use crate::directory::{InputDir, Site};
use crate::error::RunError;
use crate::path::{AttachmentPath, NotePath, PathClass, RelativePaths};
use crate::text::{Markdown, Text, with_unix_newlines};

#[derive(AsRef, Clone, Debug, Display, PartialEq, Eq)]
#[as_ref(str)]
pub(crate) struct Reference(String);

impl From<Text<'_>> for Reference {
    fn from(text: Text<'_>) -> Self {
        Self(text.to_string())
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct CanonicalName(String);

impl CanonicalName {
    pub(crate) fn of_file(name: Text<'_>) -> Self {
        Self(
            name.as_ref()
                .trim()
                .replace('\\', "/")
                .to_lowercase()
                .split('/')
                .filter(|segment| !segment.is_empty())
                .flat_map(|segment| ["/", segment])
                .collect(),
        )
    }

    pub(crate) fn of_note(name: Text<'_>) -> Self {
        Self::of_file(without_note_suffix(name))
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn ends_with(&self, wanted: &Self) -> bool {
        self.0.ends_with(&wanted.0)
    }
}

pub(crate) fn without_note_suffix(name: Text<'_>) -> Text<'_> {
    let raw: &str = name.into();
    raw.len()
        .checked_sub(3)
        .and_then(|end| raw.split_at_checked(end))
        .filter(|(_, suffix)| suffix.eq_ignore_ascii_case(".md"))
        .map_or(name, |(stem, _)| Text::from(stem))
}

#[derive(Debug, Default)]
pub(crate) struct Notes(Vec<NotePath>);

#[derive(Debug, Default)]
pub(crate) struct Attachments(Vec<AttachmentPath>);

impl Attachments {
    pub(crate) fn iter(&self) -> impl Iterator<Item = &AttachmentPath> {
        self.0.iter()
    }
}

#[derive(AsRef, Debug, From)]
pub(crate) struct FileContent(Vec<u8>);

#[derive(Debug)]
pub(crate) struct Vault<'run> {
    input_dir: &'run InputDir,
    notes: Notes,
    attachments: Attachments,
}

impl<'run> Vault<'run> {
    pub(crate) fn index(input_dir: &'run InputDir, files: &RelativePaths) -> Self {
        let mut notes = Notes::default();
        let mut attachments = Attachments::default();
        for file in files {
            if file.is_markdown() {
                notes.0.push(NotePath::from(file.clone()));
            } else {
                attachments.0.push(AttachmentPath::from(file.clone()));
            }
        }
        Self {
            input_dir,
            notes,
            attachments,
        }
    }

    pub(crate) fn without_invisible_notes(mut self) -> Self {
        self.notes
            .0
            .retain(|note| note.as_ref().class() != PathClass::Invisible);
        self
    }

    pub(crate) const fn attachments(&self) -> &Attachments {
        &self.attachments
    }

    pub(crate) fn notes_matching(&self, is_match: impl Fn(&NotePath) -> bool) -> Notes {
        Notes(
            self.notes
                .0
                .iter()
                .filter(|note| is_match(note))
                .cloned()
                .collect(),
        )
    }

    pub(crate) fn attachments_named(&self, wanted: &CanonicalName) -> Attachments {
        Attachments(
            self.attachments
                .0
                .iter()
                .filter(|path| {
                    CanonicalName::of_file(Text::from(path.as_ref().as_ref())).ends_with(wanted)
                })
                .cloned()
                .collect(),
        )
    }

    pub(crate) fn folder_of(&self, note: &NotePath) -> Site {
        self.input_dir.at(&note.as_ref().parent())
    }

    pub(crate) fn read(&self, note: &NotePath) -> Result<Markdown, RunError> {
        let site = self.input_dir.at(note.as_ref());
        let bytes = read(&site).map_err(|error| RunError::unreadable(&site, error))?;
        String::from_utf8(bytes)
            .map(|text| with_unix_newlines(Markdown::from(text)))
            .map_err(|_error| RunError::NotUnicode(site))
    }

    pub(crate) fn read_attachment(
        &self,
        attachment: &AttachmentPath,
    ) -> Result<FileContent, RunError> {
        let site = self.input_dir.at(attachment.as_ref());
        read(&site)
            .map(FileContent)
            .map_err(|error| RunError::unreadable(&site, error))
    }
}

pub(crate) enum Match<Found> {
    None,
    One(Found),
    Many(Candidates),
}

impl From<Notes> for Match<NotePath> {
    fn from(notes: Notes) -> Self {
        let named = notes.0.iter().map(ToString::to_string).collect::<Vec<_>>();
        let mut candidates = notes.0.into_iter();
        match (candidates.next(), candidates.next()) {
            (None, _) => Self::None,
            (Some(only), None) => Self::One(only),
            (Some(_), Some(_)) => Self::Many(Candidates(named.join(", "))),
        }
    }
}

impl From<Attachments> for Match<AttachmentPath> {
    fn from(attachments: Attachments) -> Self {
        let named = attachments
            .0
            .iter()
            .map(ToString::to_string)
            .collect::<Vec<_>>();
        let mut candidates = attachments.0.into_iter();
        match (candidates.next(), candidates.next()) {
            (None, _) => Self::None,
            (Some(only), None) => Self::One(only),
            (Some(_), Some(_)) => Self::Many(Candidates(named.join(", "))),
        }
    }
}

#[derive(Debug, Display, PartialEq, Eq)]
pub(crate) struct Candidates(String);
