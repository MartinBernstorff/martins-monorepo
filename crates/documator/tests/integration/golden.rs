use std::thread::scope;

use crate::scenario::Suites;

#[test]
fn every_recorded_run_is_reproduced() {
    let suites = Suites::recorded().into_iter().collect::<Vec<_>>();
    assert!(!suites.is_empty(), "no scenarios were found");
    let mismatches = scope(|threads| {
        suites
            .iter()
            .map(|suite| threads.spawn(|| suite.mismatches()))
            .collect::<Vec<_>>()
            .into_iter()
            .flat_map(|running| running.join().unwrap())
            .map(|mismatch| mismatch.to_string())
            .collect::<Vec<_>>()
    });
    assert!(mismatches.is_empty(), "{}", mismatches.join("\n\n"));
}
