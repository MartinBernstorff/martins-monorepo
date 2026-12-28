use core::time::Duration;
use std::io::{BufRead as _, BufReader};
use std::process::{Child, Command, ExitStatus, Stdio};
use std::sync::mpsc::{Receiver, channel};
use std::thread::spawn;

use rustix::process::{Pid, Signal, kill_process};

use crate::tree::{Content, Sandbox, Tree};

struct Session {
    child: Child,
    log: Receiver<Content>,
}

impl Session {
    fn start(sandbox: &Sandbox) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_documator"))
            .args(["render", "in", "out", "--watch"])
            .current_dir(sandbox.root())
            .stderr(Stdio::piped())
            .spawn()
            .unwrap();
        let stderr = BufReader::new(child.stderr.take().unwrap());
        let (sender, log) = channel();
        drop(spawn(move || {
            stderr
                .lines()
                .map_while(Result::ok)
                .try_for_each(|line| sender.send(Content::from(line)))
        }));
        Self { child, log }
    }

    fn wait_for(&self, wanted: &Content) {
        loop {
            let line = self.log.recv_timeout(Duration::from_secs(10));
            if line.unwrap().contains(wanted) {
                return;
            }
        }
    }

    fn interrupt(mut self) -> ExitStatus {
        kill_process(Pid::from_child(&self.child), Signal::INT).unwrap();
        self.child.wait().unwrap()
    }
}

#[test]
fn a_change_is_rendered_and_an_interrupt_ends_the_session_cleanly() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), "first\n".into())
            .with("out/kept.txt".into(), "kept\n".into()),
    )
    .unwrap();
    let session = Session::start(&sandbox);
    session.wait_for(&"Watching in for changes".into());

    sandbox
        .place(&"in/added.md".into(), &"second\n".into())
        .unwrap();
    session.wait_for(&"rendered added.md".into());
    session.wait_for(&"2 files, 0 warnings, 0 errors".into());

    assert_eq!(session.interrupt().code(), Some(0_i32));
}

#[test]
fn a_run_that_fails_leaves_the_session_watching() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), "first\n".into())
            .with("out/note.md/child.txt".into(), "in the way\n".into())
            .with(
                "out/.documator-manifest.json".into(),
                "{\"note.md\": \"note.md\"}\n".into(),
            ),
    )
    .unwrap();
    let session = Session::start(&sandbox);
    session.wait_for(&"Compile failed; still watching: cannot write out/note.md".into());
    session.wait_for(&"Watching in for changes".into());

    sandbox
        .place(&"in/added.md".into(), &"second\n".into())
        .unwrap();
    session.wait_for(&"Recompiling after".into());

    assert_eq!(session.interrupt().code(), Some(0_i32));
}

#[test]
fn an_interrupt_stops_a_command_that_is_still_running() {
    let sandbox = Sandbox::holding(
        &Tree::default()
            .with("in/note.md".into(), "`!sleep 9`\n".into())
            .with("out/kept.txt".into(), "kept\n".into()),
    )
    .unwrap();
    let session = Session::start(&sandbox);
    session.wait_for(&"executing sleep 9".into());

    assert_eq!(session.interrupt().code(), Some(0_i32));
    assert!(!sandbox.snapshot().unwrap().has(&"out/note.md".into()));
}
