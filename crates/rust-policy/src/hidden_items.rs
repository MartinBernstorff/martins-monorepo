use syn::visit::{Visit, visit_item_macro};
use syn::{File, ImplItemMacro, ItemMacro, TraitItemMacro, TypeMacro};

use crate::source::Position;
use crate::violation::{Findings, Problem};

#[derive(Default)]
struct HiddenItems(Findings);

impl<'ast> Visit<'ast> for HiddenItems {
    fn visit_impl_item_macro(&mut self, item: &'ast ImplItemMacro) {
        self.0.report(Position::of(item), Problem::ItemMacro);
    }

    fn visit_item_macro(&mut self, item: &'ast ItemMacro) {
        self.0.report(Position::of(item), Problem::ItemMacro);
        visit_item_macro(self, item);
    }

    fn visit_trait_item_macro(&mut self, item: &'ast TraitItemMacro) {
        self.0.report(Position::of(item), Problem::ItemMacro);
    }

    fn visit_type_macro(&mut self, written: &'ast TypeMacro) {
        self.0.report(Position::of(written), Problem::ItemMacro);
    }
}

pub(crate) fn hidden_items(file: &File) -> Findings {
    let mut visitor = HiddenItems::default();
    visitor.visit_file(file);
    visitor.0
}
