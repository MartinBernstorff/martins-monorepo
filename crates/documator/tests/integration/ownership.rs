use std::fs::{Permissions, set_permissions};
use std::os::unix::fs::PermissionsExt as _;
use std::process::{Command, Output};

use crate::tree::{Entry, Sandbox, Tree};

fn render(sandbox: &Sandbox) -> Output {
    Command::new(env!("CARGO_BIN_EXE_documator"))
        .args(["render", "in", "out"])
        .current_dir(sandbox.root())
        .output()
        .unwrap()
}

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

    let finished = render(&sandbox);

    assert!(finished.status.success(), "{finished:?}");
    let after = sandbox.snapshot().unwrap();
    assert_eq!(before.paths_missing_from(&after).next(), None);
}

#[test]
fn a_dangling_link_in_the_output_directory_is_not_written_through() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), "note\n".into())
            .with(
                "out/note.md".into(),
                Entry::Link {
                    link: "../outside.md".into(),
                },
            ),
    )
    .unwrap();
    let before = sandbox.snapshot().unwrap();

    let finished = render(&sandbox);

    assert!(!finished.status.success(), "{finished:?}");
    let after = sandbox.snapshot().unwrap();
    assert!(!after.has(&"outside.md".into()));
    assert_eq!(before.paths_missing_from(&after).next(), None);
}

#[test]
fn a_read_only_attachment_can_be_rendered_again() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/data.txt".into(), "data\n".into())
            .with("out/kept.txt".into(), "kept\n".into()),
    )
    .unwrap();
    let attachment = sandbox.root().join("in/data.txt".into());
    set_permissions(attachment, Permissions::from_mode(0o444)).unwrap();

    let first = render(&sandbox);
    let second = render(&sandbox);

    assert!(first.status.success(), "{first:?}");
    assert!(second.status.success(), "{second:?}");
}
