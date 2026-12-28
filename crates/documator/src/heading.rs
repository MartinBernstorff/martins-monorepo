use derive_more::{AsRef, Display};

use crate::text::{Enclosed, Text, is_bracket_free};

#[derive(AsRef, Clone, Debug, Display)]
#[as_ref(str)]
pub(crate) struct HeadingText(String);

#[derive(Debug, PartialEq, Eq)]
struct HeadingKey(String);

impl HeadingText {
    pub(crate) fn is_marked(&self) -> bool {
        self.0.starts_with('_')
    }

    pub(crate) fn is_block_reference(&self) -> bool {
        self.0.starts_with('^')
    }

    pub(crate) const fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    fn key(&self) -> HeadingKey {
        let unlinked = unlinked(unwikilinked(Text::from(self.0.as_str())).text());
        let words = unlinked
            .0
            .replace(['*', '_', '~', '`'], "")
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        HeadingKey(
            words
                .chars()
                .flat_map(char::to_uppercase)
                .flat_map(char::to_lowercase)
                .collect(),
        )
    }
}

impl From<Text<'_>> for HeadingText {
    fn from(text: Text<'_>) -> Self {
        Self(text.as_ref().trim().to_owned())
    }
}

impl PartialEq for HeadingText {
    fn eq(&self, other: &Self) -> bool {
        self.key() == other.key()
    }
}

impl Eq for HeadingText {}

struct Plain(String);

impl Plain {
    fn text(&self) -> Text<'_> {
        Text::from(self.0.as_str())
    }
}

fn unwikilinked(text: Text<'_>) -> Plain {
    let mut plain = String::new();
    let mut remaining = text;
    while let Some(Enclosed {
        before,
        inner,
        after,
    }) = remaining.enclosed("[[".into(), "]]".into(), is_bracket_free)
    {
        let shown = inner
            .as_ref()
            .split_once('|')
            .map_or_else(|| inner.as_ref(), |(_, alias)| alias);
        plain.push_str(before.as_ref());
        plain.push_str(shown);
        remaining = after;
    }
    plain.push_str(remaining.as_ref());
    Plain(plain)
}

fn unlinked(text: Text<'_>) -> Plain {
    let mut plain = String::new();
    let mut remaining = text;
    while let Some(link) = remaining.enclosed("[".into(), "](".into(), is_bracket_free) {
        let linked: &str = link.after.into();
        let target = linked
            .split_once(')')
            .filter(|(target, _)| !target.contains('('));
        if let Some((_, after)) = target {
            let before = link.before.as_ref();
            plain.push_str(before.strip_suffix('!').unwrap_or(before));
            plain.push_str(link.inner.as_ref());
            remaining = Text::from(after);
        } else {
            plain.push_str(remaining.until(link.after).as_ref());
            remaining = link.after;
        }
    }
    plain.push_str(remaining.as_ref());
    Plain(plain)
}
