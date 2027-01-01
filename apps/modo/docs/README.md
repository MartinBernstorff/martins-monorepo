# modo

A keyboard-driven kanban board for one person. It will sync its tasks with Linear and Todoist; so far it is the board alone.

- `src/`: the web app. Everything is in `pages/board`: `model/actions.ts` makes every change, `model/history.ts` undoes it.
- `server/`: a Node server written with [Effect](https://effect.website) 4, without a build step. It serves the API and the
  built app from `dist/`.
- `service-worker/`: keeps a copy of the built app in the browser; see [Opening fast](#opening-fast).
- `cli/`: the `modo` command, for agents. See [cli.md](cli.md).
- `deploy/`: the check of the container image. [deploy.md](deploy.md) explains how the image gets to nero.
- [composer.md](composer.md): how creating and editing tasks and columns works.
- [`packages/modo-model`](../../../packages/modo-model/docs/README.md): the schemas and logic that both sides share.

## Run it

`moon run modo:build modo:serve` serves everything at http://127.0.0.1:3791. For development, `moon run modo:dev` starts
Vite, which passes `/api` on to the server.

| Variable        | Default            | Meaning              |
| --------------- | ------------------ | -------------------- |
| `MODO_PORT`     | `3791`             | Port                 |
| `MODO_LISTEN`   | `127.0.0.1`        | Address to listen on |
| `MODO_DATABASE` | `modo.sqlite` here | Database file        |

The server has no login, so it only listens on localhost. Its container listens on every address, and relies on Kubernetes
to keep others out. Put it behind something that decides who gets in, such as
`tailscale serve`, and never expose it to the internet. This repository is public: never commit the database.

## The board

There can be several boards, each with its own columns. `/` opens the one you used last. One column gets new tasks and one is
the archive; the settings choose them, and neither can be deleted.

- **Tags** belong to a board, in groups: a task has at most one tag from each group. They are made, renamed, colored, ordered and
  removed in the settings. Tasks refer to tags by id, so a renamed tag stays on them. A removed tag, or one from a board the task has
  left, is not shown; it comes back when the task returns to that board.
- **Quick add** (`/add`, or `/add/<board id>`) is a screen for phones. Type a title and tap a tag in the last group to add the
  task and type the next one. Tags of the other groups are optional, and are tapped first. It opens on the board you used last. A
  task that can't be saved stays listed there to try again, until you leave the screen. The buttons that add stay just above the
  keyboard (`lib/use-visible-area.ts`). iOS only opens a keyboard during a tap, so the board's button focuses a stand-in input
  first (`lib/hold-keyboard.ts`); opening `/add` directly takes a tap on the title.
- **Opening a task** opens its link, or else the board's URL pattern, or else the composer. See [Obsidian notes](#obsidian-notes).
  `javascript:`, `data:` and `vbscript:` links are refused.
- **Snoozed** tasks are hidden until their time, and then come back by themselves. A date without a time means 08:00. Times that
  have passed are kept, because a cleared time would look like a change once tasks sync.
- **Focus** shows one task on a dark overlay. There is one focused task across all boards. Archiving or snoozing it leaves
  focus.
- **Search** is a bar at the bottom that filters the board: tasks that don't match are hidden, and matches are shown even when
  they are snoozed or in a collapsed column. The selected match is outlined. The bar only counts matches on other boards. The
  board stays usable: its hotkeys are off while you type in the bar, and work again once you click the board.
- **Cards fade** in and out when they are added, moved, snoozed or deleted (`ui/task-row.tsx`). A card that is fading out takes no
  space and ignores the mouse and hotkeys, so the next card is under the mouse at once. Filtering by search is instant.
- **Deleting** a task only marks its row. Deleting a board marks the board, and its columns and tasks disappear with it; only the
  database can bring it back. Deleting a column really deletes it, after its tasks have moved.

### Obsidian notes

A board's URL pattern can hold `{id}`, `{title}` and `{filename}`, which is the title without the characters that Obsidian
refuses in filenames. With the [Advanced URI](https://github.com/Vinzent03/obsidian-advanced-uri) plugin installed, this pattern
gives every task a note:

```
obsidian://adv-uri?vault=<vault>&uid={id}&filepath={filename}.md
```

The plugin opens the note whose `id` property is the task's id, wherever it is and whatever it is called. If there is none, it
opens the note with that filename, or creates it, and writes the id to it.

Use `{filename}` here, never `{title}`. When Obsidian refuses a filename, the plugin writes the id to whichever note happens to be
open.

### Hotkeys

Task and column hotkeys act on what is under the mouse, found with the CSS `:hover` state when the key is pressed
(`pages/board/lib/hovered.ts`). When a task is hovered, they win over the board's. In focus they act on the focused task.
Right-click, or long-press, a card or column title for the same actions.

| Where  | Key                     | Action                                              |
| ------ | ----------------------- | --------------------------------------------------- |
| board  | C, Shift+C              | New task, new column                                |
| board  | B, Shift+B              | Switch board, new board                             |
| board  | Q                       | Quick add                                           |
| board  | S                       | Show or hide snoozed tasks                          |
| board  | /                       | Search the board                                    |
| board  | ,                       | Board settings                                      |
| board  | Mod+Z, Mod+Shift+Z      | Undo, redo                                          |
| toast  | Shift+R                 | Reload into the new version                         |
| task   | E, S                    | Edit, starting in the title or snooze               |
| task   | Space                   | Snooze until tomorrow 08:00, or unsnooze            |
| task   | W                       | Focus                                               |
| task   | A                       | Archive                                             |
| task   | Tab, Shift+Tab          | Move to the next or previous column                 |
| task   | Shift+D                 | Delete                                              |
| column | Shift+E, Shift+D        | Edit, delete                                        |
| focus  | F, W, Escape            | Leave focus                                         |
| dialog | Enter, Escape           | Save, cancel                                        |
| dialog | Mod+Enter               | Save, also from the notes                           |
| tags   | Alt+G, Alt+T            | New tag group, new tag in this group                |
| tags   | Alt+C                   | Color the tag                                       |
| tags   | Alt+Up                  | Move the group or tag up                            |
| tags   | Alt+Shift+Backspace     | Remove the group or tag                             |
| add    | Alt+1 to 9              | Tap a tag                                           |
| add    | Alt+Shift+1 to 9        | Choose the board                                    |
| add    | Enter, Escape           | Add without a tag of the last group, open the board |
| add    | Mod+Enter               | Try again what wasn't saved                         |
| search | Up, Down                | Select a match                                      |
| search | Enter, Shift+W, Shift+D | Edit, focus, delete the selected task               |

### Undo

Undo covers every change to a task, and a column's title and place. It lasts until the page is reloaded.

An undo only reverts the fields that the change set, and only where the value is still the one it set, so it never overwrites
what changed elsewhere. Undoing a move is a new move to the old place, which gets a new rank. `replaceRank` then corrects the
ranks that older entries remember; without it, the undo before that would find the card "changed".

## Opening fast

Opening Modo needs no network, so it does not wait for nero.

- **The app** comes from a copy that the service worker keeps (`service-worker/saved-app.ts`). The worker looks
  for a new version when Modo opens, when you return to its window and every minute. It saves it only when all of it has
  arrived. It saves what `index.html` names, so `vite.config.ts` makes the page name every chunk.
- **A new version** reloads the page by itself if you haven't touched it since it opened, or for a minute, no dialog is
  open and quick add has nothing unsaved (`src/app/new-versions.ts`). Otherwise a toast offers to reload (Shift+R). A reload clears the undo history.
- **The board** starts from what the server last sent, kept in `localStorage` (`pages/board/api/saved-rows.ts`), and is
  replaced when the server answers. The header says so if that takes more than two seconds or fails. Changes still need the
  server. Saved rows that no longer fit the schema are ignored.

`modo:dev` has no service worker. To get rid of a bad copy, clear the site data in the browser.

## Server

- `database.ts`: `Database`, the only access to SQLite. Each `write` is one transaction, and then tells the open browsers.
  A transaction runs plain synchronous code, because an Effect could let another request in halfway.
- `migrations.ts`: append to the list, and never edit an entry that has been deployed.
- `store.ts`: `BoardStore`, every read and change. `rows.ts` holds its SQL.
- `api.ts`, `live-updates.ts` and `static-files.ts`: the routes. `errors.ts` lists every way a request can fail.
- `backups.ts`: a copy every day in `backups/` next to the database, of which 14 are kept. There is also one before each
  migration, kept until you delete it.

Cards are ordered by [fractional index](https://github.com/rocicorp/fractional-indexing), so a move writes one row. The browser
sends the card to put it after, and the server picks the rank. "After" counts hidden and deleted cards too, which is why ranks
are unique over all rows, and why an undone delete returns to its place.

`GET /api/events` is a stream that only says that something changed; the browser then fetches everything again. The browser sends
its changes one at a time, so a later change can't overtake the one it builds on.
