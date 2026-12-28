mod approval;
mod attributes;
mod comments;
mod hidden_items;
mod primitives;
mod source;
#[cfg(test)]
mod tests;
mod violation;
mod workspace;

use std::io::{Result as IoResult, Write as _, stderr};
use std::process::ExitCode;

use crate::workspace::check_workspace;

fn main() -> IoResult<ExitCode> {
    let Err(error) = check_workspace() else {
        return Ok(ExitCode::SUCCESS);
    };
    writeln!(stderr(), "{error}")?;
    Ok(ExitCode::FAILURE)
}
