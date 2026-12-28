use crate::repository::{Content, FilePath, Report, Repository};

fn assert_reported(file: FilePath, content: Content, expected: &Report) {
    let report = Repository::new().with(file, content).violations();
    assert!(report.contains(expected), "{expected} is not in {report}");
}

#[test]
fn a_crate_that_follows_the_rules_is_accepted() {
    let repository = Repository::new()
        .with("clippy.toml".into(), "".into())
        .with(
            "crates/tidy/Cargo.toml".into(),
            "[lints]\nworkspace = true\n".into(),
        )
        .with("crates/tidy/src/main.rs".into(), "fn main() {}\n".into());
    assert_eq!(repository.violations(), "".into());
}

#[test]
fn a_crate_that_does_not_inherit_the_lints_is_rejected() {
    for manifest in [
        "",
        "[lints]\nworkspace = false\n",
        "[lints.clippy]\nall = \"allow\"\n",
    ] {
        assert_reported(
            "crates/lax/Cargo.toml".into(),
            manifest.into(),
            &"crates/lax/Cargo.toml:1:1: [inherit-lints]".into(),
        );
    }
}

#[test]
fn lint_configuration_outside_the_root_is_rejected() {
    for file in [
        "crates/lax/clippy.toml",
        "crates/lax/.clippy.toml",
        ".clippy.toml",
        ".cargo/config.toml",
    ] {
        assert_reported(file.into(), "".into(), &"[inherit-lints]".into());
    }
}

#[test]
fn rust_outside_a_crate_is_rejected() {
    for file in ["build.rs", "apps/web/src/main.rs", "crates/loose.rs"] {
        assert_reported(file.into(), "".into(), &"[crates-only]".into());
    }
}

#[test]
fn only_agent_time_is_exempt_until_it_moves_to_a_crate() {
    let exempt =
        Repository::new().with("packages/agent-time/src/main.rs".into(), "// why\n".into());
    assert_eq!(exempt.violations(), "".into());
    assert_reported(
        "packages/agent-time-2/src/main.rs".into(),
        "".into(),
        &"[crates-only]".into(),
    );
}

#[test]
fn every_violation_in_the_repository_is_reported_with_its_position() {
    let repository = Repository::new()
        .with(
            "crates/one/src/main.rs".into(),
            "fn main() {}\n// why\n".into(),
        )
        .with(
            "crates/two/src/main.rs".into(),
            "fn run(age: u8) {}\n".into(),
        );
    let report = repository.violations();
    assert!(
        report.contains(&"crates/one/src/main.rs:2:1: [no-comments]".into()),
        "{report}"
    );
    assert!(
        report.contains(&"crates/two/src/main.rs:1:13: [no-primitives]".into()),
        "{report}"
    );
}
