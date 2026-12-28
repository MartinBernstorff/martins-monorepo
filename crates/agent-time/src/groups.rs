use core::cmp::Reverse;
use std::collections::{BTreeMap, BTreeSet};

use derive_more::{Display, From, IntoIterator};

use crate::naming::JoinedNames;
use crate::time::Length;
use crate::vocabulary::Term;

#[derive(Clone, Debug, Display, From, PartialEq, Eq, PartialOrd, Ord)]
#[from(&str)]
pub(crate) struct Group(String);

#[derive(Clone, Debug)]
pub(crate) struct TimedCall {
    pub names: JoinedNames,
    pub awake: Length,
}

#[derive(Debug, From, IntoIterator)]
pub(crate) struct TimedCalls(Vec<TimedCall>);

pub(crate) struct Groups(BTreeSet<Group>);

impl From<&JoinedNames> for Group {
    fn from(names: &JoinedNames) -> Self {
        let slow: BTreeSet<&str> = names
            .names()
            .filter(|name| !name.is_quick())
            .map(Term::into)
            .collect();
        if slow.is_empty() {
            Self::from("(quick)")
        } else {
            Self(slow.into_iter().collect::<Vec<_>>().join(" + "))
        }
    }
}

impl From<TimedCalls> for Groups {
    fn from(calls: TimedCalls) -> Self {
        let mut totals: BTreeMap<Group, Length> = BTreeMap::new();
        for call in calls {
            let total = totals.entry(Group::from(&call.names)).or_default();
            *total = total.plus(call.awake);
        }
        let mut slowest: Vec<(Group, Length)> = totals.into_iter().collect();
        slowest.sort_by_key(|(_, total)| Reverse(*total));
        Self(
            slowest
                .into_iter()
                .take(250)
                .map(|(group, _)| group)
                .collect(),
        )
    }
}

impl Groups {
    pub(crate) fn of(&self, names: &JoinedNames) -> Group {
        let group = Group::from(names);
        if self.0.contains(&group) {
            group
        } else {
            Group::from("(other)")
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn groups_by_slow_commands_and_keeps_the_most_expensive() {
        let call = |names: String, milliseconds: i64| TimedCall {
            names: names.into(),
            awake: milliseconds.into(),
        };
        let rare = (0_i32..250_i32).map(|n| call(format!("tool{n}"), 1));
        let common = [
            call("pytest | tail".to_owned(), 50),
            call("cat | pytest | grep".to_owned(), 50),
            call(String::new(), 9),
        ];
        let groups = Groups::from(TimedCalls(rare.chain(common).collect()));
        assert_eq!(groups.of(&"pytest | head".into()), "pytest".into());
        assert_eq!(groups.of(&"ls | git status".into()), "(quick)".into());
        assert_eq!(
            groups.of(&"git push | pytest | git push".into()),
            "(other)".into()
        );
        assert_eq!(groups.0.len(), 250);
    }
}
