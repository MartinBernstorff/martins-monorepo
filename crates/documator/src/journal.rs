use core::fmt::Display;
use std::env::var_os;
use std::io::{IsTerminal as _, Write as _, stderr};

use derive_more::Display as DeriveDisplay;
use jiff::ZonedDateTime;

#[derive(Clone, Copy, Debug, DeriveDisplay, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Level {
    #[display("INFO")]
    Info,
    #[display("WARNING")]
    Warning,
    #[display("ERROR")]
    Error,
}

impl Level {
    const fn color(self) -> Color {
        match self {
            Self::Info => Color::Green,
            Self::Warning => Color::Yellow,
            Self::Error => Color::Red,
        }
    }
}

#[derive(Clone, Copy, Debug, DeriveDisplay)]
enum Color {
    #[display("\u{1b}[32m")]
    Green,
    #[display("\u{1b}[33m")]
    Yellow,
    #[display("\u{1b}[31m")]
    Red,
    #[display("\u{1b}[0m")]
    Reset,
}

#[derive(Clone, Copy, Debug)]
enum Palette {
    Plain,
    Colored,
}

#[derive(Clone, Copy, Debug)]
pub(crate) enum Verbosity {
    Normal,
    Quiet,
}

impl From<bool> for Verbosity {
    fn from(is_quiet: bool) -> Self {
        if is_quiet { Self::Quiet } else { Self::Normal }
    }
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Journal {
    threshold: Level,
    palette: Palette,
}

impl Journal {
    pub(crate) fn on_stderr(verbosity: Verbosity) -> Self {
        Self {
            threshold: match verbosity {
                Verbosity::Normal => Level::Info,
                Verbosity::Quiet => Level::Warning,
            },
            palette: if stderr().is_terminal() && var_os("NO_COLOR").is_none() {
                Palette::Colored
            } else {
                Palette::Plain
            },
        }
    }

    pub(crate) fn info(self, message: &impl Display) {
        self.log(Level::Info, message);
    }

    pub(crate) fn warning(self, message: &impl Display) {
        self.log(Level::Warning, message);
    }

    pub(crate) fn error(self, message: &impl Display) {
        self.log(Level::Error, message);
    }

    pub(crate) fn log(self, level: Level, message: &impl Display) {
        if level < self.threshold {
            return;
        }
        let time = ZonedDateTime::now().strftime("%H:%M:%S").to_string();
        let name = level.to_string();
        let written = match self.palette {
            Palette::Plain => writeln!(stderr(), "{time} {name:<7} {message}"),
            Palette::Colored => writeln!(
                stderr(),
                "{}{time} {name:<7} {message}{}",
                level.color(),
                Color::Reset
            ),
        };
        drop(written);
    }
}
