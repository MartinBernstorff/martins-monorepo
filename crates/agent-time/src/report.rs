use core::cmp::Reverse;
use std::collections::BTreeMap;

use derive_more::Display;
use jiff::civil::Date;

use crate::error::TrackError;
use crate::rows::StateName;
use crate::status::SleepRecord;
use crate::store::{Durations, Store};
use crate::t3::T3Database;
use crate::time::{Interval, Length};

#[derive(Clone, Debug, Display)]
pub(crate) struct Since(Date);

impl From<Date> for Since {
    fn from(date: Date) -> Self {
        Self(date)
    }
}

#[derive(Debug, Display)]
pub(crate) struct Report(String);

#[derive(Clone, Copy, Default)]
struct Total {
    time: Length,
    without_sleep_log: Length,
}

pub(crate) fn hours_by_state(store: &Store, time: Interval) -> Result<Report, TrackError> {
    let mut totals: BTreeMap<StateName, Total> = BTreeMap::new();
    for row in store.states_between(time)? {
        let length = row.time.overlap(time);
        let total = totals.entry(row.state).or_default();
        total.time = total.time.plus(length);
        if row.sleep == SleepRecord::Unknown {
            total.without_sleep_log = total.without_sleep_log.plus(length);
        }
    }
    let mut longest: Vec<(StateName, Total)> = totals.into_iter().collect();
    longest.sort_by_key(|(_, total)| Reverse(total.time));
    let hour = Length::of_hours::<1>();
    let lines: Vec<String> = longest
        .iter()
        .map(|(state, total)| {
            format!(
                "{state:<11}{:>8.1} h   sleep unknown {:>8.1} h",
                total.time.in_units_of(hour),
                total.without_sleep_log.in_units_of(hour)
            )
        })
        .collect();
    Ok(Report(lines.join("\n")))
}

pub(crate) fn compare_with_t3(
    store: &Store,
    t3: &T3Database,
    since: Since,
) -> Result<Report, TrackError> {
    let ours = store.command_durations()?;
    let mut differences = differences(&ours, t3.command_durations(&since)?);
    differences.0.sort_unstable();
    let Some(longest) = differences.0.last() else {
        return Err(TrackError::NothingToCompare(since));
    };
    let second = Length::of_seconds::<1>();
    Ok(Report(format!(
        "{} commands, difference p50 {:.2} s, p95 {:.2} s, max {:.2} s",
        differences.0.len(),
        differences.quantile::<50>().in_units_of(second),
        differences.quantile::<95>().in_units_of(second),
        longest.in_units_of(second)
    )))
}

struct Differences(Vec<Length>);

fn differences(ours: &Durations, theirs: Durations) -> Differences {
    Differences(
        theirs
            .into_iter()
            .filter_map(|(call, duration)| ours.of(&call).map(|our| our.difference(duration)))
            .collect(),
    )
}

impl Differences {
    fn quantile<const PERCENT: usize>(&self) -> Length {
        let last = self.0.len().saturating_sub(1);
        self.0
            .get(last.saturating_mul(PERCENT).div_euclid(100))
            .copied()
            .unwrap_or_default()
    }
}
