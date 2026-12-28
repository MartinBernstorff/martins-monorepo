mod cli;
mod dashboard;
mod error;
mod file;
mod groups;
mod heredoc;
mod http;
mod identity;
mod loki;
mod naming;
mod report;
mod row;
mod rows;
mod run;
mod shell;
mod sleep;
mod status;
mod store;
mod t3;
#[cfg(test)]
mod tests;
mod time;
mod timeline;
mod transcript;
mod vocabulary;

use std::io::{Write as _, stderr};
use std::process::ExitCode;

use clap::Parser as _;

use crate::cli::Cli;
use crate::error::Causes;

fn main() -> ExitCode {
    match Cli::parse().run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            drop(writeln!(stderr(), "Error: {error}{}", Causes::from(&error)));
            ExitCode::FAILURE
        }
    }
}
