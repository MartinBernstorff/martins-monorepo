use ra_ap_rustc_lexer::{FrontmatterAllowed, TokenKind, tokenize};
use syn::visit::{Visit, visit_attribute};
use syn::{Attribute, Expr, ExprLit, File, Lit};

use crate::approval::is_approved;
use crate::source::{FileText, Position, Snippet};
use crate::violation::{Findings, Problem};

pub(crate) fn comments(source: &FileText) -> Findings {
    let mut findings = Findings::default();
    let mut position = Position::START;
    let mut remaining = source.as_ref();
    for token in tokenize(source.as_ref(), FrontmatterAllowed::No) {
        let Some((text, rest)) = usize::try_from(token.len)
            .ok()
            .and_then(|length| remaining.split_at_checked(length))
        else {
            break;
        };
        let snippet = Snippet::from(text);
        let is_comment = matches!(
            token.kind,
            TokenKind::LineComment { .. } | TokenKind::BlockComment { .. }
        );
        if is_comment && !is_approved(snippet) {
            findings.report(position, Problem::Comment);
        }
        position = position.after(snippet);
        remaining = rest;
    }
    findings
}

#[derive(Default)]
struct DocAttributes(Findings);

impl<'ast> Visit<'ast> for DocAttributes {
    fn visit_attribute(&mut self, attribute: &'ast Attribute) {
        let is_written_out =
            attribute.pound_token.span.end() != attribute.bracket_token.span.close().end();
        if is_written_out
            && let Ok(named) = attribute.meta.require_name_value()
            && named.path.is_ident("doc")
            && !is_approved_text(&named.value)
        {
            self.0.report(Position::of(attribute), Problem::Comment);
        }
        visit_attribute(self, attribute);
    }
}

pub(crate) fn doc_attributes(file: &File) -> Findings {
    let mut visitor = DocAttributes::default();
    visitor.visit_file(file);
    visitor.0
}

fn is_approved_text(value: &Expr) -> bool {
    matches!(
        value,
        Expr::Lit(ExprLit { lit: Lit::Str(text), .. }) if is_approved(Snippet::from(text.value().as_str()))
    )
}
