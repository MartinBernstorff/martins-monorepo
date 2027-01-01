# The modo command

Lets agents, and you, read and change tasks, columns and board settings from a terminal. `modo --help` lists the commands.

## Install

```sh
moon run modo:install-cli
mkdir -p ~/.config/modo && echo "https://<host>.<tailnet>.ts.net:3791" > ~/.config/modo/url
```

This puts `modo` in `~/.local/bin` and the skill (`cli/SKILL.md`) in `~/.claude/skills` and
`~/.agents/skills`, where Claude Code and Codex look. They are copies, so run it again after a change. `MODO_URL` overrides the address, for example to try something against a local server.

## How it works

It uses the same API as the browser, so the server's rules apply and open browsers update at once. There are no API keys: as
for the app, being on the tailnet is what gives access. An agent that runs elsewhere, such as in a cloud sandbox, can't
reach it.

- Tasks, columns and boards are found by id or exact title, ignoring case. If several match, it changes nothing and lists them.
- Snooze times are read as in the app, in this computer's timezone. Snoozing or archiving a task leaves focus, as in the app.
- An empty text clears a field: `--link ""`.
- The browser's undo doesn't cover changes made here. `modo task delete` prints the command that brings the task back.
- Deleting a board is only possible in the app, because only the database can bring one back.

`cli/modo.test.ts` runs the commands against the real server, in memory.
