use core::time::Duration;
use std::collections::BTreeSet;
use std::sync::mpsc::{Receiver, channel};
use std::time::Instant;

use notify::event::EventKind;
use notify::{Event, RecursiveMode, Result as NotifyResult, Watcher as _, recommended_watcher};

use crate::directory::Site;
use crate::error::RunError;
use crate::failure::Outcome;
use crate::job::Job;

pub(crate) fn watch(job: &Job) -> Result<Outcome, RunError> {
    job.require_separate_directories()?;
    let (sender, events) = channel();
    let mut watcher = recommended_watcher(sender)?;
    watcher.watch(job.input_dir.root().as_ref(), RecursiveMode::Recursive)?;
    compile(job);
    job.journal.info(&format_args!(
        "Watching {} for changes",
        job.input_dir.root()
    ));
    while !job.interrupt.is_raised() {
        let changes = Changes::settled(&events, &job.input_dir.root());
        if !changes.0.is_empty() {
            job.journal.info(&format_args!(
                "Recompiling after {} change(s)",
                changes.0.len()
            ));
            compile(job);
        }
    }
    Ok(Outcome::Clean)
}

fn compile(job: &Job) {
    match job.run() {
        Ok(_) | Err(RunError::Interrupted) => {}
        Err(error) => job
            .journal
            .error(&format_args!("Compile failed; still watching: {error}")),
    }
}

#[derive(Default)]
struct Changes(BTreeSet<Site>);

impl Changes {
    fn settled(events: &Receiver<NotifyResult<Event>>, root: &Site) -> Self {
        let mut changes = Self::default();
        let Ok(first) = events.recv_timeout(Duration::from_millis(200)) else {
            return changes;
        };
        changes.absorb(first, root);
        let started = Instant::now();
        while started.elapsed() < Duration::from_millis(300)
            && let Ok(event) = events.recv_timeout(Duration::from_millis(50))
        {
            changes.absorb(event, root);
        }
        changes
    }

    fn absorb(&mut self, notified: NotifyResult<Event>, root: &Site) {
        let missed_nothing = |event: &Event| !event.need_rescan();
        let Some(event) = notified.ok().filter(missed_nothing) else {
            self.0.extend([root.clone()]);
            return;
        };
        let is_change = matches!(
            event.kind,
            EventKind::Create(_) | EventKind::Remove(_) | EventKind::Modify(_)
        );
        if is_change {
            self.0.extend(
                event
                    .paths
                    .into_iter()
                    .map(Site::from)
                    .filter(|site| !site.is_editor_or_tool_file()),
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;
    use std::sync::mpsc::channel;

    use notify::event::{EventKind, Flag};
    use notify::{Error as NotifyError, Event, Result as NotifyResult};

    use super::Changes;
    use crate::directory::Site;

    fn is_a_change(notified: NotifyResult<Event>) -> bool {
        let (sender, events) = channel();
        sender.send(notified).unwrap();
        let root = Site::from(PathBuf::from("in"));
        !Changes::settled(&events, &root).0.is_empty()
    }

    #[test]
    fn events_the_watcher_missed_count_as_a_change() {
        assert!(is_a_change(Err(NotifyError::generic("lost"))));
        assert!(is_a_change(Ok(
            Event::new(EventKind::Other).set_flag(Flag::Rescan)
        )));
        assert!(!is_a_change(Ok(Event::new(EventKind::Other))));
    }
}
