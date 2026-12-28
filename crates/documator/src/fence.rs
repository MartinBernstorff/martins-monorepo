use crate::text::{Cut, Text};

#[derive(Clone, Copy, Debug)]
pub(crate) struct Fence<'source>(Text<'source>);

impl<'source> Fence<'source> {
    pub(crate) fn opened_by(line: Text<'source>) -> Option<Self> {
        ['`', '~']
            .into_iter()
            .map(|mark| leading_run(line, Mark(mark)))
            .find(|run| run.as_ref().len() >= 3)
            .filter(|_| !opens_with_a_command(line))
            .map(Self)
    }

    pub(crate) fn is_closed_by(self, line: Text<'_>) -> bool {
        let delimiter: &str = self.0.as_ref();
        let candidate = line.as_ref().trim_end();
        candidate.len() >= delimiter.len()
            && delimiter
                .chars()
                .next()
                .is_some_and(|mark| candidate.chars().all(|character| character == mark))
    }
}

#[derive(Clone, Copy)]
struct Mark(char);

fn leading_run(line: Text<'_>, mark: Mark) -> Text<'_> {
    let raw: &str = line.into();
    line.until(Text::from(raw.trim_start_matches(mark.0)))
}

fn opens_with_a_command(line: Text<'_>) -> bool {
    CodeSpan::opening(line).is_some_and(|span| span.content.as_ref().starts_with('!'))
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct CodeSpan<'source> {
    pub content: Text<'source>,
    pub source: Text<'source>,
    pub after: Text<'source>,
}

impl<'source> CodeSpan<'source> {
    pub(crate) fn opening(source: Text<'source>) -> Option<Self> {
        let delimiter = leading_run(source, Mark('`'));
        if delimiter.is_empty() {
            return None;
        }
        let Cut { after: opened, .. } = source.after(delimiter)?;
        let mut remaining = opened;
        loop {
            let raw: &str = remaining.into();
            let closer = raw
                .split_at_checked(raw.find('`')?)
                .map(|(_, closer)| Text::from(closer))?;
            let run = leading_run(closer, Mark('`'));
            let after = closer.after(run)?.after;
            if run == delimiter {
                let content = opened.until(closer);
                return (!content.as_ref().contains('\n')).then(|| Self {
                    content,
                    source: source.until(after),
                    after,
                });
            }
            remaining = after;
        }
    }

    pub(crate) fn leading_ticks(source: Text<'source>) -> Text<'source> {
        leading_run(source, Mark('`'))
    }
}
