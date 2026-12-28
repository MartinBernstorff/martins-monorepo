mod cli;
mod directory;
mod embed;
mod error;
mod execution;
mod failure;
mod fence;
mod frontmatter;
mod heading;
mod interrupt;
mod job;
mod journal;
mod ledger;
mod link;
mod manifest;
mod parsing;
mod path;
mod render;
mod renderer;
mod sections;
mod skills;
mod structural;
mod summary;
mod target;
mod text;
mod variables;
mod vault;
mod watch;

use std::process::ExitCode;

use clap::Parser as _;

use crate::cli::Cli;
use crate::error::RunError;
use crate::failure::Outcome;

fn main() -> ExitCode {
    let cli = Cli::parse();
    let journal = cli.journal();
    match cli.run() {
        Ok(Outcome::Clean) => ExitCode::SUCCESS,
        Ok(Outcome::ContentFailure) => ExitCode::from(1),
        Ok(Outcome::ImpossibleRun) => ExitCode::from(2),
        Err(error) => {
            journal.error(&error);
            ExitCode::from(match error {
                RunError::Interrupted => 130,
                RunError::Io { .. }
                | RunError::Conflict(_)
                | RunError::NotUnicode(_)
                | RunError::UnrepresentableName(_)
                | RunError::Watch(_)
                | RunError::Signals(_) => 2,
            })
        }
    }
}
