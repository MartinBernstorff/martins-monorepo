//! Turns a transcript into consecutive pieces of time, each in exactly one state.

use crate::transcript::{Origin, ToolKind, Transcript};
use crate::{Interval, Ms};

const HOUR: Ms = 3_600_000;
/// A turn that stops without saying so counts as ended after this long, or later with a call running.
const SILENCE: Ms = HOUR;
const SILENCE_IN_CALL: Ms = 24 * HOUR;

/// In order of precedence.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum State {
    Asleep,
    Human,
    Command,
    Subagent,
    Background,
    Tool,
    Retry,
    External,
    /// Between turns, when nothing recorded who sent the next message.
    Unknown,
    Model,
}

impl State {
    pub fn name(self) -> &'static str {
        match self {
            Self::Asleep => "asleep",
            Self::Human => "human",
            Self::Command => "command",
            Self::Subagent => "subagent",
            Self::Background => "background",
            Self::Tool => "tool",
            Self::Retry => "retry",
            Self::External => "external",
            Self::Unknown => "unknown",
            Self::Model => "model",
        }
    }
}

impl From<ToolKind> for State {
    fn from(kind: ToolKind) -> Self {
        match kind {
            ToolKind::Human => Self::Human,
            ToolKind::Command => Self::Command,
            ToolKind::Subagent => Self::Subagent,
            ToolKind::Background => Self::Background,
            ToolKind::Other => Self::Tool,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sender {
    Human,
    External,
    Unknown,
    /// Not recorded yet, but it can still be.
    Pending,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Piece {
    pub time: Interval,
    pub state: State,
    /// Length of the whole wait this is a piece of, including sleep and before splitting.
    pub wait: Ms,
    pub branch: String,
    /// What a `background` piece was waiting for, when known.
    pub commands: Vec<String>,
}

#[derive(Debug, Default, PartialEq)]
pub struct Timeline {
    pub pieces: Vec<Piece>,
    /// Whether everything up to the last activity is included.
    pub complete: bool,
}

/// `sender` says who sent the T3 message that arrived at a given time.
pub fn build(
    transcript: &Transcript,
    sender: impl Fn(Ms) -> Sender,
    sleeps: &[Interval],
    now: Ms,
) -> Timeline {
    let activity = &transcript.activity;
    let mut segments: Vec<Piece> = Vec::new();
    let mut complete = true;
    for (n, prompt) in transcript.prompts.iter().enumerate() {
        let next = transcript.prompts.get(n + 1);
        let from = activity.partition_point(|at| *at < prompt.at);
        let to = next.map_or(activity.len(), |next| activity.partition_point(|at| *at < next.at));
        let end = if to > from { activity[to - 1] } else { prompt.at };
        let turn = turn_segments(transcript, Interval { start: prompt.at, end }, &prompt.branch);
        let Some(next) = next else {
            let silence = now - end;
            let ended = if transcript.open_calls.iter().any(|start| *start >= prompt.at) {
                silence > SILENCE_IN_CALL
            } else {
                transcript.turn_ended || silence > SILENCE
            };
            // The last segment of a running turn can still grow, and an open call covers what follows it.
            let limit =
                transcript.open_calls.iter().copied().chain([end]).filter(|at| *at >= prompt.at).min();
            segments
                .extend(turn.into_iter().filter(|piece| ended || limit.is_none_or(|at| piece.time.end < at)));
            complete = ended;
            break;
        };
        segments.extend(turn);
        let state = match next.origin {
            Origin::Human => State::Human,
            Origin::TaskNotification => State::Background,
            Origin::Automatic => State::External,
            Origin::T3 => match sender(next.at) {
                Sender::Human => State::Human,
                Sender::External => State::External,
                Sender::Unknown => State::Unknown,
                Sender::Pending => {
                    complete = false;
                    break;
                }
            },
        };
        let time = Interval { start: end, end: next.at };
        segments.push(Piece {
            time,
            state,
            wait: time.end - time.start,
            branch: prompt.branch.clone(),
            commands: next.finished.clone(),
        });
    }
    let pieces = segments
        .into_iter()
        .flat_map(|piece| with_sleep(piece, sleeps))
        .flat_map(split_at_hours)
        .filter(|piece| piece.time.end > piece.time.start)
        .collect();
    Timeline { pieces, complete }
}

fn turn_segments(transcript: &Transcript, turn: Interval, branch: &str) -> Vec<Piece> {
    let calls = transcript.calls.iter().map(|call| (call.time, State::from(call.kind)));
    let retries = transcript.retries.iter().map(|time| (*time, State::Retry));
    let layers: Vec<(Interval, State)> =
        calls.chain(retries).filter(|(time, _)| time.start < turn.end && time.end > turn.start).collect();
    let mut cuts: Vec<Ms> = layers
        .iter()
        .flat_map(|(time, _)| [time.start, time.end])
        .filter(|at| (turn.start..=turn.end).contains(at))
        .chain([turn.start, turn.end])
        .collect();
    cuts.sort_unstable();
    cuts.dedup();
    let mut pieces: Vec<Piece> = Vec::new();
    for cut in cuts.windows(2) {
        let time = Interval { start: cut[0], end: cut[1] };
        let state = layers
            .iter()
            .filter(|(layer, _)| layer.start <= time.start && layer.end >= time.end)
            .map(|(_, state)| *state)
            .min()
            .unwrap_or(State::Model);
        match pieces.last_mut() {
            Some(last) if last.state == state => last.time.end = time.end,
            _ => pieces.push(Piece { time, state, wait: 0, branch: branch.to_owned(), commands: Vec::new() }),
        }
    }
    for piece in &mut pieces {
        piece.wait = piece.time.end - piece.time.start;
    }
    pieces
}

fn with_sleep(piece: Piece, sleeps: &[Interval]) -> Vec<Piece> {
    let mut pieces = Vec::new();
    let mut at = piece.time.start;
    let from = sleeps.partition_point(|sleep| sleep.end <= piece.time.start);
    let part = |start, end, state| Piece { time: Interval { start, end }, state, ..piece.clone() };
    for sleep in sleeps[from..].iter().take_while(|sleep| sleep.start < piece.time.end) {
        let start = sleep.start.max(at);
        let end = sleep.end.min(piece.time.end);
        pieces.push(part(at, start, piece.state));
        pieces.push(Piece { commands: Vec::new(), ..part(start, end, State::Asleep) });
        at = end;
    }
    pieces.push(part(at, piece.time.end, piece.state));
    pieces
}

fn split_at_hours(piece: Piece) -> impl Iterator<Item = Piece> {
    let Interval { start, end } = piece.time;
    let first_hour = start.div_euclid(HOUR);
    (first_hour..=end.div_euclid(HOUR)).map(move |hour| Piece {
        time: Interval { start: start.max(hour * HOUR), end: end.min((hour + 1) * HOUR) },
        ..piece.clone()
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::transcript::{Prompt, ToolCall};

    const NOW: Ms = 100 * HOUR;

    fn span(start: Ms, end: Ms) -> Interval {
        Interval { start, end }
    }

    fn prompt(at: Ms, origin: Origin) -> Prompt {
        Prompt { at, origin, branch: "main".to_owned(), finished: Vec::new() }
    }

    fn call(kind: ToolKind, start: Ms, end: Ms) -> ToolCall {
        ToolCall { kind, time: span(start, end) }
    }

    /// One ended turn from 0 to 100, unless the test changes it.
    fn turn() -> Transcript {
        Transcript {
            prompts: vec![prompt(0, Origin::Human)],
            activity: vec![1, 100],
            turn_ended: true,
            ..Transcript::default()
        }
    }

    fn states(timeline: &Timeline) -> Vec<(Ms, Ms, State)> {
        timeline.pieces.iter().map(|p| (p.time.start, p.time.end, p.state)).collect()
    }

    fn unused(_: Ms) -> Sender {
        panic!("asked T3 about a message it did not send")
    }

    #[test]
    fn the_first_matching_state_wins() {
        let mut transcript = turn();
        transcript.calls = vec![
            call(ToolKind::Other, 10, 90),
            call(ToolKind::Background, 20, 80),
            call(ToolKind::Subagent, 30, 70),
            call(ToolKind::Command, 40, 60),
            call(ToolKind::Human, 50, 55),
        ];
        transcript.retries = vec![span(5, 15)];
        let timeline = build(&transcript, unused, &[span(52, 53)], NOW);
        assert_eq!(
            states(&timeline),
            [
                (0, 5, State::Model),
                (5, 10, State::Retry),
                (10, 20, State::Tool),
                (20, 30, State::Background),
                (30, 40, State::Subagent),
                (40, 50, State::Command),
                (50, 52, State::Human),
                (52, 53, State::Asleep),
                (53, 55, State::Human),
                (55, 60, State::Command),
                (60, 70, State::Subagent),
                (70, 80, State::Background),
                (80, 90, State::Tool),
                (90, 100, State::Model),
            ]
        );
    }

    #[test]
    fn parallel_calls_count_once() {
        let mut transcript = turn();
        transcript.calls = vec![call(ToolKind::Command, 10, 50), call(ToolKind::Command, 20, 80)];
        assert_eq!(
            states(&build(&transcript, unused, &[], NOW)),
            [(0, 10, State::Model), (10, 80, State::Command), (80, 100, State::Model)]
        );
    }

    #[test]
    fn the_next_sender_decides_the_state_between_turns() {
        let gap = |origin, sender: Sender| {
            let mut transcript = turn();
            transcript.prompts.push(prompt(300, origin));
            transcript.activity.push(400);
            let timeline = build(
                &transcript,
                |at| {
                    assert_eq!(at, 300);
                    sender
                },
                &[],
                NOW,
            );
            states(&timeline)[1]
        };
        assert_eq!(gap(Origin::Human, Sender::Unknown), (100, 300, State::Human));
        assert_eq!(gap(Origin::TaskNotification, Sender::Unknown), (100, 300, State::Background));
        assert_eq!(gap(Origin::Automatic, Sender::Unknown), (100, 300, State::External));
        assert_eq!(gap(Origin::T3, Sender::Human), (100, 300, State::Human));
        assert_eq!(gap(Origin::T3, Sender::External), (100, 300, State::External));
        assert_eq!(gap(Origin::T3, Sender::Unknown), (100, 300, State::Unknown));
    }

    #[test]
    fn a_background_wait_has_the_command_but_sleep_does_not() {
        let mut transcript = turn();
        let finished = vec!["pytest".to_owned()];
        transcript.prompts.push(Prompt { finished, ..prompt(300, Origin::TaskNotification) });
        let timeline = build(&transcript, unused, &[span(150, 200)], NOW);
        let commands: Vec<_> = timeline.pieces.iter().map(|p| (p.state, p.commands.join(" | "))).collect();
        assert_eq!(
            commands,
            [
                (State::Model, String::new()),
                (State::Background, "pytest".to_owned()),
                (State::Asleep, String::new()),
                (State::Background, "pytest".to_owned()),
            ]
        );
    }

    #[test]
    fn stops_at_a_sender_that_can_still_become_known() {
        let mut transcript = turn();
        transcript.prompts.push(prompt(300, Origin::T3));
        transcript.activity.push(400);
        let timeline = build(&transcript, |_| Sender::Pending, &[], NOW);
        assert_eq!(states(&timeline), [(0, 100, State::Model)]);
        assert!(!timeline.complete);
    }

    #[test]
    fn splits_waits_at_the_hour_and_keeps_their_length() {
        let mut transcript = turn();
        transcript.prompts.push(prompt(2 * HOUR + 50, Origin::Human));
        let timeline = build(&transcript, unused, &[span(HOUR + 10, 2 * HOUR)], NOW);
        assert_eq!(
            states(&timeline)[1..],
            [
                (100, HOUR, State::Human),
                (HOUR, HOUR + 10, State::Human),
                (HOUR + 10, 2 * HOUR, State::Asleep),
                (2 * HOUR, 2 * HOUR + 50, State::Human),
            ]
        );
        assert!(timeline.pieces[1..].iter().all(|piece| piece.wait == 2 * HOUR - 50));
    }

    #[test]
    fn a_running_turn_only_reports_what_cannot_change() {
        let mut transcript = turn();
        transcript.turn_ended = false;
        transcript.calls = vec![call(ToolKind::Command, 10, 50)];
        let settled = [(0, 10, State::Model), (10, 50, State::Command)];
        let timeline = build(&transcript, unused, &[], 200);
        assert_eq!((states(&timeline).as_slice(), timeline.complete), (settled.as_slice(), false));

        transcript.open_calls = vec![30];
        assert_eq!(states(&build(&transcript, unused, &[], 200)), settled[..1]);
        assert!(!build(&transcript, unused, &[], 2 * HOUR).complete);

        transcript.open_calls = vec![];
        assert!(build(&transcript, unused, &[], 2 * HOUR).complete);
    }
}
