# agent-time

Shows where coding agents spend their time. A scheduled job reads Claude Code transcripts, T3 Code's database and the Mac's sleep log, keeps everything in SQLite, and sends durations to Grafana Cloud Loki.

## Use

- `moon run agent-time:install`: installs `agent-time` in `~/.cargo/bin`. Run it again after a change, because the scheduled job uses the installed version.
- `agent-time run`: reads what changed and sends what is new. The first run reads all history. Needs `LOKI_URL`, `LOKI_USER` and `GRAFANA_PUSH_TOKEN`. With `--no-send` it only saves.
- `agent-time run --rebuild`: reads every transcript again, for example after a rule changed. SQLite gets the new result, but Loki keeps what it already has.
- `agent-time report 2026-12-21 2026-12-28`: prints the hours per state.
- `agent-time compare-t3 2026-12-21`: compares command durations with T3 Code's own.
- `agent-time dashboard`: creates or replaces the dashboard from `dashboard/agent-time.json`. Needs `GRAFANA_URL` and `GRAFANA_ADMIN_TOKEN`, a token that can edit dashboards.

The job runs every 5 minutes through pitchfork, configured in the dotfiles repo.

## Find out why a session was slow

Click a session in the dashboard's Sessions table. The dashboard zooms to that session, and Session trace shows it from left to right:

- The first row is what the main session was doing, coloured by state.
- Each row below is one slow command, in the order they started. Orange is the main session, purple a subagent, and dark red or dark purple failed. Change how slow with "Trace commands over".

The command tables below the trace also show only that session. Clear the Session field to see everything again.

## See what a command costs

Type part of its name, such as `pytest`, in "Commands containing". Regular expressions work too, such as `pytest|vitest`. The panels show the time in matching calls, and its share of all command time and of working time. The trace and the command tables show only matching commands.

- A call that chains several commands counts as a whole.
- A command counts only until it moves to the background. Waiting for it is the `background` state, which has no command name.

## Look up a command

The dashboard shows a tool call ID. The full command is only in SQLite:

```sh
sqlite3 ~/.local/share/agent-time/agent-time.sqlite "SELECT command FROM commands WHERE call_id = 'toolu_…'"
```

## States

Main sessions only. Each moment has the first state that matches:

1. `asleep`: the Mac was asleep
2. `human`: a tool is asking me something, or the turn ended and I sent the next message
3. `command`: a Bash call is running
4. `subagent`: a subagent call is running
5. `background`: waiting on a background task, in a turn or between turns
6. `tool`: any other tool is running
7. `retry`: waiting after an API error
8. `external`: the turn ended and the next message came from a PR watch, another agent, a schedule or the server
9. `unknown`: the turn ended, and nothing recorded who sent the next message
10. `model`: the rest of the turn

- Pieces are split at the hour. Each piece keeps the length of its whole wait, including sleep, so a piece of an overnight wait still counts as a wait of more than an hour.
- A running turn is only reported up to what can no longer change. The time after the last turn is reported once the next message arrives.
- T3 marks its own and my messages alike in the transcripts, so the sender comes from its database.

## Command names

`commands` holds the program and subcommand of every command in the call, in order, without wrappers such as `mise exec` or `timeout`. A call is one event with one duration, whatever it chains.

Loki refuses queries over more than 500 distinct values, and a week has thousands of distinct chains. So the command table uses `group`: the slow commands of the call, without the likes of `grep` and `tail`. The 250 groups that took the most time in the past 30 days keep their name, and the rest are `(other)`.

## Privacy

Loki gets durations, states, command names, projects, branches, session IDs and tool call IDs. It never gets prompts, output, arguments or full commands: `CommandRow`, which is what gets sent, does not have them. Words that do not look like a command name become `<other>`. The database is readable only by its owner.

## Limits

- The Sessions table fails when the selected range has more than 500 sessions, counting a session once per branch. Select a shorter range.
- The trace leaves out a step that started before the visible range.
- Grafana Cloud rejects entries older than 7 days, so older history is only in SQLite.
- Entries sent long after they happened, such as a backfill, can take a while to show up in queries.
- `pmset` keeps about a week of sleep log, and every run saves it. Time outside the saved log has `sleep` set to `unknown`, and may include sleep.
