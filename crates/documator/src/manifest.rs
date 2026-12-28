use std::collections::{BTreeMap, BTreeSet};
use std::fs::{read_to_string, remove_file, rename, write};
use std::io::{Error as IoError, ErrorKind};

use derive_more::{Display, IntoIterator};
use serde_json::{from_str, to_string_pretty};

use crate::directory::OutputDir;
use crate::error::RunError;
use crate::journal::Journal;
use crate::path::{DestinationPath, InvalidPath, RelativePath, Segment, TemplatePath};

#[derive(Clone, Copy, Debug, Display)]
pub(crate) enum Bookkeeping {
    #[display(".documator-manifest.json")]
    Manifest,
    #[display(".documator-claims.json")]
    Claims,
}

impl Bookkeeping {
    fn path(self) -> RelativePath {
        RelativePath::default().join(Segment::from(self.to_string().as_str()))
    }

    fn scratch_path(self) -> RelativePath {
        RelativePath::default().join(Segment::from(match self {
            Self::Manifest => ".documator-manifest.tmp",
            Self::Claims => ".documator-claims.tmp",
        }))
    }

    pub(crate) fn reserves(target: &DestinationPath) -> bool {
        [Self::Manifest, Self::Claims]
            .into_iter()
            .any(|kept| kept.path() == *target.as_ref())
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq, IntoIterator)]
#[into_iterator(owned, ref)]
pub(crate) struct Destinations(BTreeSet<DestinationPath>);

impl Destinations {
    pub(crate) fn contains(&self, path: &DestinationPath) -> bool {
        self.0.contains(path)
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn insert(&mut self, path: DestinationPath) {
        self.0.extend([path]);
    }

    pub(crate) fn absorb(&mut self, others: Self) {
        self.0.extend(others.0);
    }

    pub(crate) fn without<'own>(
        &'own self,
        others: &'own Self,
    ) -> impl Iterator<Item = &'own DestinationPath> {
        self.0.difference(&others.0)
    }
}

impl FromIterator<DestinationPath> for Destinations {
    fn from_iter<Paths>(iter: Paths) -> Self
    where
        Paths: IntoIterator<Item = DestinationPath>,
    {
        Self(iter.into_iter().collect())
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Manifest(BTreeMap<TemplatePath, DestinationPath>);

struct Unreadable;

impl Manifest {
    pub(crate) fn record(&mut self, source: TemplatePath, target: DestinationPath) {
        self.0.extend([(source, target)]);
    }

    pub(crate) fn destinations(&self) -> Destinations {
        self.0.values().cloned().collect()
    }

    pub(crate) fn read(output_dir: &OutputDir, journal: Journal) -> Self {
        Self::load(output_dir, Bookkeeping::Manifest).unwrap_or_else(|Unreadable| {
            journal.warning(&format_args!(
                "{} is unreadable: nothing counts as documator's own until a run reclaims it with --adopt",
                Bookkeeping::Manifest
            ));
            Self::default()
        })
    }

    pub(crate) fn read_claims(output_dir: &OutputDir) -> Self {
        Self::load(output_dir, Bookkeeping::Claims).unwrap_or_default()
    }

    fn load(output_dir: &OutputDir, kept: Bookkeeping) -> Result<Self, Unreadable> {
        let site = output_dir.at(&kept.path());
        if !site.is_file() {
            return Ok(Self::default());
        }
        let text = read_to_string(&site).map_err(|_error| Unreadable)?;
        let entries: BTreeMap<String, String> = from_str(&text).map_err(|_error| Unreadable)?;
        entries
            .into_iter()
            .map(|(source, target)| {
                let source_path = source.parse::<RelativePath>()?;
                let target_path = target.parse::<RelativePath>()?;
                Ok((source_path.into(), target_path.into()))
            })
            .collect::<Result<_, InvalidPath>>()
            .map(Self)
            .map_err(|_error| Unreadable)
    }

    pub(crate) fn write(&self, output_dir: &OutputDir, kept: Bookkeeping) -> Result<(), RunError> {
        let site = output_dir.at(&kept.path());
        let scratch = output_dir.at(&kept.scratch_path());
        let entries: BTreeMap<String, String> = self
            .0
            .iter()
            .map(|(source, target)| (source.to_string(), target.to_string()))
            .collect();
        to_string_pretty(&entries)
            .map_err(IoError::from)
            .and_then(|json| write(&scratch, format!("{json}\n")))
            .and_then(|()| rename(&scratch, &site))
            .map_err(|error| RunError::unwritable(&site, error))
    }
}

pub(crate) fn clear_claims(output_dir: &OutputDir) -> Result<(), RunError> {
    let site = output_dir.at(&Bookkeeping::Claims.path());
    match remove_file(&site) {
        Err(error) if error.kind() != ErrorKind::NotFound => {
            Err(RunError::unwritable(&site, error))
        }
        Ok(()) | Err(_) => Ok(()),
    }
}
