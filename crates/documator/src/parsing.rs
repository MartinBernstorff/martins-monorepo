use derive_more::IntoIterator;
use thiserror::Error;

use crate::fence::{CodeSpan, Fence};
use crate::text::{Enclosed, Markdown, Text, is_bracket_free};
use crate::variables::{Command, Declaration, DeclarationWithoutValue};
use crate::vault::Reference;

#[derive(Debug, Error, PartialEq, Eq)]
pub(crate) enum StructuralError {
    #[error("more than one command line in a single block")]
    MultipleCommands,
    #[error("a command line alongside other content")]
    CommandWithOtherContent,
    #[error("fenced block is never closed")]
    UnterminatedFence,
    #[error(transparent)]
    DeclarationWithoutValue(#[from] DeclarationWithoutValue),
}

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum Block {
    Passthrough(Markdown),
    Executable {
        source: Markdown,
        command: Command,
    },
    Declaration {
        source: Markdown,
        declaration: Declaration,
    },
    Span {
        source: Markdown,
        command: Command,
    },
    Transclusion(Reference),
    Link {
        source: Markdown,
        reference: Reference,
    },
    Invalid {
        source: Markdown,
        reason: StructuralError,
    },
}

#[derive(Debug, Default, PartialEq, Eq, IntoIterator)]
pub(crate) struct Blocks(Vec<Block>);

impl Blocks {
    fn push(&mut self, block: Block) {
        match (self.0.last_mut(), block) {
            (_, Block::Passthrough(text)) if text.is_empty() => {}
            (Some(Block::Passthrough(previous)), Block::Passthrough(text)) => {
                previous.append(&text);
            }
            (_, other) => self.0.push(other),
        }
    }

    fn push_text(&mut self, text: Text<'_>) {
        self.push(Block::Passthrough(Markdown::from(text)));
    }
}

pub(crate) fn parse(source: Text<'_>) -> Blocks {
    let mut blocks = Blocks::default();
    let mut prose = source;
    let mut remaining = source;
    while let Some(cut) = remaining.first_line() {
        let Some(fence) = Fence::opened_by(cut.before) else {
            remaining = cut.after;
            continue;
        };
        split_prose(prose.until(remaining), &mut blocks);
        let after = after_fence(fence, cut.after);
        let fenced = remaining.until(after.unwrap_or_default());
        blocks.push(if after.is_some() {
            classify(fenced)
        } else {
            Block::Invalid {
                source: Markdown::from(fenced),
                reason: StructuralError::UnterminatedFence,
            }
        });
        prose = after.unwrap_or_default();
        remaining = prose;
    }
    split_prose(prose, &mut blocks);
    blocks
}

fn after_fence<'source>(fence: Fence<'_>, opened: Text<'source>) -> Option<Text<'source>> {
    let mut remaining = opened;
    while let Some(cut) = remaining.first_line() {
        remaining = cut.after;
        if fence.is_closed_by(cut.before) {
            return Some(remaining);
        }
    }
    None
}

fn split_prose(prose: Text<'_>, blocks: &mut Blocks) {
    let mut unquoted = prose;
    let mut remaining = prose;
    while !remaining.is_empty() {
        if let Some(span) = CodeSpan::opening(remaining) {
            split_embeds(unquoted.until(remaining), split_links, blocks);
            quote_span(span, blocks);
            unquoted = span.after;
            remaining = span.after;
        } else {
            remaining = after_token(remaining);
        }
    }
    split_embeds(unquoted, split_links, blocks);
}

fn after_token(text: Text<'_>) -> Text<'_> {
    let ticks = CodeSpan::leading_ticks(text);
    if ticks.is_empty() {
        let raw: &str = text.into();
        raw.find('`')
            .and_then(|next| raw.split_at_checked(next))
            .map_or_default(|(_, after)| Text::from(after))
    } else {
        text.after(ticks).map_or_default(|cut| cut.after)
    }
}

fn quote_span(span: CodeSpan<'_>, blocks: &mut Blocks) {
    if let Some(command) = spanned_command(span.content) {
        blocks.push(Block::Span {
            source: Markdown::from(span.source),
            command,
        });
    } else if span.content.as_ref().starts_with("!!") {
        let unescaped = span.source.as_ref().replacen('!', "", 1);
        split_embeds(Text::from(unescaped.as_str()), quote_links, blocks);
    } else {
        split_embeds(span.source, quote_links, blocks);
    }
}

fn spanned_command(content: Text<'_>) -> Option<Command> {
    content
        .as_ref()
        .strip_prefix('!')
        .filter(|rest| !rest.starts_with('!') && !rest.starts_with("[["))
        .map(str::trim)
        .filter(|command| !command.is_empty())
        .map(Command::from)
}

fn split_embeds(prose: Text<'_>, split_rest: impl Fn(Text<'_>, &mut Blocks), blocks: &mut Blocks) {
    let mut remaining = prose;
    while let Some(Enclosed {
        before,
        inner,
        after,
    }) = remaining.enclosed("![[".into(), "]]".into(), is_bracket_free)
    {
        split_rest(before, blocks);
        blocks.push(Block::Transclusion(Reference::from(inner)));
        remaining = after;
    }
    split_rest(remaining, blocks);
}

fn quote_links(prose: Text<'_>, blocks: &mut Blocks) {
    blocks.push_text(prose);
}

fn split_links(prose: Text<'_>, blocks: &mut Blocks) {
    let mut remaining = prose;
    while let Some(Enclosed {
        before,
        inner,
        after,
    }) = remaining.enclosed("[[".into(), "]]".into(), is_bracket_free)
    {
        blocks.push_text(before);
        blocks.push(Block::Link {
            source: Markdown::from(format!("[[{inner}]]")),
            reference: Reference::from(inner),
        });
        remaining = after;
    }
    blocks.push_text(remaining);
}

fn is_command(line: Text<'_>) -> bool {
    line.as_ref().starts_with('!') && !line.as_ref().starts_with("!!")
}

fn classify(fenced: Text<'_>) -> Block {
    let content = || {
        let count = fenced.lines().count();
        fenced.lines().take(count.saturating_sub(1)).skip(1)
    };
    let mut commands = content().filter(|line| is_command(*line));
    let source = Markdown::from(fenced);
    let Some(command) = commands.next() else {
        return Block::Passthrough(unescaped(fenced));
    };
    if commands.next().is_some() {
        return Block::Invalid {
            source,
            reason: StructuralError::MultipleCommands,
        };
    }
    if content().filter(|line| !line.is_blank()).count() > 1 {
        return Block::Invalid {
            source,
            reason: StructuralError::CommandWithOtherContent,
        };
    }
    let written = Command::from(command.as_ref().trim_start_matches('!').trim());
    match Declaration::parse(&written) {
        Ok(Some(declaration)) => Block::Declaration {
            source,
            declaration,
        },
        Ok(None) => Block::Executable {
            source,
            command: written,
        },
        Err(reason) => Block::Invalid {
            source,
            reason: StructuralError::from(reason),
        },
    }
}

fn unescaped(fenced: Text<'_>) -> Markdown {
    let mut unescaped = Markdown::default();
    for line in fenced.lines() {
        let escaped = line.as_ref().starts_with("!!");
        let shown = line.as_ref().strip_prefix('!').filter(|_| escaped);
        unescaped.push(shown.map_or(line, Text::from));
    }
    unescaped
}

#[cfg(test)]
mod tests {
    use super::{Block, Blocks, StructuralError, parse};
    use crate::text::Text;
    use crate::variables::{Declaration, DeclarationWithoutValue};
    use crate::vault::Reference;

    fn assert_parsed(source: Text<'_>, expected: impl IntoIterator<Item = Block>) {
        assert_eq!(parse(source), Blocks(expected.into_iter().collect()));
    }

    fn assert_prose(source: Text<'_>, expected: Text<'_>) {
        assert_parsed(source, [Block::Passthrough(expected.into())]);
    }

    fn assert_invalid(source: Text<'_>, reason: StructuralError) {
        assert_parsed(
            source,
            [Block::Invalid {
                source: source.into(),
                reason,
            }],
        );
    }

    #[test]
    fn prose_and_code_without_commands_pass_through() {
        assert_prose("plain\n".into(), "plain\n".into());
        assert_prose("```sh\nls\n```\n".into(), "```sh\nls\n```\n".into());
        assert_parsed("".into(), []);
    }

    #[test]
    fn a_fenced_command_is_executable() {
        assert_parsed(
            "before\n```\n!ls -l\n```\nafter\n".into(),
            [
                Block::Passthrough("before\n".into()),
                Block::Executable {
                    source: "```\n!ls -l\n```\n".into(),
                    command: "ls -l".into(),
                },
                Block::Passthrough("after\n".into()),
            ],
        );
    }

    #[test]
    fn a_command_in_a_code_span_is_executable() {
        assert_parsed(
            "at `!date`".into(),
            [
                Block::Passthrough("at ".into()),
                Block::Span {
                    source: "`!date`".into(),
                    command: "date".into(),
                },
            ],
        );
    }

    #[test]
    fn a_doubled_mark_escapes_a_command() {
        assert_prose("`!!date`".into(), "`!date`".into());
        assert_prose("```\n!!date\n```\n".into(), "```\n!date\n```\n".into());
    }

    #[test]
    fn a_fenced_variable_is_a_declaration() {
        let source = "```\n!var name = value\n```\n";
        let declaration = Declaration::parse(&"var name = value".into())
            .unwrap()
            .unwrap();
        assert_parsed(
            source.into(),
            [Block::Declaration {
                source: source.into(),
                declaration,
            }],
        );
    }

    #[test]
    fn a_malformed_block_is_invalid() {
        assert_invalid(
            "```\n!ls\n!pwd\n```\n".into(),
            StructuralError::MultipleCommands,
        );
        assert_invalid(
            "```\n!ls\nprose\n```\n".into(),
            StructuralError::CommandWithOtherContent,
        );
        assert_invalid("```\n!ls\n".into(), StructuralError::UnterminatedFence);
        assert_invalid(
            "```\n!var name =\n```\n".into(),
            StructuralError::DeclarationWithoutValue(DeclarationWithoutValue),
        );
    }

    #[test]
    fn links_and_embeds_are_told_apart() {
        assert_parsed(
            "[[Plan|the plan]]![[Spec#Goal]]".into(),
            [
                Block::Link {
                    source: "[[Plan|the plan]]".into(),
                    reference: Reference::from(Text::from("Plan|the plan")),
                },
                Block::Transclusion(Reference::from(Text::from("Spec#Goal"))),
            ],
        );
    }

    #[test]
    fn a_link_in_code_is_quoted() {
        assert_prose("`[[Plan]]`".into(), "`[[Plan]]`".into());
        assert_prose("```\n[[Plan]]\n```\n".into(), "```\n[[Plan]]\n```\n".into());
    }
}
