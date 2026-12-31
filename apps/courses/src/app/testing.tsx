import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { createMemoryHistory } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { CourseIdSchema, TopicIdSchema } from "@martins-monorepo/course-format";
import type { CourseId, TopicId } from "@martins-monorepo/course-format";
import { Effect, Layer, Logger, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { afterEach, beforeEach, vi } from "vitest";

import { apiRoutes } from "../../server/api.ts";
import { ClaudeCode } from "../../server/claude-code.ts";
import type { AskClaude } from "../../server/claude-code.ts";
import { CourseHistory } from "../../server/history.ts";
import { Illustrator } from "../../server/illustrator.ts";
import { LessonWriter } from "../../server/lesson-writer.ts";
import { CourseStore } from "../../server/store.ts";
import { App } from "./app.tsx";

export const LESSON = `---
title: Kinds
requires:
---
## Monday, 07:00

<Scenario role="You run a clinic.">
### 07:00 Situation
The room is **full**.

| Hour | Waiting |
| --- | --- |
| 07:00 | **40** |

### Decide: What do you do?
- [ ] Hire
  > It costs a lot.
- [x] Move the peak
  > The room empties.
### 08:00 New information
The lift breaks.
### Decide: And now?
- [x] Use the stairs
  > Everyone arrives.
- [ ] Wait
  > Nobody arrives.
### Debrief
The peak was the cue.
</Scenario>

## Numbers

<Figure caption="Who waits" highlight="1">
| Room | People |
| --- | --- |
| Hall | **9** |
</Figure>

| Lift | Load |
| --- | --- |
| A | 4 |

<Predict prompt="How many wait?" answer="2500" unit="people">
Because of the peak.
</Predict>

<Choose prompt="Which one?">
- [ ] Left
  > No room there.
- [x] Right
  > Plenty of room.
</Choose>

<Next>
- queues: Queues | Why wait?
  - slack: Slack | What is idle time worth?
    - surge: Surges | What about bad days?
</Next>`;

export const FLOW = CourseIdSchema.parse("flow");
export const KINDS = TopicIdSchema.parse("kinds");

let root = "";
const disposals: (() => Promise<void>)[] = [];

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "courses-app-"));
  await mkdir(path.join(root, "flow", "lessons"), { recursive: true });
  await writeFile(path.join(root, "flow", "lessons", "kinds.md"), LESSON);
  await writeFile(
    path.join(root, "flow", "course.json"),
    JSON.stringify({
      title: "Flow",
      mission: "Learn flow.",
      topics: [
        { id: "kinds", title: "Kinds", question: "What kind?", requires: [] },
        { id: "little", title: "Little's law", question: "How long?", requires: ["kinds"] },
        { id: "limits", title: "Limits", question: "How much?", requires: ["little"] },
      ],
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(disposals.splice(0).map(async (dispose) => await dispose()));
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
});

const DRAWING = `<guide># Linocut</guide>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400"/></svg>`;

const answer: AskClaude = ({ system }) => Effect.succeed(system === "Draw." ? DRAWING : LESSON);

export function openApp(url: string, ask: AskClaude = answer) {
  const services = LessonWriter.layer("Teach.").pipe(
    Layer.provideMerge(Illustrator.layer("Draw.")),
    Layer.provide(Layer.succeed(ClaudeCode, { ask })),
    Layer.provideMerge(CourseStore.layer(root).pipe(Layer.provide(CourseHistory.none))),
    Layer.provide(NodeServices.layer),
    Layer.provideMerge(Logger.layer([])),
  );
  const runtime = ManagedRuntime.make(services);
  const { handler, dispose } = HttpRouter.toWebHandler(apiRoutes.pipe(Layer.provide(services)), {
    memoMap: runtime.memoMap,
    disableLogger: true,
  });
  disposals.push(dispose, async () => await runtime.dispose());
  vi.stubGlobal("fetch", async (target: string, init?: RequestInit) => {
    return await handler(new Request(new URL(target, "http://localhost"), init));
  });
  render(<App history={createMemoryHistory({ initialEntries: [url] })} />);
  const store = {
    mission: async (courseId: CourseId) =>
      await runtime.runPromise(
        CourseStore.pipe(Effect.flatMap(({ mission }) => mission(courseId))),
      ),
    lesson: async (courseId: CourseId, topicId: TopicId) =>
      await runtime.runPromise(
        CourseStore.pipe(Effect.flatMap(({ lesson }) => lesson(courseId, topicId))),
      ),
    topics: async (courseId: CourseId) =>
      await runtime.runPromise(
        CourseStore.pipe(Effect.flatMap(({ topics }) => topics(courseId, new Map()))),
      ),
  };
  return { user: userEvent.setup(), store };
}
