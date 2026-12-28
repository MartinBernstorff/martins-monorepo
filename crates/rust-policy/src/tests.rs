use crate::source::{FileText, Snippet};
use crate::workspace::check_source;

fn assert_found(source: Snippet<'_>, expected: Snippet<'_>) {
    let found = check_source(&FileText::from(source.as_ref().to_owned()))
        .into_iter()
        .map(|finding| format!("{} {:?}", finding.position, finding.problem))
        .collect::<Vec<_>>()
        .join("\n");
    assert_eq!(found, expected.as_ref(), "in {}", source.as_ref());
}

fn assert_accepted(source: Snippet<'_>) {
    assert_found(source, "".into());
}

#[test]
fn comments_are_rejected() {
    assert_found("// why\nfn run() {}".into(), "1:1 Comment".into());
    assert_found("fn run() {} // why".into(), "1:13 Comment".into());
    assert_found("fn run() { /* why */ }".into(), "1:12 Comment".into());
    assert_found("//! Crate".into(), "1:1 Comment".into());
    assert_found("/// Why\nfn run() {}".into(), "1:1 Comment".into());
    assert_found("/** Why */\nfn run() {}".into(), "1:1 Comment".into());
    assert_found(
        "#[doc = include_str!(\"why.md\")]\nfn run() {}".into(),
        "1:1 Comment".into(),
    );
    assert_found("#[doc = \"Why\"]\nfn run() {}".into(), "1:1 Comment".into());
    assert_found("// Approved by: someone".into(), "1:1 Comment".into());
    assert_found("// Approved by: @".into(), "1:1 Comment".into());
}

#[test]
fn text_that_only_looks_like_a_comment_is_accepted() {
    assert_accepted("fn run() { let _url = \"https://example.com\"; }".into());
    assert_accepted("fn run() { let _raw = r#\"/* \" // */\"#; }".into());
    assert_accepted("fn run() { let _slash = ('/', '\\'', '\"'); }".into());
}

#[test]
fn a_comment_approved_by_a_named_human_is_accepted() {
    assert_accepted("// Works around a kernel bug. Approved by: @octocat\nfn run() {}".into());
    assert_accepted("//! Kept. Approved by: @octocat".into());
    assert_accepted("/// Kept. Approved by: @octocat\nfn run() {}".into());
    assert_accepted("#[doc = \"Kept. Approved by: @octocat\"]\nfn run() {}".into());
    assert_accepted("/*\n * Two lines.\n * Approved by: @octocat\n */\nfn run() {}".into());
}

#[test]
fn primitives_in_signatures_are_rejected() {
    assert_found(
        "fn greet(name: &str) {}".into(),
        "1:16 Primitive(TypeName(\"str\"))".into(),
    );
    assert_found(
        "fn total() -> u32 { 1 }".into(),
        "1:15 Primitive(TypeName(\"u32\"))".into(),
    );
    assert_found(
        "fn find() -> Option<std::path::PathBuf> { None }".into(),
        "1:21 Primitive(TypeName(\"PathBuf\"))".into(),
    );
    assert_found(
        "fn all(users: &[User]) {}".into(),
        "1:15 Primitive(TypeName(\"[_]\"))".into(),
    );
    assert_found(
        "fn pair() -> (User, User) { todo() }".into(),
        "1:14 Primitive(TypeName(\"(_, _)\"))".into(),
    );
    assert_found(
        "fn greet(loudly: bool) {}".into(),
        "1:18 Primitive(TypeName(\"bool\"))".into(),
    );
    assert_found(
        "fn wait(attempts: core::num::NonZeroU8) {}".into(),
        "1:19 Primitive(TypeName(\"NonZeroU8\"))".into(),
    );
    assert_found(
        "fn run(stop: &AtomicBool) {}".into(),
        "1:14 Primitive(TypeName(\"AtomicBool\"))".into(),
    );
    assert_found(
        "fn status() -> core::ffi::c_int { 0 }".into(),
        "1:16 Primitive(TypeName(\"c_int\"))".into(),
    );
}

#[test]
fn primitives_behind_generics_are_rejected() {
    assert_found(
        "fn greet(name: impl Into<String>) {}".into(),
        "1:26 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "fn greet<Name>(name: Name) where Name: AsRef<str> {}".into(),
        "1:46 Primitive(TypeName(\"str\"))".into(),
    );
    assert_found(
        "fn each(visit: impl Fn(u8) -> User) {}".into(),
        "1:24 Primitive(TypeName(\"u8\"))".into(),
    );
    assert_found(
        "fn names() -> impl Iterator<Item = String> { none() }".into(),
        "1:36 Primitive(TypeName(\"String\"))".into(),
    );
}

#[test]
fn primitives_in_declarations_are_rejected() {
    assert_found(
        "struct User { name: String }".into(),
        "1:21 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "enum Event { Joined(String) }".into(),
        "1:21 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "type Name = String;".into(),
        "1:13 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "const LIMIT: usize = 3;".into(),
        "1:14 Primitive(TypeName(\"usize\"))".into(),
    );
    assert_found(
        "trait Named { fn name(&self) -> String; }".into(),
        "1:33 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "impl Name { fn new(raw: String) -> Self { Self(raw) } }".into(),
        "1:25 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "use std::string::String as Text;".into(),
        "1:18 RenamedPrimitive(TypeName(\"String\"))".into(),
    );
}

#[test]
fn primitives_declared_inside_a_function_body_are_rejected() {
    assert_found(
        "fn run() { fn inner(raw: String) {} }".into(),
        "1:26 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "impl Display for Name { fn fmt(&self) { struct Raw { text: String } } }".into(),
        "1:60 Primitive(TypeName(\"String\"))".into(),
    );
}

#[test]
fn a_newtype_wraps_exactly_one_primitive_and_keeps_it_private() {
    assert_accepted("struct Name(String);".into());
    assert_accepted("struct Name<'text>(&'text str);".into());
    assert_accepted("struct Name(Box<str>);".into());
    assert_accepted("struct Interrupt(Arc<AtomicBool>);".into());
    assert_accepted("struct Content(Vec<u8>);".into());
    assert_accepted("struct Users(BTreeMap<Name, User>);".into());
    assert_found(
        "struct Name(pub String);".into(),
        "1:17 ExposedNewtype".into(),
    );
    assert_found(
        "struct Name(pub Box<str>);".into(),
        "1:17 ExposedNewtype".into(),
    );
    assert_found(
        "struct Names(Vec<String>);".into(),
        "1:18 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "struct Users(BTreeMap<String, User>);".into(),
        "1:23 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "struct Nickname(Option<String>);".into(),
        "1:24 Primitive(TypeName(\"String\"))".into(),
    );
    assert_found(
        "struct Named(User, String);".into(),
        "1:20 Primitive(TypeName(\"String\"))".into(),
    );
}

#[test]
fn signatures_the_author_does_not_choose_are_accepted() {
    assert_accepted(
        "impl From<String> for Name { fn from(raw: String) -> Self { Self(raw) } }".into(),
    );
    assert_accepted("fn is_ready(user: &User) -> bool { true }".into());
    assert_accepted("fn keep(test: impl Fn(&User) -> bool) {}".into());
    assert_accepted("struct Grid<const WIDTH: usize>;".into());
    assert_accepted("fn save() -> Result<(), SaveError> { Ok(()) }".into());
}

#[test]
fn primitives_inside_function_bodies_are_accepted() {
    assert_accepted(
        "fn run() { let raw: Vec<u8> = Vec::<u8>::new(); raw.iter().map(|byte: &u8| byte).collect::<Vec<_>>(); }"
            .into(),
    );
}

#[test]
fn suppressions_need_an_approved_reason() {
    assert_found(
        "#[expect(dead_code)]\nfn run() {}".into(),
        "1:1 Suppression".into(),
    );
    assert_found("#![allow(dead_code)]".into(), "1:1 Suppression".into());
    assert_found("#![warn(dead_code)]".into(), "1:1 Suppression".into());
    assert_found(
        "#[expect(dead_code, reason = \"later\")]\nfn run() {}".into(),
        "1:1 Suppression".into(),
    );
    assert_found(
        "#[cfg_attr(test, allow(dead_code))]\nfn run() {}".into(),
        "1:1 Suppression".into(),
    );
    assert_accepted(
        "#[expect(dead_code, reason = \"FFI table. Approved by: @octocat\")]\nfn run() {}".into(),
    );
    assert_accepted("#[derive(Debug)]\n#[cfg(test)]\nstruct Unit;".into());
}

#[test]
fn a_suppression_inside_macro_arguments_is_rejected() {
    assert_found(
        "fn run() { println!(\"{}\", { #[expect(unused)] let one = 1; one }); }".into(),
        "1:29 Suppression".into(),
    );
}

#[test]
fn attributes_that_loosen_clippy_or_rustfmt_are_rejected() {
    assert_found(
        "#[clippy::cognitive_complexity = \"100\"]\nfn run() {}".into(),
        "1:1 Suppression".into(),
    );
    assert_found(
        "#[rustfmt::skip]\nfn run() {}".into(),
        "1:1 Suppression".into(),
    );
}

#[test]
fn a_module_loaded_from_a_chosen_path_is_rejected() {
    assert_found(
        "#[path = \"hidden.txt\"]\nmod hidden;".into(),
        "1:1 ModulePath".into(),
    );
    assert_found(
        "#[cfg_attr(unix, path = \"hidden.txt\")]\nmod hidden;".into(),
        "1:1 ModulePath".into(),
    );
}

#[test]
fn item_macros_are_rejected() {
    assert_found(
        "macro_rules! hide { () => { struct Name { raw: String } } }".into(),
        "1:1 ItemMacro".into(),
    );
    assert_found("hide!();".into(), "1:1 ItemMacro".into());
    assert_found("impl User { hide!(); }".into(), "1:13 ItemMacro".into());
    assert_accepted("fn run() { println!(\"hello\"); }".into());
}

#[test]
fn a_file_that_does_not_parse_is_rejected() {
    assert_found(
        "fn run( {}".into(),
        "1:7 Unparsable(Reason(\"cannot parse string into token stream\"))".into(),
    );
}
