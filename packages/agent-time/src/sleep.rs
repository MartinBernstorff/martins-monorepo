//! When the Mac slept, from `pmset -g log`.

use crate::{Interval, Ms};
use anyhow::{Context, Result, ensure};
use std::process::Command;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Event {
    Sleep,
    Wake,
}

#[derive(Debug, Default, PartialEq)]
pub struct Log {
    pub first: Option<Ms>,
    pub events: Vec<(Ms, Event)>,
}

pub fn read_log() -> Result<String> {
    let output = Command::new("/usr/bin/pmset").args(["-g", "log"]).output().context("run pmset")?;
    ensure!(output.status.success(), "pmset failed: {}", output.status);
    Ok(String::from_utf8_lossy(&output.stdout).into_owned())
}

pub fn parse_log(text: &str) -> Log {
    let mut log = Log::default();
    for line in text.lines() {
        let Some((stamp, rest)) = line.split_at_checked(25) else { continue };
        let Ok(time) = jiff::Timestamp::strptime("%Y-%m-%d %H:%M:%S %z", stamp) else { continue };
        let at = time.as_millisecond();
        log.first = Some(log.first.map_or(at, |first| first.min(at)));
        // The column is padded, so this tells `Wake` from `Wake Requests`.
        let event = match rest.split('\t').next().map(str::trim) {
            Some("Sleep") => Event::Sleep,
            // `Start` is the power daemon starting, so the Mac booted.
            Some("Wake" | "Start") => Event::Wake,
            // `DarkWake` serves the network in the middle of a sleep.
            _ => continue,
        };
        log.events.push((at, event));
    }
    log.events.sort_unstable();
    log
}

/// A sleep without a wake lasts until `now`.
pub fn intervals(events: &[(Ms, Event)], now: Ms) -> Vec<Interval> {
    let mut found = Vec::new();
    let mut asleep_since = None;
    for &(at, event) in events {
        match event {
            Event::Sleep => asleep_since = asleep_since.or(Some(at)),
            Event::Wake => found.extend(asleep_since.take().map(|start| Interval { start, end: at })),
        }
    }
    found.extend(asleep_since.map(|start| Interval { start, end: now }));
    found.retain(|sleep| sleep.end > sleep.start);
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOG: &str = "\
Total Sleep/Wakes since boot:2440
2026-12-21 10:00:00 +0100 Assertions          \tPID 1
2026-12-21 10:10:00 +0100 Sleep               \tEntering Sleep state
2026-12-21 10:20:00 +0100 DarkWake            \tDarkWake from Deep Idle
2026-12-21 10:20:05 +0100 Wake Requests       \t[process=x]
2026-12-21 10:21:00 +0100 Sleep               \tEntering Sleep state
2026-12-21 11:00:00 +0100 Wake                \tWake from Deep Idle
2026-12-21 12:00:00 +0100 Sleep               \tEntering Sleep state
";

    #[test]
    fn only_a_full_wake_ends_a_sleep() {
        let log = parse_log(LOG);
        let start: Ms = "2026-12-21T09:00:00Z".parse::<jiff::Timestamp>().unwrap().as_millisecond();
        let minutes = |m: Ms| start + m * 60_000;
        assert_eq!(log.first, Some(start));
        assert_eq!(
            intervals(&log.events, minutes(130)),
            [
                Interval { start: minutes(10), end: minutes(60) },
                Interval { start: minutes(120), end: minutes(130) },
            ]
        );
    }
}
