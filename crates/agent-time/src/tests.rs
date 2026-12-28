use core::time::Duration;
use std::env::temp_dir;
use std::fs::{File, copy, create_dir_all, read_dir, read_to_string, write};
use std::io::{BufRead as _, BufReader, Read as _, Write as _};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::mpsc::{Receiver, channel};
use std::thread::spawn;
use std::time::UNIX_EPOCH;

use derive_more::{AsRef, Display, From};
use jiff::civil::Date;
use rusqlite::Connection;
use rusqlite::types::ValueRef;
use serde_json::{Value, from_slice, from_str, json, to_string_pretty};
use tempfile::{TempDir, tempdir};

use crate::error::Causes;
use crate::groups::Groups;
use crate::loki::Loki;
use crate::report::{Since, compare_with_t3, hours_by_state};
use crate::run::{Reading, Sources, collect, send};
use crate::sleep::SleepLog;
use crate::store::Store;
use crate::t3::T3Database;
use crate::time::{Interval, Moment};

#[derive(Clone, Copy, Display, From)]
struct Status(&'static str);

const ACCEPTED: Status = Status("204 No Content");
const REJECTED: Status = Status("400 Bad Request");

impl Status {
    fn answer(self, mut stream: TcpStream) {
        let is_accepted = self.0 == ACCEPTED.0;
        let reason = if is_accepted { "" } else { "reason" };
        let length = reason.len();
        write!(
            stream,
            "HTTP/1.1 {self}\r\nConnection: close\r\nContent-Length: {length}\r\n\r\n{reason}"
        )
        .unwrap();
    }
}

#[derive(Clone, Copy, From)]
struct Text<'text>(&'text str);

#[derive(AsRef, From)]
#[as_ref(Path)]
struct Place(PathBuf);

#[derive(AsRef, From)]
#[as_ref(str)]
struct Contents(String);

struct Answers(Vec<Status>);

struct FakeLoki {
    loki: Loki,
    requests: Receiver<Value>,
}

impl FakeLoki {
    fn answering(answers: Answers) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let (sender, requests) = channel();
        drop(spawn(move || {
            for status in answers.0 {
                let (stream, _) = listener.accept().unwrap();
                sender.send(request(&stream)).unwrap();
                status.answer(stream);
            }
        }));
        Self {
            loki: Loki {
                endpoint: format!("http://{address}/loki/api/v1/push").into(),
                user: "42".to_owned().into(),
                token: "token".to_owned().into(),
                host: "mac".into(),
            },
            requests,
        }
    }
}

fn request(stream: &TcpStream) -> Value {
    let mut reader = BufReader::new(stream);
    let head: Vec<String> = reader
        .by_ref()
        .lines()
        .map(Result::unwrap)
        .take_while(|line| !line.is_empty())
        .collect();
    let header = |name: &str| {
        head.iter()
            .filter_map(|line| line.split_once(": "))
            .find(|(key, _)| key.eq_ignore_ascii_case(name))
            .map(|(_, value)| value.to_owned())
    };
    let mut body = vec![0; header("content-length").unwrap().parse().unwrap()];
    reader.read_exact(&mut body).unwrap();
    json!({
        "request": head[0],
        "authorization": header("authorization"),
        "content-type": header("content-type"),
        "body": from_slice::<Value>(&body).unwrap(),
    })
}

fn time(text: Text<'_>) -> Moment {
    format!("2026-12-{}Z", text.0).parse().unwrap()
}

fn golden(name: Text<'_>) -> Place {
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/golden");
    Place(Path::new(folder).join(name.0))
}

fn golden_text(name: Text<'_>) -> Contents {
    Contents(read_to_string(golden(name)).unwrap())
}

fn copy_folder(from: &Place, to: &Place) {
    create_dir_all(to).unwrap();
    for entry in read_dir(from).unwrap().map(Result::unwrap) {
        let target = Place(to.0.join(entry.file_name()));
        if entry.file_type().unwrap().is_dir() {
            copy_folder(&Place(entry.path()), &target);
        } else {
            let size = copy(entry.path(), &target).unwrap();
            let age = Duration::from_millis(size.saturating_add(1_790_000_000_000));
            File::options()
                .write(true)
                .open(&target)
                .unwrap()
                .set_modified(UNIX_EPOCH.checked_add(age).unwrap())
                .unwrap();
        }
    }
}

struct Mac {
    folder: TempDir,
    sources: Sources,
    store: Store,
}

struct Step {
    name: Text<'static>,
    transcripts: Option<Text<'static>>,
    log: SleepLog,
    now: Moment,
    reading: Reading,
    answers: Option<Answers>,
}

impl Mac {
    fn new() -> Self {
        let folder = tempdir().unwrap();
        let t3 = folder.path().join("t3.sqlite");
        let sql = golden_text("t3.sql".into());
        Connection::open(&t3)
            .unwrap()
            .execute_batch(sql.as_ref())
            .unwrap();
        Self {
            sources: Sources {
                transcripts: folder.path().join("projects").into(),
                t3: t3.into(),
            },
            store: Store::open(folder.path().join("data/db.sqlite").into()).unwrap(),
            folder,
        }
    }

    fn table(&self, name: Text<'_>) -> Value {
        let connection = Connection::open(self.folder.path().join("data/db.sqlite")).unwrap();
        let root = format!("{}/", self.sources.transcripts);
        let mut query = connection
            .prepare(&format!("SELECT * FROM {} ORDER BY 1, 2", name.0))
            .unwrap();
        let columns = query.column_count();
        query
            .query_map([], |row| {
                let cells: Vec<Value> = (0..columns)
                    .map(|column| match row.get_ref(column).unwrap() {
                        ValueRef::Integer(number) => json!(number),
                        ValueRef::Text(text) => {
                            json!(String::from_utf8_lossy(text).replace(&root, ""))
                        }
                        ValueRef::Null | ValueRef::Real(_) | ValueRef::Blob(_) => Value::Null,
                    })
                    .collect();
                Ok(json!(json!(cells).to_string()))
            })
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    fn take(&self, step: Step) -> Value {
        if let Some(transcripts) = step.transcripts {
            copy_folder(
                &golden(transcripts),
                &Place(self.folder.path().join("projects")),
            );
        }
        let collected = collect(
            &self.store,
            &self.sources,
            &step.log,
            step.now,
            step.reading,
        )
        .unwrap();
        let (sent, requests) = step.answers.map_or((Value::Null, Vec::new()), |answers| {
            let fake = FakeLoki::answering(answers);
            let sent = match send(&self.store, &fake.loki, step.now) {
                Ok(count) => json!(count.to_string()),
                Err(error) => json!(format!("{error}{}", Causes::from(&error))),
            };
            (sent, fake.requests.iter().collect())
        });
        json!({
            "step": step.name.0,
            "collected": collected.to_string(),
            "sent": sent,
            "requests": requests,
            "tables": {
                "files": self.table("files".into()),
                "states": self.table("states".into()),
                "commands": self.table("commands".into()),
                "sleep_events": self.table("sleep_events".into()),
                "sleep_coverage": self.table("sleep_coverage".into()),
            },
        })
    }

    fn write_transcript(&self, name: Text<'_>, rows: &Contents) {
        let file = self.folder.path().join("projects/p").join(name.0);
        create_dir_all(file.parent().unwrap()).unwrap();
        write(file, &rows.0).unwrap();
    }

    fn collect(&self, log: &SleepLog, now: Moment, reading: Reading) -> Contents {
        let collected = collect(&self.store, &self.sources, log, now, reading).unwrap();
        Contents(collected.to_string())
    }

    fn pending_states(&self) -> Contents {
        let rows = self.store.pending_states().unwrap();
        let states: Vec<String> = rows
            .into_iter()
            .map(|row| format!("{} {}", row.state, row.time.length()))
            .collect();
        Contents(states.join(", "))
    }

    fn pending_commands(&self) -> Contents {
        let rows = self.store.pending_commands().unwrap();
        let commands: Vec<String> = rows
            .into_iter()
            .map(|row| format!("{} {} {}", row.agent, row.names, row.asleep))
            .collect();
        Contents(commands.join(", "))
    }

    fn mark_all_sent(&self) {
        for batch in self.store.pending_states().unwrap().batches() {
            self.store.mark_states_sent(&batch).unwrap();
        }
        for batch in self.store.pending_commands().unwrap().batches() {
            self.store.mark_commands_sent(&batch).unwrap();
        }
    }
}

fn steps() -> impl Iterator<Item = Step> {
    let step = |name: &'static str, now: &str, answers: Option<Vec<Status>>| Step {
        name: name.into(),
        transcripts: None,
        log: "".into(),
        now: time(now.into()),
        reading: Reading::ChangedFiles,
        answers: answers.map(Answers),
    };
    let first = || SleepLog::from(golden_text("sleep-first.txt".into()).0);
    let second = || SleepLog::from(golden_text("sleep-second.txt".into()).0);
    [
        Step {
            transcripts: Some("first".into()),
            log: first(),
            ..step("only save", "22T10:58:30", None)
        },
        Step {
            log: first(),
            ..step(
                "states rejected",
                "22T10:58:40",
                Some(vec![REJECTED, ACCEPTED]),
            )
        },
        step("commands offline", "22T10:58:50", Some(vec![ACCEPTED])),
        step("nothing new", "22T10:59:00", Some(vec![])),
        Step {
            transcripts: Some("second".into()),
            log: second(),
            ..step(
                "sender pending",
                "22T12:00:20",
                Some(vec![ACCEPTED, ACCEPTED]),
            )
        },
        Step {
            log: second(),
            ..step("sender known", "22T15:30:04", Some(vec![ACCEPTED]))
        },
        Step {
            log: second(),
            reading: Reading::AllFiles,
            ..step("rebuild", "22T17:00:00", Some(vec![ACCEPTED]))
        },
        Step {
            reading: Reading::AllFiles,
            ..step("too old", "31T00:00:00", Some(vec![]))
        },
    ]
    .into_iter()
}

#[test]
fn runs_save_and_send_what_the_golden_file_says() {
    let mac = Mac::new();
    let taken: Vec<Value> = steps().map(|step| mac.take(step)).collect();
    let day = Interval {
        start: time("22T09:00:30".into()),
        end: time("22T15:00:00".into()),
    };
    let report = hours_by_state(&mac.store, day).unwrap().to_string();
    let t3 = T3Database::open(mac.sources.t3.clone()).unwrap();
    let compare = |since: &str| {
        compare_with_t3(&mac.store, &t3, Since::from(since.parse::<Date>().unwrap()))
            .map_or_else(|error| error.to_string(), |compared| compared.to_string())
    };
    let calls = mac.store.calls_since(Moment::default()).unwrap();
    let actual = json!({
        "schema": mac.table("sqlite_master".into()),
        "steps": taken,
        "report": report.lines().collect::<Vec<_>>(),
        "compare": compare("2026-12-21"),
        "compare nothing": compare("2027-01-01"),
        "group": Groups::from(calls).of(&"ls | cargo test".into()).to_string(),
    });
    let expected: Value =
        from_str(&read_to_string(golden("expected.json".into())).unwrap()).unwrap();
    let written = temp_dir().join("agent-time-golden.json");
    write(&written, to_string_pretty(&actual).unwrap()).unwrap();
    assert!(
        actual == expected,
        "compare tests/golden/expected.json with {}",
        written.display()
    );
}

fn prompt(at: Text<'_>) -> Contents {
    Contents(format!(
        r#"{{"type":"user","sessionId":"s1","cwd":"/U/m/Git/app","timestamp":"2026-12-22T{}Z","turnOrigin":"sdk","message":{{"content":"secret prompt"}}}}"#,
        at.0
    ))
}

fn command(id: Text<'_>, start: Text<'_>, end: Text<'_>) -> Contents {
    Contents(format!(
        r#"{{"type":"assistant","sessionId":"s1","cwd":"/U/m/Git/app","timestamp":"2026-12-22T{}Z","message":{{"content":[{{"type":"tool_use","id":"{id}","name":"Bash","input":{{"command":"git push origin secret"}}}}]}}}}
{{"type":"user","sessionId":"s1","timestamp":"2026-12-22T{}Z","message":{{"content":[{{"type":"tool_result","tool_use_id":"{id}"}}]}}}}"#,
        start.0,
        end.0,
        id = id.0
    ))
}

#[test]
fn a_rerun_adds_only_what_is_new() {
    let mac = Mac::new();
    let sleep_log = SleepLog::from(
        "\
2026-12-22 09:00:00 +0000 Assertions          \tPID 1
2026-12-22 10:30:30 +0000 Sleep               \tEntering Sleep state
2026-12-22 10:30:40 +0000 Wake                \tWake from Deep Idle
",
    );
    let first_turn = [
        prompt("10:30:00".into()).0,
        command("a".into(), "10:30:10".into(), "10:31:00".into()).0,
    ]
    .join("\n");
    mac.write_transcript("s1.jsonl".into(), &first_turn.clone().into());
    mac.write_transcript(
        "s1/subagents/agent-x.jsonl".into(),
        &command("b".into(), "10:30:20".into(), "10:30:25".into()),
    );
    let first = mac.collect(
        &sleep_log,
        time("22T10:31:01".into()),
        Reading::ChangedFiles,
    );
    assert_eq!(first.0, "Read 2 files with 2 commands");
    assert_eq!(mac.pending_states().0, "model 10.000");
    assert_eq!(
        mac.pending_commands().0,
        "main git push 10.000, subagent git push 0.000"
    );
    mac.mark_all_sent();

    let both_turns = [
        first_turn,
        prompt("10:40:02".into()).0,
        command("c".into(), "10:40:07".into(), "10:40:12".into()).0,
    ]
    .join("\n");
    mac.write_transcript("s1.jsonl".into(), &both_turns.into());
    for reading in [Reading::ChangedFiles, Reading::AllFiles] {
        drop(mac.collect(&"".into(), time("22T12:30:00".into()), reading));
        assert_eq!(
            mac.pending_states().0,
            "command 20.000, asleep 10.000, command 20.000, external 542.000, model 5.000, command 5.000"
        );
        assert_eq!(mac.pending_commands().0, "main git push 0.000");
    }
    let unchanged = mac.collect(
        &"".into(),
        time("22T12:31:00".into()),
        Reading::ChangedFiles,
    );
    assert_eq!(unchanged.0, "Read 0 files with 0 commands");
}
