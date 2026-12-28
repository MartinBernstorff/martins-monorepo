//! Groups calls for the dashboard, because Loki refuses queries with more than 500 distinct values
//! and a week has thousands of distinct chains of commands.

use crate::Ms;
use crate::store::NAME_SEPARATOR;
use std::collections::{BTreeSet, HashMap, HashSet};

const MAX_GROUPS: usize = 250;
const QUICK: &str = "(quick)";
const OTHER: &str = "(other)";

/// Commands that rarely explain why a call is slow.
const QUICK_COMMANDS: &[&str] = &[
    "<other>",
    "awk",
    "basename",
    "cat",
    "chmod",
    "column",
    "comm",
    "cp",
    "cut",
    "date",
    "df",
    "diff",
    "dirname",
    "du",
    "egrep",
    "file",
    "find",
    "git add",
    "git branch",
    "git check-ignore",
    "git config",
    "git diff",
    "git grep",
    "git log",
    "git ls-files",
    "git merge-base",
    "git remote",
    "git rev-parse",
    "git show",
    "git stash",
    "git status",
    "grep",
    "head",
    "jq",
    "kill",
    "ln",
    "ls",
    "lsof",
    "mkdir",
    "mv",
    "nl",
    "paste",
    "pgrep",
    "ps",
    "pwd",
    "readlink",
    "realpath",
    "rev",
    "rg",
    "rm",
    "sed",
    "seq",
    "sort",
    "stat",
    "tac",
    "tail",
    "tee",
    "touch",
    "tr",
    "uniq",
    "wc",
    "which",
    "xargs",
];

pub struct Groups {
    kept: HashSet<String>,
}

impl Groups {
    /// Keeps the groups that took the most time in `calls`, given as names and durations.
    pub fn new(calls: impl IntoIterator<Item = (String, Ms)>) -> Self {
        let mut totals: HashMap<String, Ms> = HashMap::new();
        for (names, duration) in calls {
            *totals.entry(slow_commands(&names)).or_default() += duration;
        }
        let mut totals: Vec<(String, Ms)> = totals.into_iter().collect();
        totals.sort_unstable_by(|(a, x), (b, y)| y.cmp(x).then_with(|| a.cmp(b)));
        Self { kept: totals.into_iter().take(MAX_GROUPS).map(|(group, _)| group).collect() }
    }

    pub fn of(&self, names: &str) -> String {
        let group = slow_commands(names);
        if self.kept.contains(&group) { group } else { OTHER.to_owned() }
    }
}

fn slow_commands(names: &str) -> String {
    let slow: BTreeSet<&str> = names
        .split(NAME_SEPARATOR)
        .filter(|name| !name.is_empty() && !QUICK_COMMANDS.contains(name))
        .collect();
    if slow.is_empty() { QUICK.to_owned() } else { slow.into_iter().collect::<Vec<_>>().join(" + ") }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_by_slow_commands_and_keeps_the_most_expensive() {
        let rare = (0..MAX_GROUPS).map(|n| (format!("tool{n}"), 1));
        let common =
            [("pytest | tail".to_owned(), 50), ("cat | pytest | grep".to_owned(), 50), (String::new(), 9)];
        let groups = Groups::new(rare.chain(common));
        assert_eq!(groups.of("pytest | head"), "pytest");
        assert_eq!(groups.of("ls | git status"), "(quick)");
        assert_eq!(groups.of("git push | pytest | git push"), "(other)");
        assert_eq!(groups.kept.len(), MAX_GROUPS);
    }
}
