use derive_more::{AsRef, Display, From, Into};

#[derive(AsRef, Clone, Debug, Default, Display, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct Markdown(String);

impl Markdown {
    pub(crate) fn text(&self) -> Text<'_> {
        Text(&self.0)
    }

    pub(crate) fn push(&mut self, text: Text<'_>) {
        self.0.push_str(text.0);
    }

    pub(crate) fn append(&mut self, other: &Self) {
        self.0.push_str(&other.0);
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

impl From<Text<'_>> for Markdown {
    fn from(text: Text<'_>) -> Self {
        Self(text.0.to_owned())
    }
}

pub(crate) fn with_unix_newlines(raw: Markdown) -> Markdown {
    if raw.0.contains('\r') {
        Markdown(raw.0.replace("\r\n", "\n").replace('\r', "\n"))
    } else {
        raw
    }
}

#[derive(AsRef, Clone, Copy, Debug, Default, Display, From, Into, PartialEq, Eq)]
#[as_ref(str)]
pub(crate) struct Text<'source>(&'source str);

#[derive(Clone, Copy, Debug)]
pub(crate) struct Cut<'source> {
    pub before: Text<'source>,
    pub after: Text<'source>,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct Enclosed<'source> {
    pub before: Text<'source>,
    pub inner: Text<'source>,
    pub after: Text<'source>,
}

impl<'source> Text<'source> {
    pub(crate) const fn is_empty(self) -> bool {
        self.0.is_empty()
    }

    pub(crate) fn is_blank(self) -> bool {
        self.0.trim().is_empty()
    }

    pub(crate) fn lines(self) -> impl Iterator<Item = Self> {
        self.0.split_inclusive('\n').map(Self)
    }

    pub(crate) fn first_line(self) -> Option<Cut<'source>> {
        let line = self.lines().next()?;
        self.after(line)
    }

    pub(crate) fn after(self, prefix: Self) -> Option<Cut<'source>> {
        self.0.split_at_checked(prefix.0.len()).map(Cut::from)
    }

    pub(crate) fn until(self, rest: Self) -> Self {
        self.0
            .split_at_checked(self.0.len().saturating_sub(rest.0.len()))
            .map_or(self, |(before, _)| Self(before))
    }

    pub(crate) fn enclosed(
        self,
        opening: Text<'_>,
        closing: Text<'_>,
        accepts: impl Fn(Text<'_>) -> bool,
    ) -> Option<Enclosed<'source>> {
        let mut remaining = self.0;
        loop {
            let candidate = remaining.split_at_checked(remaining.find(opening.0)?)?.1;
            let opened = candidate.strip_prefix(opening.0)?;
            let (inner, after) = opened.split_once(closing.0)?;
            if accepts(Text(inner)) {
                return Some(Enclosed {
                    before: self.until(Text(candidate)),
                    inner: Self(inner),
                    after: Self(after),
                });
            }
            remaining = candidate.strip_prefix(|_: char| true)?;
        }
    }
}

impl<'source> From<(&'source str, &'source str)> for Cut<'source> {
    fn from((before, after): (&'source str, &'source str)) -> Self {
        Self {
            before: Text(before),
            after: Text(after),
        }
    }
}

pub(crate) fn is_bracket_free(text: Text<'_>) -> bool {
    !text.0.contains(['[', ']', '\n'])
}
