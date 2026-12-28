use std::fs::read_to_string;
use std::io::Error as IoError;
use std::path::Path;
use std::process::Command;
use std::string::FromUtf8Error;

use derive_more::{Display, IntoIterator};
use proc_macro2::TokenStream;
use syn::{Error as SyntaxError, File, parse2};
use thiserror::Error;
use toml::de::Error as TomlError;
use toml::{Table, Value};

use crate::attributes::attributes;
use crate::comments::{comments, doc_attributes};
use crate::hidden_items::hidden_items;
use crate::primitives::primitives;
use crate::source::{FileText, Position, RepoPath};
use crate::violation::{Finding, Findings, Problem, Reason, Violations};

#[derive(Debug, Error)]
pub(crate) enum PolicyError {
    #[error("{0}")]
    Violated(Violations),
    #[error("cannot read {file}: {error}")]
    Unreadable { file: Unread, error: IoError },
    #[error("cannot list the repository's files: {0}")]
    Listing(IoError),
    #[error("`git ls-files` failed: run rust-policy inside the repository")]
    NotARepository,
    #[error("a file name is not UTF-8: {0}")]
    FileName(#[from] FromUtf8Error),
    #[error("{0} is not valid TOML: {1}")]
    Manifest(Unread, TomlError),
}

#[derive(Debug, Display)]
pub(crate) struct Unread(RepoPath);

#[derive(IntoIterator)]
struct RepoFiles(Vec<RepoPath>);

pub(crate) fn check_workspace() -> Result<(), PolicyError> {
    let mut violations = Violations::default();
    for file in repo_files()? {
        let findings = check_file(&file)?;
        violations.file_under(&file, findings);
    }
    if violations.is_empty() {
        Ok(())
    } else {
        Err(PolicyError::Violated(violations))
    }
}

fn repo_files() -> Result<RepoFiles, PolicyError> {
    let listing = Command::new("git")
        .args([
            "ls-files",
            "--cached",
            "--others",
            "--exclude-standard",
            "-z",
        ])
        .output()
        .map_err(PolicyError::Listing)?;
    if !listing.status.success() {
        return Err(PolicyError::NotARepository);
    }
    Ok(RepoFiles(
        String::from_utf8(listing.stdout)?
            .split_terminator('\0')
            .filter(|file| Path::new(file).exists())
            .map(|file| RepoPath::from(file.to_owned()))
            .collect(),
    ))
}

fn check_file(file: &RepoPath) -> Result<Findings, PolicyError> {
    if awaits_migration(file) {
        return Ok(Findings::default());
    }
    let path = Path::new(file.as_ref());
    let is_in_a_crate = path.starts_with("crates") && path.components().count() > 2;
    let is_rust = path.extension().is_some_and(|extension| extension == "rs");
    if is_rust && !is_in_a_crate {
        return Ok(at_start(Problem::OutsideCrates));
    }
    if is_rust {
        return Ok(check_source(&read(file)?));
    }
    if overrides_lints(file) {
        return Ok(at_start(Problem::LocalLintConfiguration));
    }
    if is_in_a_crate && path.ends_with("Cargo.toml") {
        return check_manifest(file);
    }
    Ok(Findings::default())
}

fn read(file: &RepoPath) -> Result<FileText, PolicyError> {
    read_to_string(Path::new(file.as_ref()))
        .map(FileText::from)
        .map_err(|error| PolicyError::Unreadable {
            file: Unread(file.clone()),
            error,
        })
}

fn at_start(problem: Problem) -> Findings {
    Findings::from(Finding {
        position: Position::START,
        problem,
    })
}

fn awaits_migration(file: &RepoPath) -> bool {
    Path::new(file.as_ref()).starts_with("packages/agent-time")
}

fn overrides_lints(file: &RepoPath) -> bool {
    let path = Path::new(file.as_ref());
    let is_clippy_configuration = path.ends_with("clippy.toml") || path.ends_with(".clippy.toml");
    let is_cargo_configuration =
        path.ends_with(".cargo/config.toml") || path.ends_with(".cargo/config");
    (is_clippy_configuration && file.as_ref() != "clippy.toml") || is_cargo_configuration
}

fn check_manifest(file: &RepoPath) -> Result<Findings, PolicyError> {
    let manifest = read(file)?
        .as_ref()
        .parse::<Table>()
        .map_err(|error| PolicyError::Manifest(Unread(file.clone()), error))?;
    let inherits = manifest
        .get("lints")
        .and_then(|lints| lints.get("workspace"))
        .and_then(Value::as_bool)
        .unwrap_or(false);
    Ok(if inherits {
        Findings::default()
    } else {
        at_start(Problem::LintsNotInherited)
    })
}

pub(crate) fn check_source(source: &FileText) -> Findings {
    let mut findings = comments(source);
    let parsed = source
        .as_ref()
        .parse::<TokenStream>()
        .map_err(SyntaxError::from)
        .and_then(|tokens| {
            findings.extend(attributes(tokens.clone()));
            parse2::<File>(tokens)
        });
    match parsed {
        Ok(file) => {
            findings.extend(doc_attributes(&file));
            findings.extend(hidden_items(&file));
            findings.extend(primitives(&file));
        }
        Err(error) => findings.report(
            Position::from(error.span()),
            Problem::Unparsable(Reason::from(error.to_string())),
        ),
    }
    findings
}
