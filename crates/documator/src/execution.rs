use core::fmt::{Display, Formatter, Result as FormatResult};
use core::str::FromStr;
use core::time::Duration;
use std::io::{ErrorKind, PipeReader, Read as _, Result as IoResult, pipe};
use std::os::unix::process::ExitStatusExt as _;
use std::process::{Command as Process, ExitStatus, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::thread::spawn;
use std::time::Instant;

use derive_more::Display as DeriveDisplay;
use process_wrap::std::{ChildWrapper, CommandWrap, ProcessSession};
use rustix::io::Errno;
use rustix::process::{Pid, Signal, kill_process_group};
use thiserror::Error;

use crate::directory::Site;
use crate::error::{Attempt, RunError};
use crate::interrupt::Interrupt;
use crate::text::{Markdown, Text, with_unix_newlines};
use crate::variables::Command;

#[derive(Clone, Copy, Debug)]
pub(crate) struct Timeout(Duration);

#[derive(Debug, Error)]
pub(crate) enum InvalidTimeout {
    #[error("timeout must be a number of seconds")]
    NotANumber,
    #[error("timeout must be positive: {0}")]
    NotPositive(Seconds),
    #[error("timeout is too long: {0}")]
    TooLong(Seconds),
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Seconds(f64);

impl Display for Seconds {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        let shown = self.0.to_string();
        let decimals = if shown.contains(['.', 'i', 'N']) {
            ""
        } else {
            ".0"
        };
        write!(formatter, "{shown}{decimals}")
    }
}

impl FromStr for Timeout {
    type Err = InvalidTimeout;

    fn from_str(raw: &str) -> Result<Self, InvalidTimeout> {
        let seconds = raw
            .trim()
            .parse::<f64>()
            .map_err(|_error| InvalidTimeout::NotANumber)?;
        if seconds.is_nan() {
            return Err(InvalidTimeout::NotANumber);
        }
        if seconds <= 0.0_f64 {
            return Err(InvalidTimeout::NotPositive(Seconds(seconds)));
        }
        Duration::try_from_secs_f64(seconds)
            .map(Self)
            .map_err(|_error| InvalidTimeout::TooLong(Seconds(seconds)))
    }
}

#[derive(Debug, DeriveDisplay)]
pub(crate) enum CommandFailure {
    #[display("exit {_0}")]
    Exit(Status),
    #[display("timed out after {_0}s")]
    TimedOut(Seconds),
}

#[derive(Debug, DeriveDisplay)]
pub(crate) struct Status(i32);

#[derive(Debug)]
struct Capture {
    output: Markdown,
    failure: Option<CommandFailure>,
}

#[derive(Debug)]
pub(crate) struct Executed {
    pub markdown: Markdown,
    pub failure: Option<CommandFailure>,
}

pub(crate) struct Shell<'run> {
    pub timeout: Timeout,
    pub interrupt: &'run Interrupt,
}

impl Shell<'_> {
    pub(crate) fn block(&self, command: &Command, folder: &Site) -> Result<Executed, RunError> {
        let capture = self.capture(command, folder)?;
        Ok(Executed {
            markdown: fenced(annotated(&capture).text()),
            failure: capture.failure,
        })
    }

    pub(crate) fn span(&self, command: &Command, folder: &Site) -> Result<Executed, RunError> {
        let capture = self.capture(command, folder)?;
        let is_multi_line = capture.output.as_ref().trim().contains('\n');
        let markdown = if is_multi_line {
            Markdown::from(format!("\n{}", fenced(annotated(&capture).text())))
        } else {
            spanned(annotated_inline(&capture).text())
        };
        Ok(Executed {
            markdown,
            failure: capture.failure,
        })
    }

    fn capture(&self, command: &Command, folder: &Site) -> Result<Capture, RunError> {
        let running = Running::start(command, folder)
            .map_err(|error| RunError::failed(Attempt::Run, folder, error))?;
        let finished = match running.wait(self.timeout, self.interrupt) {
            Waited::Finished(finished) => finished,
            Waited::Interrupted => return Err(RunError::Interrupted),
            Waited::TimedOut(output) => {
                return Ok(Capture {
                    output,
                    failure: Some(CommandFailure::TimedOut(Seconds(
                        self.timeout.0.as_secs_f64(),
                    ))),
                });
            }
        };
        let status = finished
            .status
            .map_err(|error| RunError::failed(Attempt::Run, folder, error))?;
        Ok(Capture {
            output: finished.output,
            failure: (!status.success()).then(|| CommandFailure::Exit(Status::from(status))),
        })
    }
}

impl From<ExitStatus> for Status {
    fn from(status: ExitStatus) -> Self {
        Self(
            status
                .code()
                .or_else(|| status.signal().map(i32::saturating_neg))
                .unwrap_or(-1),
        )
    }
}

struct Finished {
    output: Markdown,
    status: IoResult<ExitStatus>,
}

enum Waited {
    Finished(Finished),
    TimedOut(Markdown),
    Interrupted,
}

struct Chunk(Vec<u8>);

enum Progress {
    Printed(Chunk),
    Ended(IoResult<ExitStatus>),
}

#[derive(Default)]
struct Printed(Vec<u8>);

impl Printed {
    fn absorb(&mut self, chunk: Chunk) {
        self.0.extend(chunk.0);
    }

    fn into_markdown(self) -> Markdown {
        with_unix_newlines(Markdown::from(
            String::from_utf8_lossy(&self.0).into_owned(),
        ))
    }
}

fn forward(mut reader: PipeReader, progress: &Sender<Progress>) -> IoResult<()> {
    let mut buffer = [0_u8; 8192];
    loop {
        let length = match reader.read(&mut buffer) {
            Err(error) if error.kind() == ErrorKind::Interrupted => continue,
            read => read?,
        };
        let chunk = Chunk(buffer.iter().copied().take(length).collect());
        if length == 0 || progress.send(Progress::Printed(chunk)).is_err() {
            return Ok(());
        }
    }
}

struct Running {
    session: Option<Pid>,
    progress: Receiver<Progress>,
}

impl Running {
    fn start(command: &Command, folder: &Site) -> IoResult<Self> {
        let (reader, writer) = pipe()?;
        let mut shell = Process::new("/bin/sh");
        let _: &mut Process = shell
            .arg("-c")
            .arg(command.as_ref())
            .current_dir(folder)
            .stdin(Stdio::null())
            .stdout(writer.try_clone()?)
            .stderr(writer)
            .env_remove("STARBASE_FORCE_TTY")
            .env_remove("FORCE_COLOR")
            .env_remove("CLICOLOR_FORCE")
            .env("NO_COLOR", "1")
            .env("TERM", "dumb")
            .env("COLUMNS", "80");
        let mut session = CommandWrap::from(shell);
        let _: &mut CommandWrap = session.wrap(ProcessSession);
        let mut child: Box<dyn ChildWrapper> = session.spawn()?.into_inner();
        drop(session);
        let leader = i32::try_from(child.id()).ok().and_then(Pid::from_raw);
        let (sender, progress) = channel();
        drop(spawn(move || {
            let read = forward(reader, &sender);
            let status = child.wait();
            sender.send(Progress::Ended(read.and(status)))
        }));
        Ok(Self {
            session: leader,
            progress,
        })
    }

    fn wait(self, timeout: Timeout, interrupt: &Interrupt) -> Waited {
        let started = Instant::now();
        let mut printed = Printed::default();
        loop {
            let remaining = timeout.0.saturating_sub(started.elapsed());
            let slice = remaining.min(Duration::from_millis(50));
            match self.progress.recv_timeout(slice) {
                Ok(Progress::Printed(chunk)) => printed.absorb(chunk),
                Ok(Progress::Ended(status)) => {
                    return Waited::Finished(Finished {
                        output: printed.into_markdown(),
                        status,
                    });
                }
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => {
                    return Waited::TimedOut(printed.into_markdown());
                }
            }
            if interrupt.is_raised() {
                self.kill();
                return Waited::Interrupted;
            }
            if remaining.is_zero() {
                self.kill();
                self.drain_into(&mut printed);
                return Waited::TimedOut(printed.into_markdown());
            }
        }
    }

    fn kill(&self) {
        if let Some(session) = self.session {
            let _already_gone: Result<(), Errno> = kill_process_group(session, Signal::KILL);
        }
    }

    fn drain_into(&self, printed: &mut Printed) {
        let started = Instant::now();
        let grace = Duration::from_millis(500);
        while let Ok(Progress::Printed(chunk)) = self
            .progress
            .recv_timeout(grace.saturating_sub(started.elapsed()))
        {
            printed.absorb(chunk);
            if started.elapsed() > grace {
                break;
            }
        }
    }
}

#[derive(Debug, DeriveDisplay)]
#[display("[documator: {_0}]")]
pub(crate) struct Marker<Note>(pub Note);

fn annotated(capture: &Capture) -> Markdown {
    let output = neutralized(Text::from(capture.output.as_ref().trim_end_matches('\n')));
    match &capture.failure {
        None => output,
        Some(failure) => Markdown::from(
            format!("{output}\n{}", Marker(failure))
                .trim_start_matches('\n')
                .to_owned(),
        ),
    }
}

fn annotated_inline(capture: &Capture) -> Markdown {
    let output = neutralized(Text::from(capture.output.as_ref().trim()));
    match &capture.failure {
        Some(failure) => Markdown::from(
            format!("{output} {}", Marker(failure))
                .trim_start()
                .to_owned(),
        ),
        None if output.is_empty() => Markdown::from(Marker("no output").to_string()),
        None => output,
    }
}

pub(crate) fn neutralized(text: Text<'_>) -> Markdown {
    let unlinked = text
        .as_ref()
        .replace("[[", "[\u{200b}[")
        .replace("]]", "]\u{200b}]");
    let is_word = |character: char| character.is_alphanumeric() || character == '_';
    let mut untagged = String::with_capacity(unlinked.len());
    let mut previous = None;
    let mut characters = unlinked.chars().peekable();
    while let Some(character) = characters.next() {
        untagged.push(character);
        let opens_a_tag = character == '#'
            && !previous.is_some_and(is_word)
            && characters
                .peek()
                .is_some_and(|next| is_word(*next) || *next == '/');
        if opens_a_tag {
            untagged.push('\u{200b}');
        }
        previous = Some(character);
    }
    Markdown::from(untagged)
}

#[derive(Clone, Copy, Debug)]
struct Ticks(usize);

impl Ticks {
    fn enclosing(output: Text<'_>) -> Self {
        let longest_run = output
            .as_ref()
            .split(|character| character != '`')
            .map(str::len)
            .max()
            .unwrap_or_default();
        Self(longest_run.saturating_add(1))
    }

    fn for_a_fence(self) -> Self {
        Self(self.0.max(3))
    }
}

impl Display for Ticks {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        formatter.write_str(&"`".repeat(self.0))
    }
}

fn spanned(output: Text<'_>) -> Markdown {
    let raw = output.as_ref();
    let ticks = Ticks::enclosing(output);
    let padding = if raw.starts_with('`') || raw.ends_with('`') {
        " "
    } else {
        ""
    };
    Markdown::from(format!("{ticks}{padding}{raw}{padding}{ticks}"))
}

fn fenced(output: Text<'_>) -> Markdown {
    let ticks = Ticks::enclosing(output).for_a_fence();
    let body = output.as_ref().trim_end_matches('\n');
    Markdown::from(if output.is_blank() {
        format!("{ticks}\n{ticks}\n")
    } else {
        format!("{ticks}\n{body}\n{ticks}\n")
    })
}
