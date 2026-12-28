use proc_macro2::{TokenStream, TokenTree};
use syn::visit::Visit;
use syn::{Attribute, File, Meta};

use crate::approval::is_approved;
use crate::source::{Position, Snippet};
use crate::violation::{Findings, Problem};

#[derive(Default)]
struct Suppressions(Findings);

impl<'ast> Visit<'ast> for Suppressions {
    fn visit_attribute(&mut self, attribute: &'ast Attribute) {
        let Meta::List(list) = &attribute.meta else {
            return;
        };
        let lowers_a_lint = ["allow", "expect", "warn"]
            .into_iter()
            .any(|level| list.path.is_ident(level))
            || (list.path.is_ident("cfg_attr") && sets_a_lint_level(&list.tokens));
        if lowers_a_lint && !is_approved(Snippet::from(list.tokens.to_string().as_str())) {
            self.0.report(Position::of(attribute), Problem::Suppression);
        }
    }
}

fn sets_a_lint_level(tokens: &TokenStream) -> bool {
    tokens.clone().into_iter().any(|token| match token {
        TokenTree::Group(group) => sets_a_lint_level(&group.stream()),
        TokenTree::Ident(ident) => ident == "allow" || ident == "expect" || ident == "warn",
        TokenTree::Punct(_) | TokenTree::Literal(_) => false,
    })
}

pub(crate) fn suppressions(file: &File) -> Findings {
    let mut visitor = Suppressions::default();
    visitor.visit_file(file);
    visitor.0
}
