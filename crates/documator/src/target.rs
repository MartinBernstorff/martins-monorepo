use core::fmt::{Display, Formatter, Result as FormatResult};

use derive_more::IntoIterator;

use crate::heading::HeadingText;
use crate::path::NotePath;

#[derive(Clone, Debug, Default, PartialEq, Eq, IntoIterator)]
#[into_iterator(ref)]
pub(crate) struct HeadingPath(Vec<HeadingText>);

impl HeadingPath {
    pub(crate) fn is_block_reference(&self) -> bool {
        self.0.len() == 1 && self.0.iter().all(HeadingText::is_block_reference)
    }

    pub(crate) fn has_empty_section(&self) -> bool {
        self.0.iter().any(HeadingText::is_empty)
    }
}

impl FromIterator<HeadingText> for HeadingPath {
    fn from_iter<Headings>(iter: Headings) -> Self
    where
        Headings: IntoIterator<Item = HeadingText>,
    {
        Self(iter.into_iter().collect())
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Target {
    note: NotePath,
    path: HeadingPath,
}

impl Target {
    pub(crate) const fn new(note: NotePath, path: HeadingPath) -> Self {
        Self { note, path }
    }

    pub(crate) fn whole(note: NotePath) -> Self {
        Self::new(note, HeadingPath::default())
    }

    pub(crate) fn whole_note(&self) -> Self {
        Self::whole(self.note.clone())
    }

    pub(crate) const fn note(&self) -> &NotePath {
        &self.note
    }

    pub(crate) const fn path(&self) -> &HeadingPath {
        &self.path
    }

    pub(crate) const fn is_whole(&self) -> bool {
        self.path.0.is_empty()
    }

    pub(crate) fn into_section(mut self, section: HeadingText) -> Self {
        self.path.0.push(section);
        self
    }
}

impl Display for Target {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        write!(formatter, "{}", self.note)?;
        self.path
            .0
            .iter()
            .try_for_each(|section| write!(formatter, "#{section}"))
    }
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) struct HeadingList(Vec<HeadingText>);

impl FromIterator<HeadingText> for HeadingList {
    fn from_iter<Headings>(iter: Headings) -> Self
    where
        Headings: IntoIterator<Item = HeadingText>,
    {
        Self(iter.into_iter().collect())
    }
}

impl Display for HeadingList {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        let Some((first, rest)) = self.0.split_first() else {
            return formatter.write_str("nothing nested there");
        };
        write!(formatter, "{first}")?;
        rest.iter()
            .try_for_each(|heading| write!(formatter, ", {heading}"))
    }
}
