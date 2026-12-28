use crate::path::SkillName;
use crate::text::{Cut, Markdown, Text};

#[derive(Clone, Copy, Debug)]
pub(crate) struct Partition<'source> {
    pub preamble: Text<'source>,
    pub declared: Text<'source>,
    pub body: Text<'source>,
}

pub(crate) fn partition(source: Text<'_>) -> Partition<'_> {
    delimited(source).unwrap_or_else(|| Partition {
        preamble: Text::default(),
        declared: Text::default(),
        body: source,
    })
}

fn delimited(source: Text<'_>) -> Option<Partition<'_>> {
    let Cut {
        before: delimiter,
        after: opened,
    } = source.first_line()?;
    if !is_delimiter(delimiter) || !delimiter.as_ref().ends_with('\n') {
        return None;
    }
    let mut remaining = opened;
    while let Some(cut) = remaining.first_line() {
        if is_delimiter(cut.before) {
            return Some(Partition {
                preamble: source.until(cut.after),
                declared: opened.until(remaining),
                body: cut.after,
            });
        }
        remaining = cut.after;
    }
    None
}

fn is_delimiter(line: Text<'_>) -> bool {
    let raw = line.as_ref();
    raw.strip_suffix('\n')
        .unwrap_or(raw)
        .trim_end_matches([' ', '\t'])
        == "---"
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct DeclaredLine(String);

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Declared(Vec<DeclaredLine>);

impl From<Text<'_>> for Declared {
    fn from(lines: Text<'_>) -> Self {
        Self(
            lines
                .as_ref()
                .lines()
                .map(|line| DeclaredLine(line.to_owned()))
                .collect(),
        )
    }
}

impl Declared {
    pub(crate) fn has_name(&self) -> bool {
        self.values_of("name".into()).next().is_some()
    }

    pub(crate) fn has_empty_description(&self) -> bool {
        self.values_of("description".into()).any(is_empty_value)
    }

    fn has_description(&self) -> bool {
        self.values_of("description".into()).next().is_some()
    }

    fn values_of<'lines>(&'lines self, key: Text<'lines>) -> impl Iterator<Item = Text<'lines>> {
        self.0.iter().filter_map(move |line| {
            line.0
                .strip_prefix(key.as_ref())?
                .trim_start_matches([' ', '\t'])
                .strip_prefix(':')
                .map(Text::from)
        })
    }
}

fn is_empty_value(value: Text<'_>) -> bool {
    let blanks = [' ', '\t'];
    let written = value.as_ref().trim_matches(blanks);
    written.is_empty()
        || ['\'', '"'].into_iter().any(|quote| {
            written
                .strip_prefix(quote)
                .and_then(|opened| opened.strip_suffix(quote))
                .is_some_and(|quoted| quoted.trim_matches(blanks).is_empty())
        })
}

pub(crate) fn compose(name: &SkillName, declared: &Declared, body: &Markdown) -> Markdown {
    let described = if declared.has_description() {
        String::new()
    } else {
        format!("description: {name}\n")
    };
    let lines = declared
        .0
        .iter()
        .flat_map(|line| [line.0.as_str(), "\n"])
        .collect::<String>();
    Markdown::from(format!("---\nname: {name}\n{described}{lines}---\n{body}"))
}
