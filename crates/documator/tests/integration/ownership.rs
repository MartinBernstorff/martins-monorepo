use std::process::Command;

use crate::tree::{Sandbox, Tree};

#[test]
fn a_manifest_that_points_outside_the_output_directory_deletes_nothing() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), "note\n".into())
            .with("precious.md".into(), "mine\n".into())
            .with(
                "out/.documator-manifest.json".into(),
                "{\"gone.md\": \"../precious.md\"}\n".into(),
            ),
    )
    .unwrap();
    let before = sandbox.snapshot().unwrap();

    let finished = Command::new(env!("CARGO_BIN_EXE_documator"))
        .args(["render", "in", "out"])
        .current_dir(sandbox.root())
        .output()
        .unwrap();

    assert!(finished.status.success(), "{finished:?}");
    let after = sandbox.snapshot().unwrap();
    assert_eq!(before.paths_missing_from(&after).next(), None);
}
