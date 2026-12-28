use derive_more::IntoIterator;

use crate::shell::CommandText;
use crate::vocabulary::Term;

struct Terminator(String);

#[derive(IntoIterator)]
struct Terminators(Vec<Terminator>);

impl From<Term<'_>> for Terminators {
    fn from(line: Term<'_>) -> Self {
        let mut found = Vec::new();
        let mut rest = line.as_ref();
        while let Some((_, after)) = rest.split_once("<<") {
            if let Some(here_string) = after.strip_prefix('<') {
                rest = here_string;
                continue;
            }
            rest = after;
            let word: String = after
                .trim_start_matches('-')
                .trim_start()
                .trim_start_matches(['\'', '"', '\\'])
                .chars()
                .take_while(|letter| letter.is_alphanumeric() || *letter == '_')
                .collect();
            if word.starts_with(|first: char| first.is_alphabetic() || first == '_') {
                found.push(Terminator(word));
            }
        }
        Self(found)
    }
}

impl Terminator {
    fn remainder<'text>(&self, line: Term<'text>) -> Option<Term<'text>> {
        let rest = <&str>::from(line)
            .trim_start()
            .strip_prefix(self.0.as_str())
            .filter(|rest| rest.trim_end().is_empty() || rest.starts_with([')', '"', '\'', ';']))?;
        Some(Term::from(rest))
    }
}

pub(crate) fn without_heredocs(command: &CommandText) -> CommandText {
    let mut kept = String::new();
    let mut lines = command.as_ref().split('\n');
    while let Some(line) = lines.next() {
        kept.push_str(line);
        kept.push('\n');
        for terminator in Terminators::from(Term::from(line)) {
            let remainder = lines
                .by_ref()
                .find_map(|body| terminator.remainder(Term::from(body)));
            if let Some(rest) = remainder
                && !rest.as_ref().trim().is_empty()
            {
                kept.push_str(rest.as_ref());
                kept.push('\n');
            }
        }
    }
    CommandText::from(kept)
}
