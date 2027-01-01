# modo-model

What Modo's server and browser agree on: the zod schemas of boards, columns and tasks, the changes the API accepts, and the
pure logic both sides run. [`apps/modo`](../../../apps/modo/docs/README.md) is the app.

- `board.ts`: what the API returns. `changes.ts`: what it accepts.
- `rank.ts`: [fractional indexing](https://github.com/rocicorp/fractional-indexing). Compare ranks with `compareRanks`, never
  `localeCompare`, so that the browser and SQLite sort alike.
- `link.ts`: which links may be opened, and where clicking a task leads.
- `snooze.ts`: times, as UTC strings.
- `tag.ts`: tags and their groups, found by id. The CLI reads and prints them as text: `Where: Errand, Call`.

Node runs this package's TypeScript directly, so it may not contain JSX, enums or parameter properties, or import `ui-lib`.
