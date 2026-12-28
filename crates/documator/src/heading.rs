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

#[cfg(test)]
mod tests {
    use super::HeadingText;
    use crate::text::Text;

    fn heading(written: Text<'_>) -> HeadingText {
        HeadingText::from(written)
    }

    #[test]
    fn headings_that_read_the_same_are_equal() {
        for written in [
            "  open   questions ",
            "OPEN QUESTIONS",
            "**Open** `questions`",
            "[[Open]] questions",
            "[[notes/open|Open]] questions",
            "[Open](https://example.com) questions",
            "![Open](open.png) questions",
        ] {
            assert_eq!(heading(written.into()), heading("Open questions".into()));
        }
    }

    #[test]
    fn headings_that_read_differently_are_not_equal() {
        assert_ne!(heading("Open".into()), heading("Open questions".into()));
        assert_ne!(heading("[Open".into()), heading("Open".into()));
    }

    #[test]
    fn a_leading_character_marks_scratch_and_block_references() {
        assert!(heading("_Notes".into()).is_marked());
        assert!(!heading("`_private`".into()).is_marked());
        assert!(heading("^block".into()).is_block_reference());
        assert!(!heading("Notes".into()).is_block_reference());
        assert!(heading("  ".into()).is_empty());
    }
}
