use core::mem::take;
use core::str::Chars;

use derive_more::{AsRef, Display, From, IntoIterator};

use crate::heredoc::without_heredocs;

#[derive(AsRef, Clone, Debug, Default, Display, From, PartialEq, Eq)]
#[as_ref(str)]
#[from(String, &str)]
pub(crate) struct CommandText(String);

#[derive(AsRef, Debug, Default)]
#[as_ref(str)]
pub(crate) struct Word(String);

#[derive(AsRef, Debug, Default)]
#[as_ref([Word])]
pub(crate) struct Words(Vec<Word>);

#[derive(Debug, Default, IntoIterator)]
pub(crate) struct Commands(Vec<Words>);

#[derive(Debug)]
pub(crate) struct Unbalanced;

impl CommandText {
    pub(crate) fn commands(&self) -> Result<Commands, Unbalanced> {
        let text = without_heredocs(self);
        let mut parser = Parser {
            text: text.0.chars(),
            open_cases: OpenCases::default(),
            commands: Commands::default(),
        };
        parser.list(Scope::Everything)?;
        Ok(parser.commands)
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
struct Symbol(char);

#[derive(Clone, Copy)]
enum Brackets {
    Round,
    Curly,
}

impl Brackets {
    const fn opening(self) -> Symbol {
        Symbol(match self {
            Self::Round => '(',
            Self::Curly => '{',
        })
    }

    const fn closing(self) -> Symbol {
        Symbol(match self {
            Self::Round => ')',
            Self::Curly => '}',
        })
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Scope {
    Everything,
    Parentheses,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Role {
    #[default]
    Argument,
    RedirectTarget,
}

#[derive(Default)]
struct OpenCases(usize);

#[derive(Default)]
struct Draft {
    words: Words,
    word: Option<Word>,
    role: Role,
}

impl Draft {
    fn push(&mut self, symbol: Symbol) {
        self.word.get_or_insert_default().0.push(symbol.0);
    }

    fn start_word(&mut self) {
        let _: &mut Word = self.word.get_or_insert_default();
    }

    fn end_word(&mut self) {
        if let Some(word) = self.word.take()
            && take(&mut self.role) == Role::Argument
        {
            self.words.0.push(word);
        }
    }

    fn ends_with(&self, wanted: &Word) -> bool {
        self.words.0.last().is_some_and(|word| word.0 == wanted.0)
    }

    fn starts_with(&self, wanted: &Word) -> bool {
        self.words.0.first().is_some_and(|word| word.0 == wanted.0)
    }
}

struct Parser<'text> {
    text: Chars<'text>,
    open_cases: OpenCases,
    commands: Commands,
}

impl Parser<'_> {
    fn sees(&self, symbol: Symbol) -> bool {
        self.text.as_str().starts_with(symbol.0)
    }

    fn eat(&mut self, symbol: Symbol) -> bool {
        let is_found = self.sees(symbol);
        if is_found {
            self.skip();
        }
        is_found
    }

    fn skip(&mut self) {
        let _: Option<char> = self.text.next();
    }

    fn finish(&mut self, draft: &mut Draft) {
        draft.end_word();
        self.commands.0.push(take(draft).words);
    }

    fn list(&mut self, scope: Scope) -> Result<(), Unbalanced> {
        let mut draft = Draft::default();
        while let Some(letter) = self.text.next() {
            if letter != ')' {
                self.read(Symbol(letter), &mut draft)?;
                continue;
            }
            self.finish(&mut draft);
            if scope == Scope::Parentheses {
                return Ok(());
            }
        }
        self.finish(&mut draft);
        match scope {
            Scope::Everything => Ok(()),
            Scope::Parentheses => Err(Unbalanced),
        }
    }

    fn read(&mut self, symbol: Symbol, draft: &mut Draft) -> Result<(), Unbalanced> {
        match symbol.0 {
            ' ' | '\t' | '\r' => self.end_word(draft),
            '&' if self.sees(Symbol('>')) => draft.end_word(),
            '\n' | '|' | '&' => self.finish(draft),
            ';' => self.semicolon(draft),
            '#' if draft.word.is_none() => self.comment(),
            '\\' => self.escape(draft),
            '<' | '>' => self.redirect(draft)?,
            '(' => self.open_parenthesis(draft)?,
            '\'' => self.single_quoted(draft)?,
            '"' => self.double_quoted(draft)?,
            '`' => self.backticks(draft)?,
            '$' => self.dollar(draft)?,
            _ => draft.push(symbol),
        }
        Ok(())
    }

    fn semicolon(&mut self, draft: &mut Draft) {
        self.finish(draft);
        if self.eat(Symbol(';')) && self.open_cases.0 > 0 {
            self.case_pattern();
        }
    }

    fn comment(&mut self) {
        while !self.text.as_str().is_empty() && !self.sees(Symbol('\n')) {
            self.skip();
        }
    }

    fn escape(&mut self, draft: &mut Draft) {
        if let Some(escaped) = self.text.next()
            && escaped != '\n'
        {
            draft.push(Symbol(escaped));
        }
    }

    fn end_word(&mut self, draft: &mut Draft) {
        draft.end_word();
        if draft.ends_with(&Word("in".to_owned())) && draft.starts_with(&Word("case".to_owned())) {
            draft.words = Words::default();
            self.open_cases.0 = self.open_cases.0.saturating_add(1);
            self.case_pattern();
            return;
        }
        if draft.ends_with(&Word("[[".to_owned())) {
            draft.words = Words::default();
            self.test();
        }
    }

    fn test(&mut self) {
        while !self.text.as_str().is_empty() && !self.text.as_str().starts_with("]]") {
            self.skip();
        }
        self.skip();
        self.skip();
    }

    fn case_pattern(&mut self) {
        while self.text.as_str().starts_with(char::is_whitespace) {
            self.skip();
        }
        if let Some(rest) = self.text.as_str().strip_prefix("esac") {
            self.text = rest.chars();
            self.open_cases.0 = self.open_cases.0.saturating_sub(1);
            return;
        }
        let _: Option<char> = self.text.find(|letter| *letter == ')');
    }

    fn redirect(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        let is_descriptor = |word: &mut Word| word.0.chars().all(|letter| letter.is_ascii_digit());
        drop(draft.word.take_if(is_descriptor));
        draft.end_word();
        if self.eat(Symbol('(')) {
            draft.push(Symbol('$'));
            return self.list(Scope::Parentheses);
        }
        while self.text.as_str().starts_with(['<', '>', '&', '|', '-']) {
            self.skip();
        }
        draft.role = Role::RedirectTarget;
        Ok(())
    }

    fn open_parenthesis(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        let is_array = draft
            .word
            .as_ref()
            .is_some_and(|word| word.0.ends_with('='));
        if is_array || self.sees(Symbol('(')) {
            return self.skip_balanced(Brackets::Round);
        }
        if self.eat(Symbol(')')) {
            *draft = Draft::default();
            return Ok(());
        }
        self.finish(draft);
        self.list(Scope::Parentheses)
    }

    fn single_quoted(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        draft.start_word();
        loop {
            match self.text.next().ok_or(Unbalanced)? {
                '\'' => return Ok(()),
                quoted => draft.push(Symbol(quoted)),
            }
        }
    }

    fn double_quoted(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        draft.start_word();
        loop {
            match self.text.next().ok_or(Unbalanced)? {
                '"' => return Ok(()),
                '\\' => draft.push(self.text.next().map(Symbol).ok_or(Unbalanced)?),
                '`' => self.backticks(draft)?,
                '$' if !self.sees(Symbol('\'')) => self.dollar(draft)?,
                quoted => draft.push(Symbol(quoted)),
            }
        }
    }

    fn backticks(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        draft.push(Symbol('$'));
        loop {
            match self.text.next().ok_or(Unbalanced)? {
                '`' => return Ok(()),
                '\\' => self.skip(),
                _ => {}
            }
        }
    }

    fn dollar(&mut self, draft: &mut Draft) -> Result<(), Unbalanced> {
        draft.push(Symbol('$'));
        if self.eat(Symbol('{')) {
            return self.skip_balanced(Brackets::Curly);
        }
        if !self.eat(Symbol('(')) {
            return Ok(());
        }
        if self.sees(Symbol('(')) {
            self.skip_balanced(Brackets::Round)
        } else {
            self.list(Scope::Parentheses)
        }
    }

    fn skip_balanced(&mut self, brackets: Brackets) -> Result<(), Unbalanced> {
        let mut depth = 1_usize;
        while depth > 0 {
            depth = match self.text.next().map(Symbol).ok_or(Unbalanced)? {
                symbol if symbol == brackets.opening() => depth.saturating_add(1),
                symbol if symbol == brackets.closing() => depth.saturating_sub(1),
                _ => depth,
            };
        }
        Ok(())
    }
}
