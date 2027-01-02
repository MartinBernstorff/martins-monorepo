# courses

A map of topics you explore one lesson at a time. Claude Code writes a lesson when you ask for it, and each lesson
suggests topics further out.

- `src/`: the web app. `entities/course` holds the data, `widgets/what-next` the suggestions, `pages/map` the map and
  `pages/lesson` the exercises.
- `server/`: a Node server written with [Effect](https://effect.website) 4, without a build step. It serves the API and
  the built app from `dist/`.
- `Dockerfile` and `deploy/`: the image that runs it, explained in [deploy.md](deploy.md).
- The lesson markup is described in [`packages/course-format`](../../../packages/course-format/docs/README.md).

## Run it

Clone the courses first: `git clone git@github.com:MartinBernstorff/courses-data.git apps/courses/courses`.

`moon run courses:build courses:serve` serves everything at http://127.0.0.1:3790. For development,
`moon run courses:dev` starts Vite, which passes `/api` on to the server.

| Variable         | Default           | Meaning                            |
| ---------------- | ----------------- | ---------------------------------- |
| `COURSES_PORT`   | `3790`            | Port to listen on                  |
| `COURSES_LISTEN` | `127.0.0.1`       | Address to listen on               |
| `COURSES_DIR`    | `courses/` here   | Folder with the courses            |
| `COURSES_SYNC`   | `false`           | Commit and push every change       |
| `COURSES_CLAUDE` | `claude`          | Path of the Claude Code executable |
| `COURSES_MODEL`  | `claude-opus-5-6` | Model that writes the lessons      |

`server/main.ts` wires these services together:

- `store.ts`: `CourseStore`, the only code that reads and writes courses. `stored-course.ts` holds its logic, without I/O.
- `history.ts`: `CourseHistory`, which commits changes and keeps them in sync with GitHub.
- `claude-code.ts`: `ClaudeCode`, which runs the Claude Code executable.
- `lesson-writer.ts`: `LessonWriter`, which writes lessons in the background and knows which are in progress.
- `illustrator.ts`: `Illustrator`, which draws covers and lesson illustrations. `illustration.ts` decides which SVG is safe
  and renders it.
- `api.ts` and `static-files.ts`: the routes. `errors.ts` lists every way a request can fail.

The schemas in `course-format` stay zod, because the web app uses them too. `decode.ts` turns their failures into
Effect errors.

The server has no login, and only listens on localhost unless you set `COURSES_LISTEN`. Put it behind something that decides who gets in, such as
`tailscale serve`. Never expose it to the internet: anyone who can open it can use your Claude plan.

## Data

Courses are in the private repository [courses-data](https://github.com/MartinBernstorff/courses-data):

```
<course>/
  course.json      title, mission and topics with their prerequisites
  sources/*.md     what Claude teaches from: scope, notes and references
  lessons/*.md     one lesson per topic
  progress.json    your progress, goals, set aside topics and own mission
  illustrations/   STYLE.md, cover.svg and lessons/*.svg
```

This repository is public, so never commit a course here.

With `COURSES_SYNC=true`, as on nero, the server commits every change and pushes it in the background. It also syncs when
it starts and every 5 minutes, so an edit you push to `courses-data`, such as a new source, arrives by itself. Files edited
by hand on the server are committed then too. When GitHub can't be reached, commits wait for the next sync. When the same
lines changed on both sides, the server keeps its own version and logs an error until you
[resolve it](deploy.md#when-syncing-fails).

Leave it `false` when developing, so that trying something out does not end up in your courses.

`moon run courses:check-courses` checks that every course and lesson in `COURSES_DIR` is valid. CI can't, because it has no
access to them, so run it after editing a lesson by hand or changing the lesson format.

To start a course, create `course.json` and at least one source. The server fills in the rest:

```json
{
  "title": "Databases",
  "mission": "Find out why a query is slow, and fix it.",
  "topics": [
    { "id": "indexes", "title": "Indexes", "question": "Why is this query slow?", "requires": [] }
  ]
}
```

## How a lesson gets written

1. The server runs `claude --print` with the login of the user it runs as. It removes `ANTHROPIC_API_KEY`, which would
   otherwise be billed instead of the plan. Claude gets no tools, only `server/writer-prompt.md`, the sources and the map.
2. `parseLesson` checks the result. If it breaks the format, Claude gets one chance to repair it.
3. The lesson is saved, and the ideas in its `<Next>` block join the map.

Claude sees the titles of other topics but never their lessons, so that it doesn't copy their style. The prompt's
templates hold placeholders for the same reason: a concrete example there turns up in every lesson.

There is no fixed outline: Claude chooses the chapters and exercises that suit the topic. A scenario only ties together
ideas the learner has already met, in this lesson or in mastered topics.

It takes about two minutes. At most two lessons are written at once. A restart forgets lessons in progress.

## Illustrations

Each course has its own art style. Claude chooses it together with the cover, before the first illustration of the course,
and sees the styles of the other courses so that it picks something different. The cover is the course's thumbnail in the
gallery. `STYLE.md` records the technique, the palette and a small world that the pictures share.

When a lesson is saved, the server draws one picture of its central idea in that style, in the background. It shows at the top
of the first chapter. A lesson without one, because it is older or the drawing failed, has a "Draw an illustration" button
there instead. At most four are drawn at once.

1. Claude gets `server/illustrator-prompt.md`, the style guide, the cover and the lesson, and answers with SVG.
2. `illustrationProblems` checks it against a list of allowed elements: no scripts, text, images or links to other files.
   Claude gets one chance to repair it.
3. The server renders the SVG and shows Claude the result, so that it can correct what looks wrong.

To change a course's style, edit or delete `illustrations/STYLE.md` and `cover.svg`. Existing pictures stay as they are; to
redraw one, delete its file and use the button.

The API sends illustrations with a `sandbox` content security policy, so opening one directly can't run anything either.

## The map page

The map fills the window except for the space the selected topic's buttons need, so those stay above the fold. The title,
mission and "What next?" follow below. Right-click a topic, or long-press it, for the same actions; both come from
`pages/map/model/actions.ts`. The map moves to the chosen topic only once the menu closes, so the topic stays under the menu.

## Search

"Search lessons" (`/`) is on every page, as a search bar on the overview, and searches the text of every lesson in every course, exercises and their
answers included. A lesson whose title matches comes first and opens where you left off. Other results open the chapter they
were found in, which does not move your place in the lesson until you go to another chapter.

Every word must occur in the chapter, its title or the lesson's title. Parts of words count, upper and lower case do not
matter. `features/search-lessons/model/search.ts` decides what matches and in which order. It runs in the browser on
`GET /api/lessons`, which is loaded again each time the search opens.

## Shaping the map

The mission under the course title tells Claude what you want to be able to do. Your edits go to `progress.json` and
replace the one in `course.json`. They affect new lessons only.

- **Goals**: with at least one goal, the map shows your lessons, your goals and the way to them. A badge such as "+3"
  opens what is folded after a topic. Finishing a lesson clears its goal.
- **Set aside**: takes a topic off the map, with the topics only it leads to. Topics with a lesson, goals and what they
  need stay. A set aside topic no longer counts as a prerequisite, so you can skip a step on the way to a goal. Claude
  sees these topics as "not interested" and suggests nothing like them.
- **Rename**: works for topics without a lesson. The new title goes to `course.json`.

`packages/course-format/src/topic-map.ts` works out what is on the map.

## Deleting a lesson

"Delete lesson" sits next to the topic on the map and at the bottom of the lesson. It removes the text and the illustration, plus the ideas
that only this lesson suggested, unless you have a lesson for them or another topic needs them. A topic you typed
yourself goes too. Your progress on the topic is kept. There is no undo.

## Look

The app uses ui-lib's `honey` theme, imported in `src/app/main.tsx`, and follows the device's light or dark setting
through the script in `index.html`. Honey (`bg-highlight`) marks what matters most: the next lesson, the destination and
what happened after a decision.

## Shortcuts

`/` searches the lessons, and `N` on the map moves to the field for your own topic. Number keys answer the first unanswered exercise in the chapter, or pick from "What next?". `Ctrl/Cmd+Enter` commits or
checks, `B` moves to "Because…", and the arrow keys change chapter or move around the map. `Shift+D` deletes
a lesson after you confirm, and `I` draws a missing illustration.

Every table in a lesson has a "Copy as Markdown" button. `C` copies the first table in the chapter, `Shift+C` the second,
`Alt+C` the third and `Alt+Shift+C` the fourth. `pages/lesson/model/table-hotkeys.ts` hands these out, so the lessons
themselves need nothing for it. Browsers only offer their clipboard API over HTTPS, so `shared/lib/copy-text.ts` falls back
to the older `execCommand` on plain HTTP.

On the map, drag to pan and pinch or `Ctrl/Cmd`+scroll to zoom. `-` and `=` zoom too, and `0` shows the whole
map. `G` makes the topic a goal, `X` sets it aside, `P` puts one back, `R` renames it, `E` opens or folds what follows it
and `A` shows all topics. `M` edits the mission.
