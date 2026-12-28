import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { createMemoryHistory } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { CourseIdSchema, TopicIdSchema } from "@web-monorepo/course-format";
import { afterEach, beforeEach, vi } from "vitest";

import { createApi } from "../../server/api.ts";
import type { AskClaude } from "../../server/claude-code.ts";
import { createLessonWriter } from "../../server/lesson-writer.ts";
import { createCourseStore } from "../../server/store.ts";
import { App } from "./app.tsx";

export const LESSON = `---
title: Kinds
requires:
---
## Monday, 07:00

<Scenario role="You run a clinic.">
### 07:00 Situation
The room is **full**.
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

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "courses-app-"));
  await mkdir(path.join(root, "flow", "lessons"), { recursive: true });
  await writeFile(path.join(root, "flow", "lessons", "kinds.md"), LESSON);
  await writeFile(
    path.join(root, "flow", "course.json"),
    JSON.stringify({
      title: "Flow",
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
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
});

export function openApp(url: string, ask: AskClaude = async () => await Promise.resolve(LESSON)) {
  const store = createCourseStore(root);
  const reportError = vi.fn<(error: unknown) => void>();
  const writer = createLessonWriter({ store, ask, system: "Teach.", reportError });
  const api = createApi({ store, writer, reportError });
  vi.stubGlobal("fetch", async (target: string, init?: RequestInit) => {
    return await api(new Request(new URL(target, "http://localhost"), init));
  });
  render(<App history={createMemoryHistory({ initialEntries: [url] })} />);
  return { user: userEvent.setup(), store };
}
