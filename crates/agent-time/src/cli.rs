use std::env::var_os;
use std::path::PathBuf;
use std::process::Command;

use clap::builder::{BoolishValueParser, PathBufValueParser, TypedValueParser as _};
use clap::{ArgAction, Args, Parser, Subcommand};
use jiff::civil::{Date, DateTime};
use jiff::tz::TimeZone;

use crate::dashboard::{GrafanaUrl, push};
use crate::error::{Location, TrackError};
use crate::http::Endpoint;
use crate::loki::{Host, Loki, Token, User};
use crate::report::{Since, compare_with_t3, hours_by_state};
use crate::run::{Reading, Sources, collect, say, send};
use crate::sleep::SleepLog;
use crate::store::Store;
use crate::t3::T3Database;
use crate::time::{Interval, Moment};

#[derive(Parser)]
#[command(about = "Where coding agents spend their time")]
pub(crate) struct Cli {
    #[arg(
        long,
        env = "AGENT_TIME_DB",
        global = true,
        help = "Defaults to ~/.local/share/agent-time/agent-time.sqlite",
        value_parser = PathBufValueParser::new().map(Location::from)
    )]
    db: Option<Location>,
    #[arg(
        long,
        env = "AGENT_TIME_T3_DB",
        global = true,
        help = "Defaults to ~/Git/t3code/.t3/userdata/statev2.sqlite",
        value_parser = PathBufValueParser::new().map(Location::from)
    )]
    t3_db: Option<Location>,
    #[command(subcommand)]
    task: Task,
}

#[derive(Subcommand)]
enum Task {
    #[command(
        about = "Read new activity, save it, and send it to Loki. The first run reads all history"
    )]
    Run(RunOptions),
    #[command(
        about = "Print the hours in each state between two local times, such as 2026-12-21 or 2026-12-21T10:00"
    )]
    Report { from: DateTime, to: DateTime },
    #[command(about = "Compare command durations with the ones T3 Code recorded since a date")]
    CompareT3 { since: Date },
    #[command(about = "Create or replace the Grafana dashboard")]
    Dashboard {
        #[arg(long, env = "GRAFANA_URL")]
        grafana_url: GrafanaUrl,
        #[arg(
            long,
            env = "GRAFANA_ADMIN_TOKEN",
            hide_env_values = true,
            help = "A service account token that can edit dashboards"
        )]
        grafana_token: Token,
    },
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Sending {
    Skipped,
    Wanted,
}

impl From<bool> for Sending {
    fn from(is_skipped: bool) -> Self {
        if is_skipped {
            Self::Skipped
        } else {
            Self::Wanted
        }
    }
}

#[derive(Args)]
struct RunOptions {
    #[arg(
        id = "no_send",
        long = "no-send",
        help = "Only save. The next run without this flag sends it",
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Sending::from)
    )]
    sending: Sending,
    #[arg(
        long = "rebuild",
        help = "Read every transcript again. Nothing is sent twice",
        action = ArgAction::SetTrue,
        value_parser = BoolishValueParser::new().map(Reading::from)
    )]
    reading: Reading,
    #[arg(
        long,
        env = "LOKI_URL",
        required_unless_present = "no_send",
        help = "The Loki push endpoint"
    )]
    loki_url: Option<Endpoint>,
    #[arg(long, env = "LOKI_USER", required_unless_present = "no_send")]
    loki_user: Option<User>,
    #[arg(
        long,
        env = "GRAFANA_PUSH_TOKEN",
        hide_env_values = true,
        required_unless_present = "no_send"
    )]
    loki_token: Option<Token>,
    #[arg(
        long,
        env = "AGENT_TIME_HOST",
        help = "The `host` label. Defaults to the name of this Mac"
    )]
    host: Option<Host>,
}

impl Cli {
    pub(crate) fn run(self) -> Result<(), TrackError> {
        let home = var_os("HOME")
            .map(|folder| Location::from(PathBuf::from(folder)))
            .ok_or(TrackError::HomeNotSet)?;
        let below_home = |path: &str| home.below(&Location::from(PathBuf::from(path)));
        let t3 = self
            .t3_db
            .unwrap_or_else(|| below_home("Git/t3code/.t3/userdata/statev2.sqlite"));
        let db = self
            .db
            .unwrap_or_else(|| below_home(".local/share/agent-time/agent-time.sqlite"));
        match self.task {
            Task::Run(options) => {
                let transcripts = below_home(".claude/projects");
                options.run(&Store::open(db)?, &Sources { transcripts, t3 })
            }
            Task::Report { from, to } => {
                let time = Interval {
                    start: local(from)?,
                    end: local(to)?,
                };
                say(&hours_by_state(&Store::open(db)?, time)?)
            }
            Task::CompareT3 { since } => {
                let store = Store::open(db)?;
                let theirs = T3Database::open(t3)?;
                say(&compare_with_t3(&store, &theirs, Since::from(since))?)
            }
            Task::Dashboard {
                grafana_url,
                grafana_token,
            } => say(&push(&grafana_url, &grafana_token)?),
        }
    }
}

impl RunOptions {
    fn run(self, store: &Store, sources: &Sources) -> Result<(), TrackError> {
        let now = Moment::now();
        let log = SleepLog::of_this_mac()?;
        say(&collect(store, sources, &log, now, self.reading)?)?;
        if self.sending == Sending::Wanted
            && let (Some(endpoint), Some(user), Some(token)) =
                (self.loki_url, self.loki_user, self.loki_token)
        {
            let host = self.host.map_or_else(name_of_this_mac, Ok)?;
            let loki = Loki {
                endpoint,
                user,
                token,
                host,
            };
            let sent = send(store, &loki, now)?;
            say(&format_args!("Sent {sent} events"))?;
        }
        Ok(())
    }
}

fn local(time: DateTime) -> Result<Moment, TrackError> {
    let zoned = time.to_zoned_datetime(TimeZone::system())?;
    Ok(Moment::from(zoned.timestamp()))
}

fn name_of_this_mac() -> Result<Host, TrackError> {
    let output = Command::new("/usr/sbin/scutil")
        .args(["--get", "LocalHostName"])
        .output()?;
    Ok(Host::from(String::from_utf8(output.stdout)?.trim()))
}
