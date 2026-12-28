use agent_time::groups::Groups;
use agent_time::loki::Loki;
use agent_time::run::{Sources, collect, send};
use agent_time::store::Store;
use agent_time::transcript::parse_time;
use agent_time::{Interval, Ms, report};
use rusqlite::Connection;
use rusqlite::types::ValueRef;
use serde_json::{Value, json};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::mpsc;

const SCHEMA: [&str; 1] = ["sqlite_master"];
const TABLES: [&str; 5] = ["files", "states", "commands", "sleep_events", "sleep_coverage"];

fn time(text: &str) -> Ms {
    parse_time(&format!("2026-12-{text}Z")).unwrap()
}

/// A Loki that gives these answers, one per request, and then stops listening.
struct FakeLoki {
    loki: Loki,
    requests: mpsc::Receiver<Value>,
}

impl FakeLoki {
    fn answering(statuses: &'static [&'static str]) -> Self {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/loki/api/v1/push", listener.local_addr().unwrap());
        let (sender, requests) = mpsc::channel();
        std::thread::spawn(move || {
            for status in statuses {
                let (mut stream, _) = listener.accept().unwrap();
                sender.send(request(&stream)).unwrap();
                let length = if status.starts_with("204") { 0 } else { 6 };
                write!(stream, "HTTP/1.1 {status}\r\nConnection: close\r\nContent-Length: {length}\r\n\r\n")
                    .unwrap();
                stream.write_all(&b"reason"[..length]).unwrap();
            }
        });
        Self { loki: Loki { url, user: "42".to_owned(), token: "token".to_owned() }, requests }
    }
}

fn request(stream: &std::net::TcpStream) -> Value {
    let mut reader = BufReader::new(stream);
    let mut head = Vec::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        if line.trim().is_empty() {
            break;
        }
        head.push(line.trim().to_owned());
    }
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
        "body": serde_json::from_slice::<Value>(&body).unwrap(),
    })
}

fn golden(name: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden").join(name)
}

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for entry in std::fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy(&entry.path(), &target);
        } else {
            std::fs::copy(entry.path(), &target).unwrap();
            let size = entry.metadata().unwrap().len();
            let modified = std::time::UNIX_EPOCH + std::time::Duration::from_millis(1_790_000_000_000 + size);
            std::fs::File::options().write(true).open(&target).unwrap().set_modified(modified).unwrap();
        }
    }
}

/// Each row is JSON in a string, so that a difference is one line.
fn tables(db: &Path, root: &Path, names: &[&str]) -> Value {
    let connection = Connection::open(db).unwrap();
    let root = format!("{}/", root.display());
    names
        .iter()
        .map(|table| {
            let mut query = connection.prepare(&format!("SELECT * FROM {table} ORDER BY 1, 2")).unwrap();
            let columns = query.column_count();
            let rows: Vec<Value> = query
                .query_map([], |row| {
                    (0..columns)
                        .map(|column| {
                            Ok(match row.get_ref(column)? {
                                ValueRef::Integer(number) => json!(number),
                                ValueRef::Text(text) => {
                                    json!(String::from_utf8_lossy(text).replace(&root, ""))
                                }
                                _ => Value::Null,
                            })
                        })
                        .collect::<Result<Value, _>>()
                        .map(|row| json!(row.to_string()))
                })
                .unwrap()
                .collect::<Result<_, _>>()
                .unwrap();
            ((*table).to_owned(), Value::Array(rows))
        })
        .collect()
}

#[test]
fn runs_save_and_send_the_same_as_before() {
    let folder = tempfile::tempdir().unwrap();
    let sources =
        Sources { transcripts: folder.path().join("projects"), t3: folder.path().join("t3.sqlite") };
    let sql = std::fs::read_to_string(golden("t3.sql")).unwrap();
    Connection::open(&sources.t3).unwrap().execute_batch(&sql).unwrap();
    let db = folder.path().join("data/db.sqlite");
    let mut store = Store::open(&db).unwrap();
    let logs =
        ["sleep-first.txt", "sleep-second.txt"].map(|name| std::fs::read_to_string(golden(name)).unwrap());
    let mut steps = Vec::new();
    let mut step = |store: &mut Store,
                    name: &str,
                    transcripts: &str,
                    log: &str,
                    now: Ms,
                    rebuild,
                    answers: Option<&'static [&'static str]>| {
        if !transcripts.is_empty() {
            copy(&golden(transcripts), &sources.transcripts);
        }
        let collected = collect(store, &sources, log, now, rebuild).unwrap();
        let mut sent = Value::Null;
        let mut requests = Vec::new();
        if let Some(answers) = answers {
            let fake = FakeLoki::answering(answers);
            sent = match send(store, &fake.loki, "mac", now) {
                Ok(count) => json!(count),
                Err(error) => json!(error.chain().map(ToString::to_string).collect::<Vec<_>>()),
            };
            requests = fake.requests.iter().collect();
        }
        steps.push(json!({
            "step": name,
            "files": collected.files,
            "commands": collected.commands,
            "sent": sent,
            "requests": requests,
            "tables": tables(&db, &sources.transcripts, &TABLES),
        }));
    };
    let [first, second] = &logs;
    const OK: &str = "204 No Content";
    const BAD: &str = "400 Bad Request";
    step(&mut store, "only save", "first", first, time("22T10:58:30"), false, None);
    step(&mut store, "states rejected", "", first, time("22T10:58:40"), false, Some(&[BAD, OK]));
    step(&mut store, "commands offline", "", "", time("22T10:58:50"), false, Some(&[OK]));
    step(&mut store, "nothing new", "", "", time("22T10:59:00"), false, Some(&[]));
    step(&mut store, "sender pending", "second", second, time("22T12:00:20"), false, Some(&[OK, OK]));
    step(&mut store, "sender known", "", second, time("22T15:30:04"), false, Some(&[OK]));
    step(&mut store, "rebuild", "", second, time("22T17:00:00"), true, Some(&[OK]));
    step(&mut store, "too old", "", "", time("31T00:00:00"), true, Some(&[]));

    let day = Interval { start: time("22T09:00:30"), end: time("22T15:00:00") };
    let actual = json!({
        "schema": tables(&db, &sources.transcripts, &SCHEMA),
        "steps": steps,
        "report": report::hours_by_state(&store, day).unwrap().lines().collect::<Vec<_>>(),
        "compare": report::compare_with_t3(&store, &sources.t3, "2026-12-21").unwrap(),
        "compare nothing": report::compare_with_t3(&store, &sources.t3, "2027-01-01").unwrap_err().to_string(),
        "group": Groups::new(store.calls_since(0).unwrap()).of("ls | cargo test"),
    });
    let path = golden("expected.json");
    if std::env::var_os("RECORD").is_some() {
        std::fs::write(&path, serde_json::to_string_pretty(&actual).unwrap() + "\n").unwrap();
    }
    let expected: Value = serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    assert_eq!(actual, expected);
}
