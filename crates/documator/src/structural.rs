use derive_more::Display;

use crate::error::RunError;
use crate::execution::neutralized;
use crate::path::{PathClass, RelativePath, RelativePaths, Segment, SkillName};
use crate::text::{Markdown, Text};

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq)]
pub(crate) enum MisplacedMark {
    #[display("only a note can be marked as a skill")]
    OnAttachment,
    #[display("already inside a skill, and skills do not nest")]
    InsideSkill,
}

#[derive(Clone, Debug, Display)]
#[display("{path}: {mark}")]
pub(crate) struct Misplacement {
    pub path: RelativePath,
    pub mark: MisplacedMark,
}

pub(crate) fn misplacement(path: &RelativePath) -> Option<Misplacement> {
    if path.class() != PathClass::Open {
        return None;
    }
    let marks = path
        .segments()
        .filter(|segment| Segment::is_marked(*segment))
        .count();
    let mark = if marks > 1 {
        MisplacedMark::InsideSkill
    } else if path.name().is_marked() && !path.is_markdown() {
        MisplacedMark::OnAttachment
    } else {
        return None;
    };
    Some(Misplacement {
        path: path.clone(),
        mark,
    })
}

#[derive(Clone, Debug, Display)]
#[display("{source} ({name})")]
pub(crate) struct Derived {
    pub name: SkillName,
    pub source: RelativePath,
}

impl Derived {
    pub(crate) fn from_path(source: RelativePath) -> Option<Self> {
        source.skill_name().map(|name| Self { name, source })
    }
}

#[derive(Debug, Display)]
#[display("the name \"{name}\" is claimed by {first} and {}", rest.joined())]
pub(crate) struct Collision {
    pub name: SkillName,
    pub first: RelativePath,
    pub rest: Claimants,
}

#[derive(Debug, derive_more::From)]
pub(crate) struct Claimants(RelativePaths);

#[derive(Debug, Display)]
pub(crate) struct Joined(String);

impl Claimants {
    pub(crate) fn joined(&self) -> Joined {
        Joined(
            (&self.0)
                .into_iter()
                .map(ToString::to_string)
                .collect::<Vec<_>>()
                .join(" and "),
        )
    }
}

#[derive(Debug, Display)]
pub(crate) struct Reason(String);

impl From<RunError> for Reason {
    fn from(error: RunError) -> Self {
        Self(error.to_string())
    }
}

#[derive(Debug, Display)]
pub(crate) enum StructuralFailure {
    #[display("{}: \"{}\" is not a valid skill name", _0.source, _0.name)]
    InvalidName(Derived),
    #[display("{_0}")]
    Collision(Collision),
    #[display("{_0}: the template is empty")]
    EmptyTemplate(Derived),
    #[display("{_0}: the template declares name, which the compiler sets")]
    DeclaredName(Derived),
    #[display("{_0}: the template declares an empty description")]
    EmptyDescription(Derived),
    #[display("{_0}: the template cannot be read: {_1}")]
    Unreadable(Derived, Reason),
    #[display("{_0}")]
    Misplaced(Misplacement),
}

impl StructuralFailure {
    const fn site(&self) -> &RelativePath {
        match self {
            Self::InvalidName(derived)
            | Self::EmptyTemplate(derived)
            | Self::DeclaredName(derived)
            | Self::EmptyDescription(derived)
            | Self::Unreadable(derived, _) => &derived.source,
            Self::Collision(collision) => &collision.first,
            Self::Misplaced(misplacement) => &misplacement.path,
        }
    }
}

#[derive(Debug, Default, derive_more::IntoIterator)]
#[into_iterator(ref)]
pub(crate) struct StructuralFailures(Vec<StructuralFailure>);

impl StructuralFailures {
    pub(crate) fn push(&mut self, failure: StructuralFailure) {
        self.0.push(failure);
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn report(&self) -> Markdown {
        let mut sorted = self.0.iter().collect::<Vec<_>>();
        sorted.sort_by_key(|failure| failure.site());
        let mut report = Markdown::from("# documator errors\n\n");
        for failure in sorted {
            let reason = neutralized(Text::from(failure.to_string().as_str()));
            report.append(&Markdown::from(format!("- {reason}\n")));
        }
        report
    }
}

impl Extend<StructuralFailure> for StructuralFailures {
    fn extend<Found>(&mut self, iter: Found)
    where
        Found: IntoIterator<Item = StructuralFailure>,
    {
        self.0.extend(iter);
    }
}
