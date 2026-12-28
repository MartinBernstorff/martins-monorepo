use std::env::var;
use std::path::Path;
use std::process::Command;

use crate::tree::{EntryPath, Sandbox, Tree};

#[test]
fn the_example_in_the_readme_produces_what_it_promises() {
    let (_, example) = include_str!("../../docs/README.md")
        .split_once("### Try it\n\n```sh\n")
        .unwrap();
    let (script, _) = example.split_once("```").unwrap();
    let sandbox = Sandbox::holding(&Tree::default()).unwrap();
    let binaries = Path::new(env!("CARGO_BIN_EXE_documator")).parent().unwrap();

    let finished = Command::new("sh")
        .args(["-e", "-c", script])
        .current_dir(sandbox.root())
        .env(
            "PATH",
            format!("{}:{}", binaries.display(), var("PATH").unwrap()),
        )
        .output()
        .unwrap();

    assert!(finished.status.success(), "{finished:?}");
    let produced = sandbox.snapshot().unwrap();
    for promised in [
        "out/guides/review.md",
        "out/Tracer bullet.md",
        "compiled/review/SKILL.md",
        "compiled/plan/SKILL.md",
        "compiled/plan/references/spec.md",
    ] {
        assert!(produced.has(&EntryPath::from(promised)), "{promised}");
    }
}
