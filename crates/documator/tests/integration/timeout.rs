use core::time::Duration;
use std::process::Command;
use std::time::Instant;

use crate::tree::{Entry, Sandbox, Tree};

#[test]
fn a_command_that_leaves_its_session_cannot_outlast_the_timeout() {
    let daemon = "perl -MPOSIX -e 'fork and exit; POSIX::setsid(); sleep 30'";
    let template = format!("```\n!echo started; {daemon}\n```\n");
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), template.as_str().into())
            .with("out/kept.txt".into(), "kept\n".into()),
    )
    .unwrap();

    let started = Instant::now();
    let finished = Command::new(env!("CARGO_BIN_EXE_documator"))
        .args(["render", "in", "out", "--timeout", "1"])
        .current_dir(sandbox.root())
        .output()
        .unwrap();

    assert!(started.elapsed() < Duration::from_secs(15), "{finished:?}");
    let Some(Entry::Text { text, .. }) = sandbox.snapshot().unwrap().take(&"out/note.md".into())
    else {
        panic!("the note was not rendered: {finished:?}");
    };
    assert!(text.contains(&"started\n[documator: timed out after 1.0s]".into()));
}
