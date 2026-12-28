use clap::builder::{BoolishValueParser, TypedValueParser as _};
use clap::{ArgAction, Args, Parser, Subcommand};

use crate::directory::{InputDir, OutputDir};
use crate::error::RunError;
use crate::execution::Timeout;
use crate::failure::Outcome;
use crate::interrupt::Interrupt;
use crate::job::{Job, Layout};
use crate::journal::{Journal, Verbosity};
use crate::ledger::{Adoption, Mode, Policy};
use crate::watch::watch;

#[derive(Debug, Parser)]
#[command(
    name = "documator",
    about = "Render documentation templates: run their commands, resolve their links"
)]
pub(crate) struct Cli {
    #[arg(
        long = "quiet",
        help = "Only print warnings, errors and the summary they end in",
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Verbosity::from)
    )]
    verbosity: Verbosity,
    #[command(subcommand)]
    command: Subcommands,
}

#[derive(Debug, Subcommand)]
enum Subcommands {
    #[command(about = "Mirror the input tree into the output directory")]
    Render(Options),
    #[command(about = "Compile the `@`-marked notes into the `<name>/SKILL.md` layout")]
    Skills(Options),
}

#[derive(Clone, Copy, Debug)]
enum Session {
    Once,
    Watch,
}

impl From<bool> for Session {
    fn from(is_watching: bool) -> Self {
        if is_watching { Self::Watch } else { Self::Once }
    }
}

#[derive(Args, Debug)]
struct Options {
    input_dir: InputDir,
    output_dir: OutputDir,
    #[arg(
        long = "watch",
        help = "Keep running, and render again whenever the input changes",
        conflicts_with_all = ["mode", "adoption"],
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Session::from)
    )]
    session: Session,
    #[arg(
        long = "check",
        visible_alias = "dry-run",
        help = "Write nothing, and fail if the output is out of date",
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Mode::from)
    )]
    mode: Mode,
    #[arg(
        long = "adopt",
        help = "Take ownership of files documator did not write",
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Adoption::from)
    )]
    adoption: Adoption,
    #[arg(
        long,
        value_name = "SECONDS",
        help = "How long each command may run",
        default_value = "10.0",
        allow_negative_numbers = true
    )]
    timeout: Timeout,
}

impl Cli {
    pub(crate) fn run(self) -> Result<Outcome, RunError> {
        let (layout, options) = match self.command {
            Subcommands::Render(options) => (Layout::Mirrored, options),
            Subcommands::Skills(options) => (Layout::Skills, options),
        };
        let job = Job {
            layout,
            input_dir: options.input_dir,
            output_dir: options.output_dir,
            policy: Policy {
                mode: options.mode,
                adoption: options.adoption,
            },
            timeout: options.timeout,
            journal: Journal::on_stderr(self.verbosity),
            interrupt: Interrupt::listening()?,
        };
        match options.session {
            Session::Once => job.run(),
            Session::Watch => watch(&job),
        }
    }

    pub(crate) fn journal(&self) -> Journal {
        Journal::on_stderr(self.verbosity)
    }
}
