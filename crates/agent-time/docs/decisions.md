# Decisions

Why agent-time works the way it does, by part. How to use it is in the [README](README.md).

## Reading transcripts (`transcript.rs`, `row.rs`)

- The last line of a transcript can still be incomplete. A line that cannot be parsed is skipped, and read again when the file grows.
- `call-started` can follow the call, and even its result, so starts are resolved after the whole file is read. It gives the real start of a call; without it, the request counts as the start.
- The content of a message is either text or a list of blocks.
- A task notification can lack the call it is about, or name a later message to the subagent. If its summary starts with "Agent", it is shown as `(subagent)`.
- `turnOrigin` is `sdk` for everything sent through T3, which knows who sent it. Any unknown origin is another agent or a schedule.
- A project is the repository a working directory belongs to, also when it is a worktree of it.

## Senders (`t3.rs`)

- A message reaches the transcript shortly after its run starts, so it belongs to the latest run that started less than 2 minutes before it. The clocks may differ by 2 seconds.
- A missing sender can still be recorded. For 10 minutes it is pending, and the timeline stops there. After that it is `unknown`.

## Timeline (`timeline.rs`)

- The order of `State` is the order of precedence.
- The last segment of a running turn can still grow, and a call without a result covers everything after it. Neither is reported until it can no longer change, because sent time cannot be corrected.
- A turn that stops without saying so counts as ended after an hour, or after 24 hours with a call running.
- A file is read again on every run until its timeline is complete, even if the file does not change.

## Sleep (`sleep.rs`)

- `DarkWake` serves the network in the middle of a sleep, so it does not end one. `Start` is the power daemon starting, which means the Mac booted, so it does.
- The event column is padded. That is how `Wake` is told from `Wake Requests`.
- A sleep without a wake lasts until now.
- Each saved log covers a period, and overlapping periods are joined. A sleep cannot span two periods, because what happened between them is unknown.

## Database (`store.rs`)

- Commands can contain secrets, so only the owner can read the folder and the file.
- `loki` says whether Loki has a row: `pending`, `sent`, or `too_old` to be accepted.
- Saving a session replaces its states. A state that crosses the end of what was sent is split there, so the same time is never sent twice. Both limits only grow, and what is too old comes before what was sent.
- Each group of files is saved in one transaction, so a run that stops halfway leaves nothing half-saved.
- Databases from before states had commands get the column when they are opened.

## Sending (`loki.rs`, `run.rs`)

- Loki rejects entries older than 7 days, confirmed for Grafana Cloud. The limit here is 10 minutes shorter, for the time a run takes.
- LogQL ranges exclude their start, so a state from exactly 10:00 would count as 9 to 10. States are sent 1 ms late.
- If Loki cannot be reached, nothing is wrong: the run succeeds, and the next one sends the rest. If Loki rejects a batch, the others are still sent, and then the run fails.
- The default `host` is `LocalHostName`, because the regular host name changes with the network.
- 4 threads keep the Mac responsive, and 64 files at a time keep the memory for parsed transcripts small.

## Command names (`shell.rs`, `heredoc.rs`, `naming.rs`, `vocabulary.rs`)

- Arguments must never leak. Anything that is not plainly a command name becomes `<other>`, including text that looks like a token. A heredoc without a terminator drops the rest of the call.
- `EOF)"` also ends a heredoc, because that is how one ends inside a command substitution.
- Expansions leave a `$` in the word, which keeps it out of the names.
- After an unknown flag, the next word can be its value, so naming stops there.
- The word lists in `vocabulary.rs`:
  - `PREFIXES` come before a command without being one.
  - `IGNORED` is shell syntax and builtins that never take meaningful time.
  - `WITH_TWO_SUBCOMMANDS` have a second subcommand that matters, as in `gh pr view`.
  - `RUNNERS` run what the next word names, as in `moon run a:b`.
  - `FOLLOWED_BY_ARGUMENTS` have an argument as their next word.
  - `QUICK` rarely explains why a call is slow, so groups leave them out.

## Dependencies

- `rusqlite` runs without its statement cache, which would add a dependency under a licence (Zlib) that `deny.toml` does not allow.

## Tests

`tests/golden/expected.json` was recorded with the version from before the crate followed the Rust conventions. It holds everything eight runs save and send, on made-up transcripts, a made-up T3 database and a made-up Loki. When it fails, the test writes what it got to a file, and says where.
