use derive_more::{AsRef, Display, From, IntoIterator};

use crate::identity::Branch;
use crate::naming::CommandNames;
use crate::status::{Completeness, Turn};
use crate::time::{Interval, Intervals, Length, Moment};
use crate::transcript::{Origin, Prompt, ToolKind, Transcript};

#[derive(Clone, Copy, Debug, Display, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) enum State {
    #[display("asleep")]
    Asleep,
    #[display("human")]
    Human,
    #[display("command")]
    Command,
    #[display("subagent")]
    Subagent,
    #[display("background")]
    Background,
    #[display("tool")]
    Tool,
    #[display("retry")]
    Retry,
    #[display("external")]
    External,
    #[display("unknown")]
    Unknown,
    #[display("model")]
    Model,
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
pub(crate) enum Sender {
    Human,
    External,
    Unknown,
    Pending,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Piece {
    pub time: Interval,
    pub state: State,
    pub wait: Length,
    pub branch: Branch,
    pub commands: CommandNames,
}

#[derive(AsRef, Clone, Debug, Default, From, IntoIterator, PartialEq, Eq)]
#[as_ref([Piece])]
#[into_iterator(owned, ref)]
pub(crate) struct Pieces(Vec<Piece>);

#[derive(Debug, Default, PartialEq, Eq)]
pub(crate) struct Timeline {
    pub pieces: Pieces,
    pub completeness: Completeness,
}

impl Timeline {
    pub(crate) fn build(
        transcript: &Transcript,
        sender: impl Fn(Moment) -> Sender,
        sleeps: &Intervals,
        now: Moment,
    ) -> Self {
        let mut segments = Segments {
            transcript,
            now,
            pieces: Pieces::default(),
        };
        let completeness = segments.collect(sender);
        let pieces = segments
            .pieces
            .into_iter()
            .flat_map(|piece| piece.with_sleep(sleeps))
            .flat_map(Piece::split_at_hours)
            .filter(|piece| !piece.time.is_empty())
            .collect::<Vec<_>>();
        Self {
            pieces: Pieces(pieces),
            completeness,
        }
    }
}

struct Segments<'run> {
    transcript: &'run Transcript,
    now: Moment,
    pieces: Pieces,
}

impl Segments<'_> {
    fn collect(&mut self, sender: impl Fn(Moment) -> Sender) -> Completeness {
        let mut prompts = (&self.transcript.prompts).into_iter().peekable();
        while let Some(prompt) = prompts.next() {
            let next = prompts.peek().copied();
            let end = self
                .transcript
                .activity
                .last_within(prompt.at, next.map(|following| following.at))
                .unwrap_or(prompt.at);
            let turn = turn_pieces(
                self.transcript,
                Interval {
                    start: prompt.at,
                    end,
                },
                &prompt.branch,
            );
            let Some(following) = next else {
                return self.add_last_turn(prompt, end, turn);
            };
            self.pieces.0.extend(turn);
            let Some(state) = state_before(following, &sender) else {
                return Completeness::Partial;
            };
            let time = Interval {
                start: end,
                end: following.at,
            };
            self.pieces.0.push(Piece {
                time,
                state,
                wait: time.length(),
                branch: prompt.branch.clone(),
                commands: following.finished.clone(),
            });
        }
        Completeness::Complete
    }

    fn add_last_turn(&mut self, prompt: &Prompt, end: Moment, turn: Pieces) -> Completeness {
        let first_open_call = (&self.transcript.open_calls)
            .into_iter()
            .copied()
            .filter(|at| *at >= prompt.at)
            .min();
        let silence = self.now.since(end);
        let is_ended = if first_open_call.is_some() {
            silence > Length::of_hours::<24>()
        } else {
            self.transcript.turn == Turn::Ended || silence > Length::of_hours::<1>()
        };
        let settled_until = first_open_call.map_or(end, |start| start.min(end));
        self.pieces.0.extend(
            turn.into_iter()
                .filter(|piece| is_ended || piece.time.end < settled_until),
        );
        Completeness::from(is_ended)
    }
}

fn state_before(next: &Prompt, sender: impl Fn(Moment) -> Sender) -> Option<State> {
    match next.origin {
        Origin::Human => Some(State::Human),
        Origin::TaskNotification => Some(State::Background),
        Origin::Automatic => Some(State::External),
        Origin::T3 => match sender(next.at) {
            Sender::Human => Some(State::Human),
            Sender::External => Some(State::External),
            Sender::Unknown => Some(State::Unknown),
            Sender::Pending => None,
        },
    }
}

struct Layer {
    time: Interval,
    state: State,
}

fn turn_pieces(transcript: &Transcript, turn: Interval, branch: &Branch) -> Pieces {
    let calls = (&transcript.calls).into_iter().map(|call| Layer {
        time: call.time,
        state: State::from(call.kind),
    });
    let retries = (&transcript.retries).into_iter().map(|time| Layer {
        time: *time,
        state: State::Retry,
    });
    let layers: Vec<Layer> = calls
        .chain(retries)
        .filter(|layer| layer.time.overlaps(turn))
        .collect();
    let mut cuts: Vec<Moment> = layers
        .iter()
        .flat_map(|layer| [layer.time.start, layer.time.end])
        .filter(|at| (turn.start..=turn.end).contains(at))
        .chain([turn.start, turn.end])
        .collect();
    cuts.sort_unstable();
    cuts.dedup();
    let mut pieces: Vec<Piece> = Vec::new();
    for (start, end) in cuts.iter().copied().zip(cuts.iter().copied().skip(1)) {
        let time = Interval { start, end };
        let state = layers
            .iter()
            .filter(|layer| layer.time.contains(time))
            .map(|layer| layer.state)
            .min()
            .unwrap_or(State::Model);
        match pieces.last_mut() {
            Some(last) if last.state == state => last.time.end = end,
            Some(_) | None => pieces.push(Piece {
                time,
                state,
                wait: Length::default(),
                branch: branch.clone(),
                commands: CommandNames::default(),
            }),
        }
    }
    for piece in &mut pieces {
        piece.wait = piece.time.length();
    }
    Pieces(pieces)
}

impl Piece {
    fn during(&self, time: Interval) -> Self {
        Self {
            time,
            ..self.clone()
        }
    }

    fn with_sleep(self, sleeps: &Intervals) -> Pieces {
        let mut pieces = Vec::new();
        let mut at = self.time.start;
        for sleep in sleeps.within(self.time) {
            let start = sleep.start.max(at);
            let end = sleep.end.min(self.time.end);
            pieces.push(self.during(Interval {
                start: at,
                end: start,
            }));
            pieces.push(Self {
                state: State::Asleep,
                commands: CommandNames::default(),
                ..self.during(Interval { start, end })
            });
            at = end;
        }
        pieces.push(self.during(Interval {
            start: at,
            end: self.time.end,
        }));
        Pieces(pieces)
    }

    fn split_at_hours(self) -> impl Iterator<Item = Self> {
        self.time
            .split_at_hours()
            .map(move |time| self.during(time))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::naming::CommandName;
    use crate::transcript::{Moments, Prompts, Retries, ToolCall, ToolCalls};

    const NOW: Length = Length::of_hours::<100>();

    #[derive(Debug, PartialEq, Eq)]
    struct Stretch {
        time: Interval,
        state: State,
    }

    #[derive(Debug, PartialEq, Eq)]
    struct Stretches(Vec<Stretch>);

    fn at(length: Length) -> Moment {
        Moment::default().plus(length)
    }

    fn span(start: Length, end: Length) -> Interval {
        Interval {
            start: at(start),
            end: at(end),
        }
    }

    fn stretch(start: Length, end: Length, state: State) -> Stretch {
        Stretch {
            time: span(start, end),
            state,
        }
    }

    fn prompt(time: Length, origin: Origin) -> Prompt {
        Prompt {
            at: at(time),
            origin,
            branch: "main".into(),
            finished: CommandNames::default(),
        }
    }

    fn call(kind: ToolKind, start: Length, end: Length) -> ToolCall {
        ToolCall {
            kind,
            time: span(start, end),
        }
    }

    fn one_ended_turn_of_100() -> Transcript {
        Transcript {
            prompts: Prompts::from(vec![prompt(0.into(), Origin::Human)]),
            activity: Moments::from(vec![at(1.into()), at(100.into())]),
            turn: Turn::Ended,
            ..Transcript::default()
        }
    }

    fn states(timeline: &Timeline) -> Stretches {
        Stretches(
            (&timeline.pieces)
                .into_iter()
                .map(|piece| Stretch {
                    time: piece.time,
                    state: piece.state,
                })
                .collect(),
        )
    }

    fn build(transcript: &Transcript, sleeps: &Intervals, now: Length) -> Timeline {
        Timeline::build(
            transcript,
            |_| panic!("asked T3 about a message it did not send"),
            sleeps,
            at(now),
        )
    }

    #[test]
    fn the_first_matching_state_wins() {
        let mut transcript = one_ended_turn_of_100();
        transcript.calls = ToolCalls::from(vec![
            call(ToolKind::Other, 10.into(), 90.into()),
            call(ToolKind::Background, 20.into(), 80.into()),
            call(ToolKind::Subagent, 30.into(), 70.into()),
            call(ToolKind::Command, 40.into(), 60.into()),
            call(ToolKind::Human, 50.into(), 55.into()),
        ]);
        transcript.retries = Retries::from(vec![span(5.into(), 15.into())]);
        let timeline = build(
            &transcript,
            &Intervals::from(vec![span(52.into(), 53.into())]),
            NOW,
        );
        assert_eq!(
            states(&timeline),
            Stretches(vec![
                stretch(0.into(), 5.into(), State::Model),
                stretch(5.into(), 10.into(), State::Retry),
                stretch(10.into(), 20.into(), State::Tool),
                stretch(20.into(), 30.into(), State::Background),
                stretch(30.into(), 40.into(), State::Subagent),
                stretch(40.into(), 50.into(), State::Command),
                stretch(50.into(), 52.into(), State::Human),
                stretch(52.into(), 53.into(), State::Asleep),
                stretch(53.into(), 55.into(), State::Human),
                stretch(55.into(), 60.into(), State::Command),
                stretch(60.into(), 70.into(), State::Subagent),
                stretch(70.into(), 80.into(), State::Background),
                stretch(80.into(), 90.into(), State::Tool),
                stretch(90.into(), 100.into(), State::Model),
            ])
        );
    }

    #[test]
    fn parallel_calls_count_once() {
        let mut transcript = one_ended_turn_of_100();
        transcript.calls = ToolCalls::from(vec![
            call(ToolKind::Command, 10.into(), 50.into()),
            call(ToolKind::Command, 20.into(), 80.into()),
        ]);
        assert_eq!(
            states(&build(&transcript, &Intervals::default(), NOW)),
            Stretches(vec![
                stretch(0.into(), 10.into(), State::Model),
                stretch(10.into(), 80.into(), State::Command),
                stretch(80.into(), 100.into(), State::Model)
            ])
        );
    }

    #[test]
    fn the_next_sender_decides_the_state_between_turns() {
        let gap = |origin: Origin, sender: Sender| {
            let mut transcript = one_ended_turn_of_100();
            transcript.prompts.push(prompt(300.into(), origin));
            transcript.activity.push(at(400.into()));
            let timeline = Timeline::build(
                &transcript,
                |asked| {
                    assert_eq!(asked, at(300.into()));
                    sender
                },
                &Intervals::default(),
                at(NOW),
            );
            let between = states(&timeline).0.into_iter().nth(1).unwrap();
            assert_eq!(between.time, span(100.into(), 300.into()));
            between.state
        };
        assert_eq!(gap(Origin::Human, Sender::Unknown), State::Human);
        assert_eq!(
            gap(Origin::TaskNotification, Sender::Unknown),
            State::Background
        );
        assert_eq!(gap(Origin::Automatic, Sender::Unknown), State::External);
        assert_eq!(gap(Origin::T3, Sender::Human), State::Human);
        assert_eq!(gap(Origin::T3, Sender::External), State::External);
        assert_eq!(gap(Origin::T3, Sender::Unknown), State::Unknown);
    }

    #[test]
    fn a_background_wait_has_the_command_but_sleep_does_not() {
        let mut transcript = one_ended_turn_of_100();
        let pytest = || CommandNames::from(CommandName::from("pytest"));
        transcript.prompts.push(Prompt {
            finished: pytest(),
            ..prompt(300.into(), Origin::TaskNotification)
        });
        let sleeps = Intervals::from(vec![span(150.into(), 200.into())]);
        let commands: Vec<_> = build(&transcript, &sleeps, NOW)
            .pieces
            .into_iter()
            .map(|piece| (piece.state, piece.commands))
            .collect();
        assert_eq!(
            commands,
            [
                (State::Model, CommandNames::default()),
                (State::Background, pytest()),
                (State::Asleep, CommandNames::default()),
                (State::Background, pytest()),
            ]
        );
    }

    #[test]
    fn stops_at_a_sender_that_can_still_become_known() {
        let mut transcript = one_ended_turn_of_100();
        transcript.prompts.push(prompt(300.into(), Origin::T3));
        transcript.activity.push(at(400.into()));
        let timeline = Timeline::build(
            &transcript,
            |_| Sender::Pending,
            &Intervals::default(),
            at(NOW),
        );
        assert_eq!(
            states(&timeline),
            Stretches(vec![stretch(0.into(), 100.into(), State::Model)])
        );
        assert_eq!(timeline.completeness, Completeness::Partial);
    }

    #[test]
    fn splits_waits_at_the_hour_and_keeps_their_length() {
        let (one, two) = (Length::of_hours::<1>(), Length::of_hours::<2>());
        let mut transcript = one_ended_turn_of_100();
        transcript
            .prompts
            .push(prompt(two.plus(50.into()), Origin::Human));
        let sleeps = Intervals::from(vec![span(one.plus(10.into()), two)]);
        let timeline = build(&transcript, &sleeps, NOW);
        assert_eq!(
            states(&timeline),
            Stretches(vec![
                stretch(0.into(), 100.into(), State::Model),
                stretch(100.into(), one, State::Human),
                stretch(one, one.plus(10.into()), State::Human),
                stretch(one.plus(10.into()), two, State::Asleep),
                stretch(two, two.plus(50.into()), State::Human),
            ])
        );
        let waits: Vec<Length> = timeline
            .pieces
            .into_iter()
            .skip(1)
            .map(|piece| piece.wait)
            .collect();
        assert_eq!(waits, [two.minus(50.into()); 4]);
    }

    #[test]
    fn a_running_turn_only_reports_what_cannot_change() {
        let mut transcript = one_ended_turn_of_100();
        transcript.turn = Turn::Running;
        transcript.calls = ToolCalls::from(vec![call(ToolKind::Command, 10.into(), 50.into())]);
        let no_sleep = Intervals::default();
        let long_after = Length::of_hours::<2>();
        let running = build(&transcript, &no_sleep, 200.into());
        assert_eq!(running.completeness, Completeness::Partial);
        assert_eq!(
            states(&running),
            Stretches(vec![
                stretch(0.into(), 10.into(), State::Model),
                stretch(10.into(), 50.into(), State::Command),
            ])
        );
        assert_eq!(
            build(&transcript, &no_sleep, long_after).completeness,
            Completeness::Complete
        );

        transcript.open_calls = Moments::from(vec![at(30.into())]);
        assert_eq!(
            states(&build(&transcript, &no_sleep, 200.into())),
            Stretches(vec![stretch(0.into(), 10.into(), State::Model)])
        );
        assert_eq!(
            build(&transcript, &no_sleep, long_after).completeness,
            Completeness::Partial
        );
    }
}
