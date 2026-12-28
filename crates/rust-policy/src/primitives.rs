use syn::visit::{Visit, visit_item_struct, visit_return_type, visit_type, visit_use_rename};
use syn::{
    Block, ConstParam, Expr, Field, Fields, File, GenericArgument, Ident, ImplItem, Item, ItemImpl,
    ItemStruct, PathArguments, ReturnType, Type, TypePath, UseRename, Visibility,
};

use crate::source::Position;
use crate::violation::{Findings, Problem, TypeName};

#[derive(Default)]
struct Declarations(Findings);

impl Declarations {
    fn visit_newtype_field(&mut self, field: &Field) {
        if !matches!(field.vis, Visibility::Inherited) && primitive(wrapped(&field.ty)).is_some() {
            self.0
                .report(Position::of(&field.ty), Problem::ExposedNewtype);
        }
        let inner = wrapped(&field.ty);
        if let Type::Slice(slice) = inner {
            self.visit_element(&slice.elem);
        } else if let Type::Array(array) = inner {
            self.visit_element(&array.elem);
        } else if let Type::Path(path) = inner
            && primitive_path(path).is_some()
        {
            type_arguments(path).for_each(|argument| self.visit_element(argument));
        } else {
            self.visit_type(inner);
        }
    }

    fn visit_element(&mut self, element: &Type) {
        let is_byte = matches!(element, Type::Path(path) if path.path.is_ident("u8"));
        if !is_byte {
            self.visit_type(element);
        }
    }
}

impl<'ast> Visit<'ast> for Declarations {
    fn visit_block(&mut self, block: &'ast Block) {
        Body(self).visit_block(block);
    }

    fn visit_const_param(&mut self, _parameter: &'ast ConstParam) {}

    fn visit_expr(&mut self, expression: &'ast Expr) {
        Body(self).visit_expr(expression);
    }

    fn visit_item_impl(&mut self, block: &'ast ItemImpl) {
        if block.trait_.is_none() {
            self.visit_generics(&block.generics);
            block
                .items
                .iter()
                .for_each(|item| self.visit_impl_item(item));
            return;
        }
        for item in &block.items {
            if let ImplItem::Fn(method) = item {
                self.visit_block(&method.block);
            }
            if let ImplItem::Const(constant) = item {
                self.visit_expr(&constant.expr);
            }
        }
    }

    fn visit_item_struct(&mut self, item: &'ast ItemStruct) {
        match &item.fields {
            Fields::Unnamed(fields) if fields.unnamed.len() == 1 => {
                self.visit_generics(&item.generics);
                fields
                    .unnamed
                    .iter()
                    .for_each(|field| self.visit_newtype_field(field));
            }
            Fields::Unnamed(_) | Fields::Named(_) | Fields::Unit => visit_item_struct(self, item),
        }
    }

    fn visit_return_type(&mut self, returned: &'ast ReturnType) {
        let is_predicate = matches!(
            returned,
            ReturnType::Type(_, returned_type)
                if matches!(&**returned_type, Type::Path(path) if path.path.is_ident("bool"))
        );
        if !is_predicate {
            visit_return_type(self, returned);
        }
    }

    fn visit_type(&mut self, written: &'ast Type) {
        match primitive(written) {
            Some(name) => self
                .0
                .report(Position::of(written), Problem::Primitive(name)),
            None => visit_type(self, written),
        }
    }

    fn visit_use_rename(&mut self, renamed: &'ast UseRename) {
        if is_primitive_name(&renamed.ident) {
            let name = TypeName::from(renamed.ident.to_string());
            self.0
                .report(Position::of(renamed), Problem::RenamedPrimitive(name));
        }
        visit_use_rename(self, renamed);
    }
}

struct Body<'declarations>(&'declarations mut Declarations);

impl<'ast> Visit<'ast> for Body<'_> {
    fn visit_item(&mut self, item: &'ast Item) {
        self.0.visit_item(item);
    }

    fn visit_type(&mut self, _written: &'ast Type) {}
}

fn primitive(written: &Type) -> Option<TypeName> {
    let named = |name: &str| Some(TypeName::from(name.to_owned()));
    if let Type::Array(_) = written {
        named("[_; N]")
    } else if let Type::Slice(_) = written {
        named("[_]")
    } else if let Type::Ptr(_) = written {
        named("*_")
    } else if let Type::Tuple(tuple) = written {
        named("(_, _)").filter(|_| !tuple.elems.is_empty())
    } else if let Type::Path(path) = written {
        primitive_path(path)
    } else {
        transparent(written).and_then(primitive)
    }
}

fn transparent(written: &Type) -> Option<&Type> {
    if let Type::Reference(reference) = written {
        Some(&reference.elem)
    } else if let Type::Paren(inner) = written {
        Some(&inner.elem)
    } else if let Type::Group(inner) = written {
        Some(&inner.elem)
    } else {
        None
    }
}

fn primitive_path(path: &TypePath) -> Option<TypeName> {
    let last = path.path.segments.last()?;
    (path.qself.is_none() && is_primitive_name(&last.ident))
        .then(|| TypeName::from(last.ident.to_string()))
}

fn wrapped(written: &Type) -> &Type {
    let pointee = if let Type::Path(path) = written
        && is_pointer(path)
    {
        type_arguments(path).last()
    } else {
        transparent(written)
    };
    pointee.map_or(written, wrapped)
}

fn is_pointer(path: &TypePath) -> bool {
    path.path.segments.last().is_some_and(|last| {
        ["Arc", "Box", "Cow", "Rc"]
            .into_iter()
            .any(|pointer| last.ident == pointer)
    })
}

fn type_arguments(path: &TypePath) -> impl Iterator<Item = &Type> {
    path.path
        .segments
        .last()
        .and_then(|last| match &last.arguments {
            PathArguments::AngleBracketed(arguments) => Some(&arguments.args),
            PathArguments::None | PathArguments::Parenthesized(_) => None,
        })
        .into_iter()
        .flatten()
        .filter_map(|argument| {
            if let GenericArgument::Type(written) = argument {
                Some(written)
            } else {
                None
            }
        })
}

fn is_primitive_name(ident: &Ident) -> bool {
    let name = ident.to_string();
    let is_number = matches!(
        name.as_str(),
        "u8" | "u16"
            | "u32"
            | "u64"
            | "u128"
            | "usize"
            | "i8"
            | "i16"
            | "i32"
            | "i64"
            | "i128"
            | "isize"
            | "f16"
            | "f32"
            | "f64"
            | "f128"
    );
    let is_scalar = matches!(name.as_str(), "bool" | "char" | "str" | "String");
    let is_system = matches!(
        name.as_str(),
        "CStr"
            | "CString"
            | "OsStr"
            | "OsString"
            | "Path"
            | "PathBuf"
            | "Duration"
            | "Instant"
            | "SystemTime"
    );
    let is_atomic = name.strip_prefix("Atomic").is_some_and(|held| {
        [
            "Bool", "Ptr", "I8", "I16", "I32", "I64", "Isize", "U8", "U16", "U32", "U64", "Usize",
        ]
        .contains(&held)
    });
    let is_collection = matches!(
        name.as_str(),
        "Vec"
            | "VecDeque"
            | "LinkedList"
            | "BinaryHeap"
            | "BTreeMap"
            | "BTreeSet"
            | "HashMap"
            | "HashSet"
    );
    is_number
        || is_scalar
        || is_system
        || is_atomic
        || is_collection
        || name.starts_with("NonZero")
        || name.starts_with("c_")
}

pub(crate) fn primitives(file: &File) -> Findings {
    let mut declarations = Declarations::default();
    declarations.visit_file(file);
    declarations.0
}
