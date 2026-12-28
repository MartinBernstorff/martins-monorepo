pub mod dashboard;
pub mod groups;
pub mod loki;
pub mod names;
pub mod report;
pub mod run;
pub mod sleep;
pub mod store;
pub mod t3;
pub mod timeline;
pub mod transcript;

/// Milliseconds since the Unix epoch, or a duration in milliseconds.
pub type Ms = i64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub struct Interval {
    pub start: Ms,
    pub end: Ms,
}

impl Interval {
    pub fn overlap(self, other: Interval) -> Ms {
        (self.end.min(other.end) - self.start.max(other.start)).max(0)
    }
}

pub fn overlap_with_all(interval: Interval, others: &[Interval]) -> Ms {
    others.iter().map(|other| interval.overlap(*other)).sum()
}
