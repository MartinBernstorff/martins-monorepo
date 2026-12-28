use core::ops::Range;

use thiserror::Error;

use crate::fence::Fence;
use crate::frontmatter::partition;
use crate::heading::HeadingText;
use crate::target::{HeadingList, Target};
use crate::text::{Markdown, Text};

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct LineIndex(usize);

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct HeadingLevel(usize);

#[derive(Clone, Copy, Debug)]
struct Numbered<'source> {
    line: Text<'source>,
    at: LineIndex,
}

#[derive(Clone, Debug)]
struct Heading {
    level: HeadingLevel,
    text: HeadingText,
    at: LineIndex,
}

#[derive(Default)]
struct Headings(Vec<Heading>);

#[derive(Default)]
struct Dividers(Vec<LineIndex>);

struct Body<'source> {
    text: Text<'source>,
    headings: Headings,
    dividers: Dividers,
}

#[derive(Clone, Copy)]
struct Extent {
    start: LineIndex,
    end: LineIndex,
    depth: HeadingLevel,
}

impl Extent {
    const fn lines(self) -> Range<LineIndex> {
        self.start..self.end
    }
}

#[derive(Debug, Error, PartialEq, Eq)]
pub(crate) enum SectionError {
    #[error("no section \"{wanted}\" {} {searched}; it has {available}", if searched.is_whole() { "in" } else { "under" })]
    Missing {
        searched: Target,
        wanted: HeadingText,
        available: HeadingList,
    },
    #[error("section {0} matches more than one heading")]
    Ambiguous(Target),
}

pub(crate) fn section(source: Text<'_>, target: &Target) -> Result<Markdown, SectionError> {
    let body = Body::scan(partition(source).body);
    let extent = body.reach(target)?;
    Ok(trimmed(&body.kept(extent)))
}

pub(crate) fn emitted(source: Text<'_>) -> Markdown {
    let body = Body::scan(source);
    let kept = body.kept(body.whole());
    if kept.as_ref().len() == source.as_ref().len() {
        kept
    } else {
        trimmed(&kept)
    }
}

fn trimmed(kept: &Markdown) -> Markdown {
    let mut text: &str = kept.as_ref();
    while let Some(last) = text
        .split_inclusive('\n')
        .next_back()
        .filter(|line| line.trim().is_empty())
    {
        text = text.strip_suffix(last).unwrap_or_default();
    }
    Markdown::from(format!("{}\n", text.trim_end_matches(['\r', '\n'])))
}

impl<'source> Body<'source> {
    fn scan(text: Text<'source>) -> Self {
        let mut headings = Headings::default();
        let mut dividers = Dividers::default();
        let mut fence: Option<Fence<'_>> = None;
        let mut above: Option<Numbered<'_>> = None;
        for numbered in numbered(text) {
            if let Some(open) = fence {
                fence = Some(open).filter(|opened| !opened.is_closed_by(numbered.line));
                above = None;
                continue;
            }
            fence = Fence::opened_by(numbered.line);
            if fence.is_some() {
                above = None;
                continue;
            }
            if let Some(heading) = atx_heading(numbered).or_else(|| underlined(above?, numbered)) {
                headings.0.push(heading);
            } else {
                dividers
                    .0
                    .extend(is_divider(numbered.line).then_some(numbered.at));
            }
            above = Some(numbered);
        }
        Self {
            text,
            headings,
            dividers,
        }
    }

    fn whole(&self) -> Extent {
        Extent {
            start: LineIndex(0),
            end: LineIndex(self.text.lines().count()),
            depth: HeadingLevel(0),
        }
    }

    fn reach(&self, target: &Target) -> Result<Extent, SectionError> {
        let mut extent = self.whole();
        let mut searched = target.whole_note();
        for wanted in target.path() {
            let mut matches = self
                .nested(extent)
                .filter(|heading| heading.text == *wanted);
            let Some(found) = matches.next() else {
                return Err(SectionError::Missing {
                    searched,
                    wanted: wanted.clone(),
                    available: self
                        .nested(extent)
                        .map(|heading| heading.text.clone())
                        .collect(),
                });
            };
            if matches.next().is_some() {
                return Err(SectionError::Ambiguous(
                    searched.into_section(wanted.clone()),
                ));
            }
            extent = Extent {
                start: found.at,
                end: self.end_of(found, extent),
                depth: found.level,
            };
            searched = searched.into_section(found.text.clone());
        }
        Ok(extent)
    }

    fn nested(&self, extent: Extent) -> impl Iterator<Item = &Heading> {
        self.headings.0.iter().filter(move |heading| {
            extent.lines().contains(&heading.at) && heading.level > extent.depth
        })
    }

    fn end_of(&self, found: &Heading, within: Extent) -> LineIndex {
        self.headings
            .0
            .iter()
            .skip_while(|heading| heading.at <= found.at)
            .take_while(|heading| heading.at < within.end)
            .find(|heading| heading.level <= found.level)
            .map_or(within.end, |heading| heading.at)
    }

    fn kept(&self, extent: Extent) -> Markdown {
        let dropped = self
            .nested(extent)
            .filter(|heading| heading.text.is_marked())
            .map(|heading| heading.at..self.end_of_scratch(heading, extent))
            .collect::<Vec<Range<LineIndex>>>();
        let mut kept = Markdown::default();
        for numbered in numbered(self.text) {
            if extent.lines().contains(&numbered.at)
                && !dropped.iter().any(|span| span.contains(&numbered.at))
            {
                kept.push(numbered.line);
            }
        }
        kept
    }

    fn end_of_scratch(&self, scratch: &Heading, within: Extent) -> LineIndex {
        let end = self.end_of(scratch, within);
        let Some(divider) = self
            .dividers
            .0
            .iter()
            .find(|at| scratch.at < **at && **at < end)
        else {
            return end;
        };
        numbered(self.text)
            .find(|numbered| {
                *divider < numbered.at && numbered.at < end && !numbered.line.is_blank()
            })
            .map_or(end, |numbered| numbered.at)
    }
}

fn numbered(text: Text<'_>) -> impl Iterator<Item = Numbered<'_>> {
    text.lines().enumerate().map(|(at, line)| Numbered {
        line,
        at: LineIndex(at),
    })
}

fn atx_heading(numbered: Numbered<'_>) -> Option<Heading> {
    let line = numbered.line.as_ref().trim();
    let text = line.trim_start_matches('#');
    let level = line.len().saturating_sub(text.len());
    let is_heading = (1..=6).contains(&level) && (text.is_empty() || text.starts_with([' ', '\t']));
    is_heading.then(|| Heading {
        level: HeadingLevel(level),
        text: closed(Text::from(text)),
        at: numbered.at,
    })
}

fn underlined(above: Numbered<'_>, rule: Numbered<'_>) -> Option<Heading> {
    let mark = rule.line.as_ref().trim();
    let level = if !mark.is_empty() && mark.chars().all(|character| character == '=') {
        HeadingLevel(1)
    } else if !mark.is_empty() && mark.chars().all(|character| character == '-') {
        HeadingLevel(2)
    } else {
        return None;
    };
    if above.line.is_blank() || atx_heading(above).is_some() {
        return None;
    }
    Some(Heading {
        level,
        text: closed(above.line),
        at: above.at,
    })
}

fn is_divider(line: Text<'_>) -> bool {
    let rule = line.as_ref().trim();
    rule.len() >= 3 && rule.chars().all(|character| character == '-')
}

fn closed(written: Text<'_>) -> HeadingText {
    let text = written.as_ref().trim();
    let opened = text.trim_end_matches('#');
    let is_closed = opened.len() < text.len() && opened.ends_with([' ', '\t']);
    HeadingText::from(Text::from(if is_closed { opened } else { text }))
}

#[cfg(test)]
mod tests {
    use super::{SectionError, emitted, section};
    use crate::heading::HeadingText;
    use crate::path::{NotePath, RelativePath};
    use crate::target::Target;
    use crate::text::{Markdown, Text};

    fn assert_emitted(source: Text<'_>, expected: Text<'_>) {
        assert_eq!(emitted(source), Markdown::from(expected), "in {source}");
    }

    fn note() -> Target {
        Target::whole(NotePath::from(RelativePath::default()))
    }

    fn under(target: Target, heading: Text<'_>) -> Target {
        target.into_section(HeadingText::from(heading))
    }

    #[test]
    fn a_note_without_scratch_is_emitted_untouched() {
        assert_emitted("# Plan\n\nbody\n\n\n".into(), "# Plan\n\nbody\n\n\n".into());
    }

    #[test]
    fn scratch_runs_to_the_next_heading_at_its_level() {
        assert_emitted(
            "# Plan\n## _Notes\nidea\n### Deeper\nidea\n## Next\nbody\n".into(),
            "# Plan\n## Next\nbody\n".into(),
        );
    }

    #[test]
    fn a_divider_closes_scratch() {
        assert_emitted(
            "# Plan\n## _Notes\nidea\n\n---\n\nbody\n".into(),
            "# Plan\nbody\n".into(),
        );
    }

    #[test]
    fn an_underline_names_a_section_instead_of_closing_one() {
        assert_emitted(
            "# _Notes\nDeeper\n---\nidea\n# Next\n".into(),
            "# Next\n".into(),
        );
    }

    #[test]
    fn a_heading_inside_a_fence_is_code() {
        let source = "```\n# _Notes\n```\nbody\n";
        assert_emitted(source.into(), source.into());
    }

    #[test]
    fn a_section_is_found_by_its_path() {
        let source = "# One\n## Steps\nfirst\n# Two\n## Steps\nsecond\n";
        let target = under(under(note(), "two".into()), "steps".into());
        assert_eq!(
            section(source.into(), &target),
            Ok("## Steps\nsecond\n".into())
        );
    }

    #[test]
    fn a_heading_that_appears_twice_is_ambiguous() {
        let target = under(note(), "Steps".into());
        assert_eq!(
            section("# Steps\n# Steps\n".into(), &target),
            Err(SectionError::Ambiguous(target))
        );
    }

    #[test]
    fn a_missing_section_is_reported_with_what_is_there() {
        let error = section("# One\n# Two\n".into(), &under(note(), "Three".into())).unwrap_err();
        assert!(error.to_string().ends_with("it has One, Two"), "{error}");
    }

    #[test]
    fn scratch_is_lent_only_when_asked_for_by_name() {
        let source = "# Plan\nbody\n## _Notes\nidea\n";
        assert_eq!(
            section(source.into(), &under(note(), "Plan".into())),
            Ok("# Plan\nbody\n".into())
        );
        assert_eq!(
            section(source.into(), &under(note(), "_Notes".into())),
            Ok("## _Notes\nidea\n".into())
        );
    }
}
