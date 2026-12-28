use core::str::FromStr;
use std::path::{Component, Path};

use derive_more::{AsRef, Display, From, Into, IntoIterator};
use thiserror::Error;

#[derive(Clone, Copy, Debug, Display, From, PartialEq, Eq, AsRef)]
#[as_ref(str)]
pub(crate) struct Segment<'path>(&'path str);

impl Segment<'_> {
    pub(crate) fn is_marked(self) -> bool {
        self.0.starts_with('@')
    }

    fn is_inert(self) -> bool {
        self.0.starts_with('_')
    }

    fn is_invisible(self) -> bool {
        self.0.starts_with('.')
    }

    fn unmarked(self) -> Self {
        Self(self.0.strip_prefix('@').unwrap_or(self.0))
    }

    fn unprefixed(self) -> Self {
        Self(self.0.strip_prefix('_').unwrap_or(self.0)).unmarked()
    }
}

#[derive(Debug, Error)]
pub(crate) enum InvalidPath {
    #[error("path is not UTF-8")]
    NotUnicode,
    #[error("path leaves the directory it is relative to")]
    Escaping,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PathClass {
    Open,
    Inert,
    Invisible,
}

#[derive(AsRef, Clone, Debug, Default, Display, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct RelativePath(#[as_ref(str, Path)] String);

impl RelativePath {
    pub(crate) fn segments(&self) -> impl Iterator<Item = Segment<'_>> {
        self.0
            .split('/')
            .filter(|segment| !segment.is_empty())
            .map(Segment)
    }

    pub(crate) fn name(&self) -> Segment<'_> {
        Segment(self.0.rsplit('/').next().unwrap_or_default())
    }

    pub(crate) fn stem(&self) -> Segment<'_> {
        Segment(
            Path::new(self.name().0)
                .file_stem()
                .and_then(|stem| stem.to_str())
                .unwrap_or_default(),
        )
    }

    pub(crate) fn parent(&self) -> Self {
        self.0
            .rsplit_once('/')
            .map_or_default(|(parent, _)| Self(parent.to_owned()))
    }

    pub(crate) fn join(&self, segment: Segment<'_>) -> Self {
        if self.0.is_empty() {
            Self(segment.0.to_owned())
        } else {
            Self(format!("{self}/{segment}"))
        }
    }

    pub(crate) fn join_path(&self, path: &Self) -> Self {
        path.segments()
            .fold(self.clone(), |joined, segment| joined.join(segment))
    }

    pub(crate) fn below(&self, folder: &Self) -> Self {
        self.0
            .strip_prefix(folder.0.as_str())
            .map_or_default(|rest| Self(rest.trim_start_matches('/').to_owned()))
    }

    pub(crate) fn is_markdown(&self) -> bool {
        Path::new(self.name().0)
            .extension()
            .is_some_and(|extension| extension.eq_ignore_ascii_case("md"))
    }

    pub(crate) const fn is_root(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn class(&self) -> PathClass {
        if self.segments().any(Segment::is_invisible) {
            PathClass::Invisible
        } else if self.segments().any(Segment::is_inert) {
            PathClass::Inert
        } else {
            PathClass::Open
        }
    }

    pub(crate) fn unmarked(&self) -> Self {
        self.segments()
            .map(Segment::unmarked)
            .fold(Self::default(), |joined, segment| joined.join(segment))
    }

    pub(crate) fn display_name(&self) -> Segment<'_> {
        self.stem().unprefixed()
    }

    pub(crate) fn skill_name(&self) -> Option<SkillName> {
        let marked = if self.name().0 == "SKILL.md" {
            Segment(self.0.rsplit('/').nth(1).unwrap_or_default())
        } else {
            self.stem()
        };
        marked
            .0
            .strip_prefix('@')
            .map(|name| SkillName(name.to_owned()))
    }
}

impl TryFrom<&Path> for RelativePath {
    type Error = InvalidPath;

    fn try_from(path: &Path) -> Result<Self, InvalidPath> {
        path.components()
            .filter(|component| !matches!(component, Component::CurDir))
            .try_fold(Self::default(), |joined, component| {
                let Component::Normal(segment) = component else {
                    return Err(InvalidPath::Escaping);
                };
                let named = segment.to_str().ok_or(InvalidPath::NotUnicode)?;
                Ok(joined.join(Segment(named)))
            })
    }
}

impl FromStr for RelativePath {
    type Err = InvalidPath;

    fn from_str(raw: &str) -> Result<Self, InvalidPath> {
        Self::try_from(Path::new(raw))
    }
}

#[derive(AsRef, Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct SkillName(String);

impl SkillName {
    pub(crate) fn is_valid(&self) -> bool {
        self.0.chars().count() <= 64
            && self.0.split('-').all(|word| {
                !word.is_empty()
                    && word
                        .chars()
                        .all(|letter| letter.is_ascii_lowercase() || letter.is_ascii_digit())
            })
    }
}

#[derive(Clone, Debug, Default, From, IntoIterator)]
#[into_iterator(owned, ref)]
pub(crate) struct RelativePaths(Vec<RelativePath>);

impl RelativePaths {
    pub(crate) fn sorted(mut self) -> Self {
        self.0.sort();
        self
    }

    pub(crate) fn contains(&self, path: &RelativePath) -> bool {
        self.0.contains(path)
    }
}

impl FromIterator<RelativePath> for RelativePaths {
    fn from_iter<Paths>(iter: Paths) -> Self
    where
        Paths: IntoIterator<Item = RelativePath>,
    {
        Self(iter.into_iter().collect())
    }
}

impl Extend<RelativePath> for RelativePaths {
    fn extend<Paths>(&mut self, iter: Paths)
    where
        Paths: IntoIterator<Item = RelativePath>,
    {
        self.0.extend(iter);
    }
}

#[derive(AsRef, Clone, Debug, Display, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct TemplatePath(RelativePath);

#[derive(AsRef, Clone, Debug, Display, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct DestinationPath(RelativePath);

#[derive(AsRef, Clone, Debug, Display, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct NotePath(RelativePath);

#[derive(AsRef, Clone, Debug, Display, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct AttachmentPath(RelativePath);
