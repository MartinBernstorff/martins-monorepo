//! Checks of the collected data, printed in the terminal.

use crate::store::Store;
use crate::{Interval, Ms, t3};
use anyhow::{Result, bail};
use std::collections::BTreeMap;
use std::path::Path;

pub fn hours_by_state(store: &Store, time: Interval) -> Result<String> {
    let mut totals: BTreeMap<String, (Ms, Ms)> = BTreeMap::new();
    for row in store.states_between(time)? {
        let total = totals.entry(row.state).or_default();
        total.0 += row.time.overlap(time);
        total.1 += if row.sleep_known { 0 } else { row.time.overlap(time) };
    }
    let hours = |ms: Ms| ms as f64 / 3_600_000.0;
    let mut rows: Vec<_> = totals.into_iter().collect();
    rows.sort_by_key(|(_, (total, _))| -total);
    let lines = rows.iter().map(|(state, (total, unknown))| {
        format!("{state:<11}{:>8.1} h   sleep unknown {:>8.1} h", hours(*total), hours(*unknown))
    });
    Ok(lines.collect::<Vec<_>>().join("\n"))
}

pub fn compare_with_t3(store: &Store, t3: &Path, since: &str) -> Result<String> {
    let ours = store.command_durations()?;
    let mut differences: Vec<Ms> = t3::command_durations(t3, since)?
        .iter()
        .filter_map(|(id, duration)| ours.get(id).map(|our| (our - duration).abs()))
        .collect();
    if differences.is_empty() {
        bail!("no command is in both databases since {since}");
    }
    differences.sort_unstable();
    let quantile = |q: f64| differences[((differences.len() - 1) as f64 * q) as usize] as f64 / 1_000.0;
    Ok(format!(
        "{} commands, difference p50 {:.2} s, p95 {:.2} s, max {:.2} s",
        differences.len(),
        quantile(0.5),
        quantile(0.95),
        quantile(1.0)
    ))
}
