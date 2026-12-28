use std::process::Command;

use derive_more::{AsRef, Display, From, IntoIterator};
use jiff::Timestamp;

use crate::error::TrackError;
use crate::time::{Interval, Intervals, Moment};

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum Change {
    #[display("sleep")]
    Sleep,
    #[display("wake")]
    Wake,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct SleepEvent {
    pub at: Moment,
    pub change: Change,
}

#[derive(Clone, Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[into_iterator(ref)]
pub(crate) struct SleepEvents(Vec<SleepEvent>);

#[derive(AsRef, Debug, From)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct SleepLog(String);

#[derive(Debug, Default)]
pub(crate) struct LoggedSleep {
    pub first: Option<Moment>,
    pub events: SleepEvents,
}

impl SleepLog {
    pub(crate) fn of_this_mac() -> Result<Self, TrackError> {
        let output = Command::new("/usr/bin/pmset")
            .args(["-g", "log"])
            .output()
            .map_err(TrackError::PmsetNotRun)?;
        if !output.status.success() {
            return Err(TrackError::PmsetFailed(output.status));
        }
        Ok(Self(String::from_utf8_lossy(&output.stdout).into_owned()))
    }
}

impl From<&SleepLog> for LoggedSleep {
    fn from(log: &SleepLog) -> Self {
        let mut first: Option<Moment> = None;
        let mut events = Vec::new();
        for line in log.0.lines() {
            let Some((stamp, rest)) = line.split_at_checked(25) else {
                continue;
            };
            let Ok(time) = Timestamp::strptime("%Y-%m-%d %H:%M:%S %z", stamp) else {
                continue;
            };
            let at = Moment::from(time);
            first = Some(first.map_or(at, |earliest| earliest.min(at)));
            let change = match rest.split('\t').next().map(str::trim) {
                Some("Sleep") => Change::Sleep,
                Some("Wake" | "Start") => Change::Wake,
                Some(_) | None => continue,
            };
            events.push(SleepEvent { at, change });
        }
        events.sort_unstable();
        Self {
            first,
            events: SleepEvents(events),
        }
    }
}

impl SleepEvents {
    pub(crate) fn intervals(&self, now: Moment) -> Intervals {
        let mut found = Vec::new();
        let mut asleep_since = None;
        for event in &self.0 {
            match event.change {
                Change::Sleep => asleep_since = asleep_since.or(Some(event.at)),
                Change::Wake => found.extend(asleep_since.take().map(|start| Interval {
                    start,
                    end: event.at,
                })),
            }
        }
        found.extend(asleep_since.map(|start| Interval { start, end: now }));
        found.retain(|sleep| !sleep.is_empty());
        Intervals::from(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_full_wake_ends_a_sleep() {
        let log = SleepLog::from(
            "\
Total Sleep/Wakes since boot:2440
2026-12-21 10:00:00 +0100 Assertions          \tPID 1
2026-12-21 10:10:00 +0100 Sleep               \tEntering Sleep state
2026-12-21 10:20:00 +0100 DarkWake            \tDarkWake from Deep Idle
2026-12-21 10:20:05 +0100 Wake Requests       \t[process=x]
2026-12-21 10:21:00 +0100 Sleep               \tEntering Sleep state
2026-12-21 11:00:00 +0100 Wake                \tWake from Deep Idle
2026-12-21 12:00:00 +0100 Sleep               \tEntering Sleep state
",
        );
        let logged = LoggedSleep::from(&log);
        let time = |text: &str| -> Moment { format!("2026-12-21T{text}:00Z").parse().unwrap() };
        assert_eq!(logged.first, Some(time("09:00")));
        assert_eq!(
            logged.events.intervals(time("11:10")),
            Intervals::from(vec![
                Interval {
                    start: time("09:10"),
                    end: time("10:00"),
                },
                Interval {
                    start: time("11:00"),
                    end: time("11:10"),
                },
            ])
        );
    }
}
