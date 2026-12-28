import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { CourseIdSchema, TopicIdSchema, TopicSchema } from "@web-monorepo/course-format";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { createApi } from "./api.ts";
import type { AskClaude } from "./claude-code.ts";
import { createLessonWriter } from "./lesson-writer.ts";
import { createCourseStore } from "./store.ts";

const COURSE = CourseIdSchema.parse("flow");
const KINDS = TopicIdSchema.parse("kinds");

const LESSON = `---
title: Kinds
requires:
---
## Start

Text.

<Next>
- queues: Queues | Why wait?
  - kinds: Kinds | What kind?
    - slack: Slack | What is idle time worth?
</Next>`;

let root = "";

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "courses-test-"));
  await mkdir(path.join(root, COURSE, "sources"), { recursive: true });
  await writeFile(path.join(root, COURSE, "sources", "TOPIC.md"), "Mission: learn flow.");
  await writeFile(
    path.join(root, COURSE, "course.json"),
    JSON.stringify({
      title: "Flow",
      topics: [
        { id: "kinds", title: "Kinds", question: "What kind?", requires: [] },
        { id: "little", title: "Little's law", question: "", requires: ["kinds"] },
      ],
    }),
  );
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

function setUp(ask: AskClaude = async () => await Promise.resolve(LESSON)) {
  const store = createCourseStore(root);
  const reportError = vi.fn<(error: unknown) => void>();
  const writer = createLessonWriter({ store, ask, system: "Teach.", reportError });
  const api = createApi({ store, writer, reportError });
  const send = async (method: string, url: string, body: unknown = {}, headers = {}) =>
    await api(
      new Request(`http://localhost/api/courses/flow${url}`, {
        method,
        headers: { "content-type": "application/json", ...headers },
        ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
      }),
    );
  const topics = async () => {
    const response = await send("GET", "/topics");
    return z.array(TopicSchema).parse(await response.json());
  };
  return { store, writer, reportError, send, topics };
}

async function stored(file: string) {
  return await readFile(path.join(root, COURSE, file), "utf8");
}

describe("writing a lesson", () => {
  it("gives Claude the sources and the map, then saves the lesson and its new ideas", async () => {
    const ask = vi.fn<AskClaude>(async () => await Promise.resolve(LESSON));
    const { writer, topics, send } = setUp(ask);
    const { finished } = await writer.start(COURSE, KINDS);
    expect(writer.state(COURSE, KINDS)).toBe("writing");
    await finished;

    expect(ask).toHaveBeenCalledOnce();
    const prompt = ask.mock.calls[0]?.[0].prompt;
    expect(prompt).toContain("Mission: learn flow.");
    expect(prompt).toContain("- little: Little's law, requires kinds");

    const saved = await topics();
    expect(saved.map(({ id, requires, lesson }) => [id, requires, lesson])).toStrictEqual([
      ["kinds", [], "written"],
      ["little", ["kinds"], "unwritten"],
      ["queues", ["kinds"], "unwritten"],
      ["slack", ["kinds"], "unwritten"],
    ]);
    const response = await send("GET", "/topics/kinds/lesson");
    expect(await response.json()).toStrictEqual({ source: `${LESSON}\n` });
  });

  it("asks Claude to repair a lesson that breaks the format", async () => {
    const ask = vi
      .fn<AskClaude>()
      .mockResolvedValueOnce(LESSON.replace("Text.", "<Quiz>"))
      .mockResolvedValueOnce(LESSON);
    const { writer, topics } = setUp(ask);
    await (
      await writer.start(COURSE, KINDS)
    ).finished;
    expect(ask.mock.calls[1]?.[0].prompt).toContain("Line 7: <Quiz> is never closed");
    expect((await topics())[0]?.lesson).toBe("written");
  });

  it("saves nothing and reports the failure when the repair fails too", async () => {
    const { writer, topics, reportError } = setUp(async () => await Promise.resolve("Sorry."));
    await (
      await writer.start(COURSE, KINDS)
    ).finished;
    const saved = await topics();
    expect(saved.map(({ lesson }) => lesson)).toStrictEqual(["failed", "unwritten"]);
    expect(reportError).toHaveBeenCalledOnce();
  });

  it("refuses to write the same lesson twice at once", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { writer, send } = setUp(async () => await promise);
    const { finished } = await writer.start(COURSE, KINDS);
    expect((await send("POST", "/topics/kinds/lesson")).status).toBe(409);
    resolve(LESSON);
    await finished;
  });

  it("places the learner's own topic where Claude says it belongs", async () => {
    const { send, writer, topics } = setUp(
      async () => await Promise.resolve(LESSON.replace("requires:", "requires: little, unknown")),
    );
    const response = await send("POST", "/topics", { title: "Kinds!" });
    const { id } = z.object({ id: TopicIdSchema }).parse(await response.json());
    expect(id).toBe("kinds-2");
    await (
      await writer.start(COURSE, id)
    ).finished;
    expect((await topics()).find((topic) => topic.id === id)?.requires).toStrictEqual(["little"]);
  });
});

describe("deleting a lesson", () => {
  it("removes the text and the ideas nobody used, but keeps the topic and its progress", async () => {
    const { writer, send, topics } = setUp();
    await (
      await writer.start(COURSE, KINDS)
    ).finished;
    await send("PATCH", "/topics/kinds", { completed: true, chapter: 2 });
    expect((await send("DELETE", "/topics/kinds/lesson")).status).toBe(204);
    const saved = await topics();
    expect(saved[0]).toMatchObject({ lesson: "unwritten", completed: true, chapter: 0 });
    expect(saved.map(({ id }) => id)).toStrictEqual(["kinds", "little"]);
    expect((await send("DELETE", "/topics/kinds/lesson")).status).toBe(404);
  });

  it("keeps an idea that has a lesson, and what that idea builds on", async () => {
    const { writer, send, topics } = setUp();
    const nested = LESSON.replace(
      "  - kinds: Kinds | What kind?",
      "  - batches: Batches | How big?",
    );
    const { writer: nestedWriter } = setUp(async () => await Promise.resolve(nested));
    await (
      await nestedWriter.start(COURSE, KINDS)
    ).finished;
    await (
      await writer.start(COURSE, TopicIdSchema.parse("batches"))
    ).finished;
    await send("DELETE", "/topics/kinds/lesson");
    const ids = (await topics()).map(({ id }) => id);
    expect(ids).toStrictEqual(["kinds", "little", "queues", "batches"]);
  });

  it("removes a topic the learner typed in, together with its ideas", async () => {
    const { send, writer, topics } = setUp();
    const response = await send("POST", "/topics", { title: "Test" });
    const { id } = z.object({ id: TopicIdSchema }).parse(await response.json());
    await (
      await writer.start(COURSE, id)
    ).finished;
    await send("DELETE", `/topics/${id}/lesson`);
    expect((await topics()).map((topic) => topic.id)).toStrictEqual(["kinds", "little"]);
  });

  it("refuses while the lesson is being written", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { writer, send } = setUp(async () => await promise);
    const { finished } = await writer.start(COURSE, KINDS);
    expect((await send("DELETE", "/topics/kinds/lesson")).status).toBe(409);
    resolve(LESSON);
    await finished;
  });
});

describe("changing a topic", () => {
  it("keeps every change when several arrive at once", async () => {
    const { send, topics } = setUp();
    await Promise.all([
      send("PATCH", "/topics/kinds", { completed: true }),
      send("PATCH", "/topics/kinds", { chapter: 3 }),
      send("PATCH", "/topics/little", { destination: true }),
    ]);
    expect(await topics()).toMatchObject([
      { completed: true, chapter: 3, destination: false },
      { completed: false, destination: true },
    ]);
  });

  it("keeps progress out of the course file, which is public", async () => {
    const { send } = setUp();
    const before = await stored("course.json");
    await send("PATCH", "/topics/kinds", { completed: true, chapter: 1 });
    await send("PATCH", "/topics/little", { destination: true });
    expect(await stored("course.json")).toBe(before);
    expect(JSON.parse(await stored("progress.json"))).toStrictEqual({
      destination: "little",
      topics: { kinds: { completed: true, chapter: 1 } },
    });
  });

  it("clears the destination once it is reached", async () => {
    const { send, topics } = setUp();
    await send("PATCH", "/topics/kinds", { destination: true });
    await send("PATCH", "/topics/kinds", { completed: true });
    expect((await topics())[0]?.destination).toBe(false);
  });
});

describe("requests the server refuses", () => {
  it.each([
    ["another site", { "sec-fetch-site": "cross-site" }],
    ["a plain form", { "content-type": "text/plain" }],
  ])("rejects changes from %s", async (_name, headers) => {
    const { send } = setUp();
    const response = await send("PATCH", "/topics/kinds", { completed: true }, headers);
    expect(response.status).toBe(403);
    expect(await readFile(path.join(root, COURSE, "course.json"), "utf8")).not.toContain("true");
  });

  it.each([
    ["GET", "/topics/missing/lesson", 404],
    ["GET", "/topics/..%2F..%2Fcourse/lesson", 400],
    ["PATCH", "/topics/kinds", 400],
    ["POST", "/topics/missing/lesson", 404],
  ])("answers %s %s with %i", async (method, url, status) => {
    const { send } = setUp();
    expect((await send(method, url, { chapter: -1 })).status).toBe(status);
  });
});
