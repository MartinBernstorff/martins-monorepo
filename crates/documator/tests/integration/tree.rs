use std::collections::BTreeMap;
use std::fs::{
    create_dir_all, metadata, read, read_dir, read_link, set_permissions, symlink_metadata, write,
};
use std::io::Result as IoResult;
use std::os::unix::fs::{PermissionsExt, symlink};
use std::path::{Path, PathBuf};

use derive_more::{AsRef, Display, From};
use serde::Deserialize;
use tempfile::TempDir;

#[derive(AsRef, Clone, Debug, Deserialize, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[as_ref(str)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct EntryPath(String);

#[derive(Clone, Debug, Deserialize, From, PartialEq, Eq)]
#[from(String, &str)]
#[serde(transparent)]
pub(crate) struct Content(String);

#[derive(Clone, Copy, Debug, Default, Deserialize, From, PartialEq, Eq)]
#[serde(transparent)]
pub(crate) struct IsExecutable(bool);

#[derive(Clone, Debug, Deserialize, PartialEq, Eq)]
#[serde(untagged)]
pub(crate) enum Entry {
    Text {
        text: Content,
        #[serde(default)]
        executable: IsExecutable,
    },
    Binary {
        hex: Content,
    },
    Link {
        link: Content,
    },
    Directory,
}

impl From<&str> for Entry {
    fn from(text: &str) -> Self {
        Self::Text {
            text: text.into(),
            executable: IsExecutable(false),
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Eq)]
#[serde(transparent)]
pub(crate) struct Tree(BTreeMap<EntryPath, Entry>);

impl Tree {
    pub(crate) fn with(mut self, path: EntryPath, entry: Entry) -> Self {
        self.0.extend([(path, entry)]);
        self
    }

    pub(crate) fn changed_since(&self, before: &Self) -> Self {
        Self(
            self.0
                .iter()
                .filter(|(path, entry)| before.0.get(*path) != Some(*entry))
                .map(|(path, entry)| (path.clone(), entry.clone()))
                .collect(),
        )
    }

    pub(crate) fn take(mut self, path: &EntryPath) -> Option<Entry> {
        self.0.remove(path)
    }

    pub(crate) fn has(&self, path: &EntryPath) -> bool {
        self.0.contains_key(path)
    }

    pub(crate) fn paths_missing_from(&self, after: &Self) -> impl Iterator<Item = &EntryPath> {
        self.0.keys().filter(|path| !after.0.contains_key(*path))
    }
}

#[derive(AsRef, Debug)]
#[as_ref(forward)]
pub(crate) struct Site(PathBuf);

impl Site {
    pub(crate) fn join(&self, path: EntryPath) -> Self {
        Self(self.0.join(path.0))
    }
}

#[derive(Debug)]
pub(crate) struct Sandbox(TempDir);

impl Sandbox {
    pub(crate) fn holding(tree: &Tree) -> IoResult<Self> {
        let sandbox = Self(TempDir::new()?);
        for (path, entry) in &tree.0 {
            sandbox.place(path, entry)?;
        }
        Ok(sandbox)
    }

    pub(crate) fn root(&self) -> Site {
        Site(self.0.path().to_path_buf())
    }

    pub(crate) fn place(&self, path: &EntryPath, entry: &Entry) -> IoResult<()> {
        let site = self.0.path().join(path.as_ref());
        if let Some(parent) = site.parent() {
            create_dir_all(parent)?;
        }
        match entry {
            Entry::Directory => create_dir_all(site),
            Entry::Link { link } => symlink(&link.0, site),
            Entry::Binary { hex } => write(site, bytes_of(hex)),
            Entry::Text { text, executable } => {
                write(&site, &text.0)?;
                if executable.0 {
                    set_permissions(&site, PermissionsExt::from_mode(0o755))?;
                }
                Ok(())
            }
        }
    }

    pub(crate) fn snapshot(&self) -> IoResult<Tree> {
        let mut tree = Tree::default();
        self.scan(&self.root(), &mut tree)?;
        Ok(tree)
    }

    fn scan(&self, folder: &Site, tree: &mut Tree) -> IoResult<()> {
        for found in read_dir(folder)? {
            let site = Site(found?.path());
            let bare: &Path = site.as_ref();
            let relative = bare.strip_prefix(self.0.path()).unwrap_or(bare);
            let name = relative.display().to_string();
            if symlink_metadata(&site)?.is_symlink() {
                let link = Content(read_link(&site)?.display().to_string());
                tree.0.extend([(EntryPath(name), Entry::Link { link })]);
            } else if bare.is_dir() {
                tree.0
                    .extend([(EntryPath(format!("{name}/")), Entry::Directory)]);
                self.scan(&site, tree)?;
            } else {
                tree.0.extend([(EntryPath(name), self.load(&site)?)]);
            }
        }
        Ok(())
    }

    fn load(&self, site: &Site) -> IoResult<Entry> {
        let mode = metadata(site)?.permissions().mode();
        Ok(match String::from_utf8(read(site)?) {
            Ok(text) => Entry::Text {
                text: self.anonymized(&text.into()),
                executable: IsExecutable(mode & 0o100 != 0),
            },
            Err(error) => Entry::Binary {
                hex: Content(
                    error
                        .into_bytes()
                        .iter()
                        .fold(String::new(), |hex, byte| format!("{hex}{byte:02x}")),
                ),
            },
        })
    }

    pub(crate) fn anonymized(&self, text: &Content) -> Content {
        let root = self.0.path().display().to_string();
        Content(text.0.replace(&root, "$ROOT"))
    }
}

impl Content {
    pub(crate) fn lines(&self) -> impl Iterator<Item = Self> {
        self.0.lines().map(Self::from)
    }

    pub(crate) fn without_timestamp(&self) -> Self {
        let digits = |text: &str| {
            text.chars()
                .map(|letter| if letter.is_ascii_digit() { '0' } else { letter })
                .collect::<String>()
        };
        match self.0.split_once(' ') {
            Some((time, rest)) if digits(time) == "00:00:00" => Self::from(rest),
            Some(_) | None => panic!("a log line has no timestamp: {}", self.0),
        }
    }

    pub(crate) fn contains(&self, wanted: &Self) -> bool {
        self.0.contains(&wanted.0)
    }
}

struct Bytes(Vec<u8>);

impl AsRef<[u8]> for Bytes {
    fn as_ref(&self) -> &[u8] {
        &self.0
    }
}

fn bytes_of(hex: &Content) -> Bytes {
    let digits = hex.0.chars().collect::<Vec<_>>();
    Bytes(
        digits
            .chunks(2)
            .map(|pair| u8::from_str_radix(&pair.iter().collect::<String>(), 16).unwrap())
            .collect(),
    )
}
