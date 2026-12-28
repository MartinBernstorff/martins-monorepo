# courses

A map of topics you explore one lesson at a time. Claude Code writes a lesson when you ask for it, and each lesson
suggests topics further out.

- `src/`: the web app. `entities/course` holds the data, `widgets/what-next` the suggestions, `pages/map` the map and
  `pages/lesson` the exercises.
- `server/`: a Node server written with [Effect](https://effect.website) 4, without a build step. It serves the API and
  the built app from `dist/`.
- `deploy/`: how it gets to nero, explained in [deploy.md](deploy.md).
- The lesson markup is described in [`packages/course-format`](../../../packages/course-format/docs/README.md).

## Run it

`moon run courses:build courses:serve` serves everything at http://127.0.0.1:3790. For development,
`moon run courses:dev` starts Vite, which passes `/api` on to the server.

| Variable         | Default           | Meaning                            |
| ---------------- | ----------------- | ---------------------------------- |
| `COURSES_PORT`   | `3790`            | Port on localhost                  |
| `COURSES_DIR`    | `courses/` here   | Folder with the courses            |
| `COURSES_CLAUDE` | `claude`          | Path of the Claude Code executable |
| `COURSES_MODEL`  | `claude-opus-5-6` | Model that writes the lessons      |

`server/main.ts` wires these services together:

- `store.ts`: `CourseStore`, the only code that reads and writes courses. `stored-course.ts` holds its logic, without I/O.
- `claude-code.ts`: `ClaudeCode`, which runs the Claude Code executable.
- `lesson-writer.ts`: `LessonWriter`, which writes lessons in the background and knows which are in progress.
- `api.ts` and `static-files.ts`: the routes. `errors.ts` lists every way a request can fail.

The schemas in `course-format` stay zod, because the web app uses them too. `decode.ts` turns their failures into
Effect errors.

The server has no login and only listens on localhost. Put it behind something that decides who gets in, such as
`tailscale serve`. Never expose it to the internet: anyone who can open it can use your Claude plan.

## Data

```
apps/courses/courses/<course>/
  course.json          title and topics with their prerequisites
  sources/*.md         what Claude teaches from: scope, notes and references
  lessons/*.md         one lesson per topic
  progress.json        what you have done and your destination (not in git)
  sources/*.private.md sources for Claude that stay out of git, such as why you are learning this
```

This repository is public. Progress and `*.private.md` are ignored by git, but Claude reads the private sources, so a
lesson can hint at them. Read new lessons before you commit them.

The server writes lessons and topics into this folder and never commits. `server/courses.test.ts` checks that every
course and lesson in it is valid.

To start a course, create `course.json` and at least one source. The server fills in the rest:

```json
{
  "title": "Databases",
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

It takes about two minutes. At most two lessons are written at once. A restart forgets lessons in progress.

## Deleting a lesson

"Delete lesson" sits next to the topic on the map and at the bottom of the lesson. It removes the text, plus the ideas
that only this lesson suggested, unless you have a lesson for them or another topic needs them. A topic you typed
yourself goes too. Your progress on the topic is kept. There is no undo.

## Look

The app uses ui-lib's `honey` theme, imported in `src/app/main.tsx`, and follows the device's light or dark setting
through the script in `index.html`. Honey (`bg-highlight`) marks what matters most: the next lesson, the destination and
what happened after a decision.

## Shortcuts

Number keys answer the first unanswered exercise in the chapter, or pick from "What next?". `Ctrl/Cmd+Enter` commits or
checks, `B` moves to "Because…", and the arrow keys change chapter or move around the map. `Shift+D` deletes
a lesson after you confirm.

On the map, drag to pan and pinch or `Ctrl/Cmd`+scroll to zoom. `-` and `=` zoom too, and `0` shows the whole map.
