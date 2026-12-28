use core::fmt::{Display, Formatter, Result as FormatResult};
use core::str::FromStr;
use core::time::Duration;

use derive_more::{Display as DeriveDisplay, From, Into, IntoIterator};
use jiff::{Error as TimeError, Timestamp};

#[derive(Clone, Copy, Debug, Default, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct Moment(i64);

#[derive(Clone, Copy, Debug, Default, From, Into, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct Length(i64);

#[derive(Clone, Copy, Debug, DeriveDisplay)]
pub(crate) struct Ratio(f64);

impl Moment {
    pub(crate) fn now() -> Self {
        Self::from(Timestamp::now())
    }

    pub(crate) const fn plus(self, length: Length) -> Self {
        Self(self.0.saturating_add(length.0))
    }

    pub(crate) const fn minus(self, length: Length) -> Self {
        Self(self.0.saturating_sub(length.0))
    }

    pub(crate) const fn since(self, earlier: Self) -> Length {
        Length(self.0.saturating_sub(earlier.0))
    }
}

impl From<Timestamp> for Moment {
    fn from(timestamp: Timestamp) -> Self {
        Self(timestamp.as_millisecond())
    }
}

impl FromStr for Moment {
    type Err = TimeError;

    fn from_str(raw: &str) -> Result<Self, TimeError> {
        raw.parse::<Timestamp>().map(Self::from)
    }
}

impl Length {
    pub(crate) const fn of_seconds<const COUNT: i64>() -> Self {
        Self(COUNT.saturating_mul(1_000))
    }

    pub(crate) const fn of_minutes<const COUNT: i64>() -> Self {
        Self(COUNT.saturating_mul(60_000))
    }

    pub(crate) const fn of_hours<const COUNT: i64>() -> Self {
        Self(COUNT.saturating_mul(3_600_000))
    }

    pub(crate) const fn of_days<const COUNT: i64>() -> Self {
        Self(COUNT.saturating_mul(86_400_000))
    }

    pub(crate) const fn plus(self, other: Self) -> Self {
        Self(self.0.saturating_add(other.0))
    }

    pub(crate) const fn minus(self, other: Self) -> Self {
        Self(self.0.saturating_sub(other.0))
    }

    pub(crate) const fn difference(self, other: Self) -> Self {
        Self(self.minus(other).0.saturating_abs())
    }

    pub(crate) fn in_units_of(self, unit: Self) -> Ratio {
        let [length, whole] = [self, unit]
            .map(|part| Duration::from_millis(u64::try_from(part.0).unwrap_or_default()));
        Ratio(length.div_duration_f64(whole))
    }
}

impl Display for Length {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> FormatResult {
        write!(
            formatter,
            "{}.{:03}",
            self.0.div_euclid(1_000),
            self.0.rem_euclid(1_000)
        )
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Interval {
    pub start: Moment,
    pub end: Moment,
}

impl Interval {
    pub(crate) const fn length(self) -> Length {
        self.end.since(self.start)
    }

    pub(crate) fn is_empty(self) -> bool {
        self.end <= self.start
    }

    pub(crate) fn contains(self, other: Self) -> bool {
        self.start <= other.start && other.end <= self.end
    }

    pub(crate) fn overlaps(self, other: Self) -> bool {
        self.start < other.end && self.end > other.start
    }

    pub(crate) fn overlap(self, other: Self) -> Length {
        self.end
            .min(other.end)
            .since(self.start.max(other.start))
            .max(Length::default())
    }

    pub(crate) fn split_at_hours(self) -> impl Iterator<Item = Self> {
        let hour = Length::of_hours::<1>().0;
        let hours = self.start.0.div_euclid(hour)..=self.end.0.div_euclid(hour);
        hours.map(move |index| Self {
            start: self.start.max(Moment(index.saturating_mul(hour))),
            end: self
                .end
                .min(Moment(index.saturating_add(1).saturating_mul(hour))),
        })
    }
}

#[derive(Clone, Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[into_iterator(owned, ref)]
pub(crate) struct Intervals(Vec<Interval>);

impl Intervals {
    pub(crate) fn cover(&self, wanted: Interval) -> bool {
        self.0.iter().any(|known| known.contains(wanted))
    }

    pub(crate) fn overlap(&self, wanted: Interval) -> Length {
        self.0
            .iter()
            .map(|interval| wanted.overlap(*interval))
            .fold(Length::default(), Length::plus)
    }

    pub(crate) fn within(&self, wanted: Interval) -> impl Iterator<Item = Interval> {
        let first = self
            .0
            .partition_point(|interval| interval.end <= wanted.start);
        self.0
            .iter()
            .skip(first)
            .copied()
            .take_while(move |interval| interval.start < wanted.end)
    }
}

impl Extend<Interval> for Intervals {
    fn extend<Found>(&mut self, iter: Found)
    where
        Found: IntoIterator<Item = Interval>,
    {
        self.0.extend(iter);
    }
}
