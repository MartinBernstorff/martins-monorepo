use agent_time::Ms;
use agent_time::run::{Collected, Sources, collect};
use agent_time::store::Store;
use agent_time::transcript::parse_time;
use rusqlite::Connection;
use std::path::Path;

const SLEEP_LOG: &str = "\
2026-12-22 09:00:00 +0000 Assertions          \tPID 1
2026-12-22 10:00:30 +0000 Sleep               \tEntering Sleep state
2026-12-22 10:00:40 +0000 Wake                \tWake from Deep Idle
";

fn time(text: &str) -> Ms {
    parse_time(&format!("2026-12-22T{text}Z")).unwrap()
}

fn prompt(at: &str) -> String {
    format!(
        r#"{{"type":"user","sessionId":"s","cwd":"/U/m/Git/app","timestamp":"2026-12-22T{at}Z","turnOrigin":"sdk","message":{{"content":"secret prompt"}}}}"#
    )
}

fn command(id: &str, start: &str, end: &str) -> String {
    format!(
        r#"{{"type":"assistant","sessionId":"s","cwd":"/U/m/Git/app","timestamp":"2026-12-22T{start}Z","message":{{"content":[{{"type":"tool_use","id":"{id}","name":"Bash","input":{{"command":"git push origin secret"}}}}]}}}}
{{"type":"user","sessionId":"s","timestamp":"2026-12-22T{end}Z","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}"}}]}}}}"#
    )
}

fn create_t3_database(path: &Path) {
    let connection = Connection::open(path).unwrap();
    connection
        .execute_batch(
            r#"
            CREATE TABLE orchestration_v2_projection_provider_threads (provider_thread_id TEXT, payload_json TEXT);
            CREATE TABLE orchestration_v2_projection_runs (provider_thread_id TEXT, requested_at TEXT, payload_json TEXT);
            CREATE TABLE orchestration_v2_projection_messages (message_id TEXT, payload_json TEXT);
            INSERT INTO orchestration_v2_projection_provider_threads VALUES ('t', '{"nativeThreadRef":{"nativeId":"s"}}');
            INSERT INTO orchestration_v2_projection_runs VALUES
                ('t', '2026-12-22T10:00:00Z', '{"userMessageId":"1"}'),
                ('t', '2026-12-22T10:01:59Z', '{"userMessageId":"2"}');
            INSERT INTO orchestration_v2_projection_messages VALUES
                ('1', '{"createdBy":"user"}'), ('2', '{"createdBy":"agent"}');
            "#,
        )
        .unwrap();
}

fn states(store: &Store) -> Vec<(String, Ms)> {
    let rows = store.pending_states().unwrap();
    rows.into_iter().map(|row| (row.state, (row.time.end - row.time.start) / 1_000)).collect()
}

#[test]
fn a_rerun_adds_only_what_is_new() {
    let folder = tempfile::tempdir().unwrap();
    let project = folder.path().join("projects/p");
    std::fs::create_dir_all(project.join("s/subagents")).unwrap();
    let sources =
        Sources { transcripts: folder.path().join("projects"), t3: folder.path().join("t3.sqlite") };
    create_t3_database(&sources.t3);
    let first_turn = [prompt("10:00:00"), command("a", "10:00:10", "10:01:00")].join("\n");
    std::fs::write(project.join("s.jsonl"), &first_turn).unwrap();
    std::fs::write(project.join("s/subagents/agent-x.jsonl"), command("b", "10:00:20", "10:00:25")).unwrap();
    let mut store = Store::open(&folder.path().join("db.sqlite")).unwrap();

    let first = collect(&mut store, &sources, SLEEP_LOG, time("10:01:01.000"), false).unwrap();
    assert_eq!(first, Collected { files: 2, commands: 2 });
    // The command can still turn out to be followed by another one.
    assert_eq!(states(&store), [("model".to_owned(), 10)]);
    store.mark_states_sent(&store.pending_states().unwrap()).unwrap();
    let commands = store.pending_commands().unwrap();
    let summary: Vec<_> = commands.iter().map(|c| (c.agent.as_str(), c.names.as_str(), c.asleep)).collect();
    assert_eq!(summary, [("main", "git push", 10_000), ("subagent", "git push", 0)]);
    store.mark_commands_sent(&commands).unwrap();

    let second_turn = [first_turn, prompt("10:02:00"), command("c", "10:02:05", "10:02:10")].join("\n");
    std::fs::write(project.join("s.jsonl"), second_turn).unwrap();
    for rebuild in [false, true] {
        collect(&mut store, &sources, "", time("11:30:00"), rebuild).unwrap();
        let added = [
            ("command", 20),
            ("asleep", 10),
            ("command", 20),
            ("external", 60),
            ("model", 5),
            ("command", 5),
        ];
        assert_eq!(states(&store), added.map(|(state, seconds)| (state.to_owned(), seconds)));
        assert_eq!(store.pending_commands().unwrap().len(), 1);
    }
    let unchanged = collect(&mut store, &sources, "", time("11:31:00"), false).unwrap();
    assert_eq!(unchanged, Collected::default());
}
