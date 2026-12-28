use core::fmt::Display;
use std::fs::metadata;
use std::io::{Write as _, stdout};
use std::time::UNIX_EPOCH;

use derive_more::Display as DeriveDisplay;
use derive_more::From;
use glob::glob;
use rayon::ThreadPoolBuilder;
use rayon::iter::{IntoParallelRefIterator as _, ParallelIterator as _};

use crate::error::{Location, TrackError};
use crate::file::{FilePath, FileVersion, KnownFile, KnownFiles};
use crate::groups::Groups;
use crate::identity::{AgentName, ProjectName};
use crate::loki::{EventCount, Loki, PushError, Unreachable};
use crate::rows::{Batch, Rows};
use crate::sleep::{LoggedSleep, SleepLog};
use crate::status::Completeness;
use crate::store::{Session, Sleep, Store};
use crate::t3::{Senders, T3Database};
use crate::time::{Length, Moment};
use crate::timeline::Timeline;
use crate::transcript::Transcript;

pub(crate) struct Sources {
    pub transcripts: Location,
    pub t3: Location,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reading {
    ChangedFiles,
    AllFiles,
}

impl From<bool> for Reading {
    fn from(is_rebuild: bool) -> Self {
        if is_rebuild {
            Self::AllFiles
        } else {
            Self::ChangedFiles
        }
    }
}

#[derive(Clone, Copy, Debug, Default, DeriveDisplay, From, PartialEq, Eq)]
pub(crate) struct Count(usize);

#[derive(Clone, Copy, Debug, Default, DeriveDisplay, PartialEq, Eq)]
#[display("Read {files} files with {commands} commands")]
pub(crate) struct Collected {
    pub files: Count,
    pub commands: Count,
}

#[derive(Clone, Copy, Debug, DeriveDisplay, PartialEq, Eq)]
enum Role {
    #[display("main")]
    Main,
    #[display("subagent")]
    Subagent,
}

struct SourceFile {
    location: Location,
    path: FilePath,
    version: FileVersion,
    role: Role,
}

struct SourceFiles(Vec<SourceFile>);

struct Parsed<'files> {
    file: &'files SourceFile,
    transcript: Transcript,
    timeline: Timeline,
}

pub(crate) fn say(message: &impl Display) -> Result<(), TrackError> {
    writeln!(stdout(), "{message}")?;
    Ok(())
}

impl SourceFiles {
    fn below(root: &Location) -> Result<Self, TrackError> {
        let mut files = Vec::new();
        for (pattern, role) in [
            ("*/*.jsonl", Role::Main),
            ("*/*/subagents/**/*.jsonl", Role::Subagent),
        ] {
            let full = root.as_ref().join(pattern);
            for found in glob(full.to_str().ok_or(TrackError::PathNotUtf8)?)? {
                files.push(SourceFile::at(Location::from(found?), role)?);
            }
        }
        Ok(Self(files))
    }

    fn unknown_to(mut self, known: &KnownFiles) -> Self {
        self.0
            .retain(|file| !known.is_done(&file.path, file.version));
        self
    }
}

impl SourceFile {
    fn at(location: Location, role: Role) -> Result<Self, TrackError> {
        let found = metadata(location.as_ref())?;
        let modified = found.modified()?.duration_since(UNIX_EPOCH)?.as_millis();
        Ok(Self {
            path: FilePath::from(location.as_ref().to_string_lossy().into_owned()),
            version: FileVersion {
                size: i64::try_from(found.len())?.into(),
                modified: i64::try_from(modified)?.into(),
            },
            location,
            role,
        })
    }

    fn parse(
        &self,
        senders: &Senders,
        sleep: &Sleep,
        now: Moment,
    ) -> Result<Parsed<'_>, TrackError> {
        let transcript = Transcript::read(self.location.clone())?;
        let timeline = match self.role {
            Role::Main => Timeline::build(
                &transcript,
                |at| senders.sender(&transcript.session, at, now),
                &sleep.intervals,
                now,
            ),
            Role::Subagent => Timeline {
                completeness: Completeness::Complete,
                ..Timeline::default()
            },
        };
        Ok(Parsed {
            file: self,
            transcript,
            timeline,
        })
    }
}

impl Parsed<'_> {
    fn save(&self, store: &Store, sleep: &Sleep) -> Result<(), TrackError> {
        let session = Session {
            id: self.transcript.session.clone(),
            agent: AgentName::from(self.file.role.to_string()),
            project: ProjectName::from(&self.transcript.directory),
        };
        if self.file.role == Role::Main && !session.id.is_empty() {
            store.save_states(&session, &self.timeline.pieces, sleep)?;
        }
        store.save_commands(&session, &self.transcript.commands, sleep)?;
        store.save_file(&KnownFile {
            path: self.file.path.clone(),
            version: self.file.version,
            completeness: self.timeline.completeness,
        })
    }
}

pub(crate) fn collect(
    store: &Store,
    sources: &Sources,
    sleep_log: &SleepLog,
    now: Moment,
    reading: Reading,
) -> Result<Collected, TrackError> {
    store.transaction(|open| open.save_sleep_log(&LoggedSleep::from(sleep_log), now))?;
    let sleep = store.sleep(now)?;
    let known = store.files()?;
    let all = SourceFiles::below(&sources.transcripts)?;
    let files = match reading {
        Reading::ChangedFiles => all.unknown_to(&known),
        Reading::AllFiles => all,
    };
    let senders = T3Database::open(sources.t3.clone())?.senders()?;
    let pool = ThreadPoolBuilder::new().num_threads(4).build()?;
    let mut commands = 0_usize;
    for chunk in files.0.chunks(64) {
        let parsed = pool.install(|| {
            chunk
                .par_iter()
                .map(|file| file.parse(&senders, &sleep, now))
                .collect::<Result<Vec<_>, _>>()
        })?;
        store.transaction(|open| parsed.iter().try_for_each(|file| file.save(open, &sleep)))?;
        commands = parsed
            .iter()
            .map(|file| (&file.transcript.commands).into_iter().count())
            .fold(commands, usize::saturating_add);
    }
    Ok(Collected {
        files: Count(files.0.len()),
        commands: Count(commands),
    })
}

#[derive(Default)]
struct Shipment {
    sent: EventCount,
    rejection: Option<TrackError>,
}

enum Connection {
    Online,
    Offline(Unreachable),
}

impl Shipment {
    fn deliver<Entry>(
        &mut self,
        rows: &Rows<Entry>,
        push: impl Fn(&Batch<'_, Entry>) -> Result<(), PushError>,
        mark_sent: impl Fn(&Batch<'_, Entry>) -> Result<(), TrackError>,
    ) -> Result<Connection, TrackError> {
        for batch in rows.batches() {
            match push(&batch) {
                Ok(()) => {
                    mark_sent(&batch)?;
                    self.sent = self.sent.plus(batch.count());
                }
                Err(PushError::Offline(reason)) => return Ok(Connection::Offline(reason)),
                Err(PushError::Rejected(error)) => {
                    let _: &mut TrackError = self.rejection.get_or_insert(error);
                }
            }
        }
        Ok(Connection::Online)
    }

    fn finish(self) -> Result<EventCount, TrackError> {
        self.rejection.map_or(Ok(self.sent), |error| {
            Err(TrackError::PartlySent(self.sent, Box::new(error)))
        })
    }
}

fn offline(sent: EventCount, reason: &Unreachable) -> Result<EventCount, TrackError> {
    say(&format_args!(
        "Could not reach Loki, so the next run sends the rest: {reason}"
    ))?;
    Ok(sent)
}

pub(crate) fn send(store: &Store, loki: &Loki, now: Moment) -> Result<EventCount, TrackError> {
    let limit = Length::of_days::<7>().minus(Length::of_minutes::<10>());
    store.skip_older_than(now.minus(limit))?;
    let mut shipment = Shipment::default();
    let states = store.pending_states()?;
    if let Connection::Offline(reason) = shipment.deliver(
        &states,
        |batch| loki.push_states(batch),
        |batch| store.mark_states_sent(batch),
    )? {
        return offline(shipment.sent, &reason);
    }
    let commands = store.pending_commands()?;
    let groups = Groups::from(store.calls_since(now.minus(Length::of_days::<30>()))?);
    if let Connection::Offline(reason) = shipment.deliver(
        &commands,
        |batch| loki.push_commands(&groups, batch),
        |batch| store.mark_commands_sent(batch),
    )? {
        return offline(shipment.sent, &reason);
    }
    shipment.finish()
}
