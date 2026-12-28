use proc_macro2::{Delimiter, Ident, Span, TokenStream, TokenTree};

use crate::approval::is_approved;
use crate::source::{Position, Snippet};
use crate::violation::{Findings, Problem};

pub(crate) fn attributes(tokens: TokenStream) -> Findings {
    let mut findings = Findings::default();
    let mut marker = None;
    for token in tokens {
        marker = match token {
            TokenTree::Punct(mark) if mark.as_char() == '#' => Some(mark.span()),
            TokenTree::Punct(mark) if mark.as_char() == '!' => marker,
            TokenTree::Group(group) => {
                if let Some(start) = marker
                    && group.delimiter() == Delimiter::Bracket
                {
                    findings.extend(attribute(start, &group.stream()));
                }
                findings.extend(attributes(group.stream()));
                None
            }
            TokenTree::Punct(_) | TokenTree::Ident(_) | TokenTree::Literal(_) => None,
        };
    }
    findings
}

fn attribute(start: Span, content: &TokenStream) -> Findings {
    let mut findings = Findings::default();
    if applies(content, is_module_path) {
        findings.report(Position::from(start), Problem::ModulePath);
    }
    if applies(content, loosens_a_check)
        && !is_approved(Snippet::from(content.to_string().as_str()))
    {
        findings.report(Position::from(start), Problem::Suppression);
    }
    findings
}

fn applies(content: &TokenStream, is_wanted: fn(&Ident) -> bool) -> bool {
    let Some(TokenTree::Ident(name)) = content.clone().into_iter().next() else {
        return false;
    };
    is_wanted(&name) || (name == "cfg_attr" && mentions(content.clone(), is_wanted))
}

fn mentions(tokens: TokenStream, is_wanted: fn(&Ident) -> bool) -> bool {
    tokens.into_iter().any(|token| match token {
        TokenTree::Group(group) => mentions(group.stream(), is_wanted),
        TokenTree::Ident(ident) => is_wanted(&ident),
        TokenTree::Punct(_) | TokenTree::Literal(_) => false,
    })
}

fn is_module_path(name: &Ident) -> bool {
    name == "path"
}

fn loosens_a_check(name: &Ident) -> bool {
    ["allow", "expect", "warn", "clippy", "rustfmt"]
        .into_iter()
        .any(|loosening| name == loosening)
}
