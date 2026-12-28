use crate::scenario::Suite;

fn assert_suite(suite: &Suite) {
    let failures = suite
        .scenarios()
        .into_iter()
        .filter_map(|scenario| scenario.mismatch())
        .map(|mismatch| mismatch.to_string())
        .collect::<Vec<_>>();
    assert!(failures.is_empty(), "{}", failures.join("\n\n"));
}

#[test]
fn adopt() {
    assert_suite(&Suite::from("adopt"));
}

#[test]
fn cli() {
    assert_suite(&Suite::from("cli"));
}

#[test]
fn edge() {
    assert_suite(&Suite::from("edge"));
}

#[test]
fn execution() {
    assert_suite(&Suite::from("execution"));
}

#[test]
fn frontmatter() {
    assert_suite(&Suite::from("frontmatter"));
}

#[test]
fn links() {
    assert_suite(&Suite::from("links"));
}

#[test]
fn manifest() {
    assert_suite(&Suite::from("manifest"));
}

#[test]
fn parsing() {
    assert_suite(&Suite::from("parsing"));
}

#[test]
fn render() {
    assert_suite(&Suite::from("render"));
}

#[test]
fn sections() {
    assert_suite(&Suite::from("sections"));
}

#[test]
fn skills() {
    assert_suite(&Suite::from("skills"));
}

#[test]
fn transclusion() {
    assert_suite(&Suite::from("transclusion"));
}

#[test]
fn watch() {
    assert_suite(&Suite::from("watch"));
}
