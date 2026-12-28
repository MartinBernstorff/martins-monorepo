use std::process::{Command, Output};

use derive_more::Display;

use crate::tree::{Entry, IsExecutable, Sandbox, Tree};

#[derive(Clone, Copy, Debug, Display)]
enum Layout {
    #[display("render")]
    Render,
    #[display("skills")]
    Skills,
}

fn compile(sandbox: &Sandbox, layout: Layout) -> Output {
    Command::new(env!("CARGO_BIN_EXE_documator"))
        .args([layout.to_string().as_str(), "in", "out"])
        .current_dir(sandbox.root())
        .output()
        .unwrap()
}

fn holding(tree: Tree) -> Sandbox {
    Sandbox::holding(&tree.with("out/kept.txt".into(), "kept\n".into())).unwrap()
}

#[test]
fn a_link_to_a_skill_that_does_not_exist_fails_the_run() {
    for layout in [Layout::Render, Layout::Skills] {
        let sandbox =
            holding(Tree::default().with("in/@plan.md".into(), "Run [[@missing]].\n".into()));

        let finished = compile(&sandbox, layout);

        assert_eq!(
            finished.status.code(),
            Some(1_i32),
            "{layout}: {finished:?}"
        );
    }
}

#[test]
fn a_bundled_script_stays_executable() {
    let script = Entry::Text {
        text: "#!/bin/sh\n".into(),
        executable: IsExecutable::from(true),
    };
    let sandbox = holding(
        Tree::default()
            .with("in/@plan/SKILL.md".into(), "# Plan\n".into())
            .with("in/@plan/run.sh".into(), script.clone()),
    );

    let finished = compile(&sandbox, Layout::Skills);

    assert!(finished.status.success(), "{finished:?}");
    let landed = sandbox.snapshot().unwrap().take(&"out/plan/run.sh".into());
    assert_eq!(landed, Some(script));
}

#[test]
fn both_layouts_follow_a_linked_directory_and_stop_at_a_loop() {
    for (layout, landed) in [
        (Layout::Render, "out/linked/plan.md"),
        (Layout::Skills, "out/plan/SKILL.md"),
    ] {
        let link = |link: &str| Entry::Link { link: link.into() };
        let sandbox = holding(
            Tree::default()
                .with("elsewhere/@plan.md".into(), "# Plan\n".into())
                .with("elsewhere/back".into(), link("../in"))
                .with("in/linked".into(), link("../elsewhere"))
                .with("in/loop".into(), link(".")),
        );

        let finished = compile(&sandbox, layout);

        assert!(finished.status.success(), "{layout}: {finished:?}");
        assert!(sandbox.snapshot().unwrap().has(&landed.into()), "{layout}");
    }
}

#[test]
fn both_layouts_run_commands_in_the_frontmatter_of_a_note() {
    for layout in [Layout::Render, Layout::Skills] {
        let sandbox = holding(
            Tree::default()
                .with("in/@plan/SKILL.md".into(), "# Plan\n".into())
                .with(
                    "in/@plan/spec.md".into(),
                    "---\nbuilt: `!echo today`\n---\n".into(),
                ),
        );

        let finished = compile(&sandbox, layout);

        assert!(finished.status.success(), "{layout}: {finished:?}");
        let Some(Entry::Text { text, .. }) =
            sandbox.snapshot().unwrap().take(&"out/plan/spec.md".into())
        else {
            panic!("the note is missing: {finished:?}");
        };
        assert!(
            text.contains(&"built: `today`".into()),
            "{layout}: {text:?}"
        );
    }
}
