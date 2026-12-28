use agent_time::loki::Loki;
use agent_time::run::{Sources, collect, send};
use agent_time::store::Store;
use agent_time::{Interval, Ms, dashboard, report, sleep};
use anyhow::{Context, Result};
use clap::{Parser, Subcommand};
use std::path::PathBuf;

/// Where coding agents spend their time.
#[derive(Parser)]
struct Cli {
    /// Defaults to ~/.local/share/agent-time/agent-time.sqlite
    #[arg(long, env = "AGENT_TIME_DB", global = true)]
    db: Option<PathBuf>,
    /// Defaults to ~/Git/t3code/.t3/userdata/statev2.sqlite
    #[arg(long, env = "AGENT_TIME_T3_DB", global = true)]
    t3_db: Option<PathBuf>,
    #[command(subcommand)]
    command: Task,
}

#[derive(Subcommand)]
enum Task {
    /// Read new activity, save it, and send it to Loki. The first run reads all history.
    Run {
        /// Only save. The next run without this flag sends it.
        #[arg(long)]
        no_send: bool,
        /// Read every transcript again. Nothing is sent twice.
        #[arg(long)]
        rebuild: bool,
        /// The Loki push endpoint
        #[arg(long, env = "LOKI_URL", required_unless_present = "no_send")]
        loki_url: Option<String>,
        #[arg(long, env = "LOKI_USER", required_unless_present = "no_send")]
        loki_user: Option<String>,
        #[arg(long, env = "GRAFANA_PUSH_TOKEN", hide_env_values = true, required_unless_present = "no_send")]
        loki_token: Option<String>,
        /// The `host` label. Defaults to the name of this Mac.
        #[arg(long, env = "AGENT_TIME_HOST")]
        host: Option<String>,
    },
    /// Print the hours in each state between two local times, such as 2026-12-21 or 2026-12-21T10:00
    Report { from: jiff::civil::DateTime, to: jiff::civil::DateTime },
    /// Compare command durations with the ones T3 Code recorded since a date
    CompareT3 { since: jiff::civil::Date },
    /// Create or replace the Grafana dashboard
    Dashboard {
        #[arg(long, env = "GRAFANA_URL")]
        grafana_url: String,
        /// A service account token that can edit dashboards
        #[arg(long, env = "GRAFANA_ADMIN_TOKEN", hide_env_values = true)]
        grafana_token: String,
    },
}

fn main() -> Result<()> {
    let cli = Cli::parse();
    let home = PathBuf::from(std::env::var_os("HOME").context("HOME is not set")?);
    let t3 = cli.t3_db.unwrap_or_else(|| home.join("Git/t3code/.t3/userdata/statev2.sqlite"));
    let db = cli.db.unwrap_or_else(|| home.join(".local/share/agent-time/agent-time.sqlite"));
    match cli.command {
        Task::Run { no_send, rebuild, loki_url, loki_user, loki_token, host } => {
            let mut store = Store::open(&db)?;
            let sources = Sources { transcripts: home.join(".claude/projects"), t3 };
            let now = jiff::Timestamp::now().as_millisecond();
            let collected = collect(&mut store, &sources, &sleep::read_log()?, now, rebuild)?;
            println!("Read {} files with {} commands", collected.files, collected.commands);
            if let (false, Some(url), Some(user), Some(token)) = (no_send, loki_url, loki_user, loki_token) {
                let host = host.map_or_else(mac_name, Ok)?;
                let sent = send(&mut store, &Loki { url, user, token }, &host, now)?;
                println!("Sent {sent} events");
            }
        }
        Task::Report { from, to } => {
            let time = Interval { start: local(from)?, end: local(to)? };
            println!("{}", report::hours_by_state(&Store::open(&db)?, time)?);
        }
        Task::CompareT3 { since } => {
            println!("{}", report::compare_with_t3(&Store::open(&db)?, &t3, &since.to_string())?);
        }
        Task::Dashboard { grafana_url, grafana_token } => {
            println!("{}", dashboard::push(&grafana_url, &grafana_token)?);
        }
    }
    Ok(())
}

fn local(time: jiff::civil::DateTime) -> Result<Ms> {
    Ok(time.to_zoned(jiff::tz::TimeZone::system())?.timestamp().as_millisecond())
}

/// The host name changes with the network, but this does not.
fn mac_name() -> Result<String> {
    let output = std::process::Command::new("/usr/sbin/scutil").args(["--get", "LocalHostName"]).output()?;
    Ok(String::from_utf8(output.stdout)?.trim().to_owned())
}
