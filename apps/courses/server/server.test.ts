import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { CourseIdSchema, TopicIdSchema, TopicSchema } from "@martins-monorepo/course-format";
import { Context, Deferred, Effect, Fiber, FileSystem, Layer, Logger, Path } from "effect";
import { HttpRouter } from "effect/http";
import { z } from "zod";

import { apiRoutes } from "./api.ts";
import { ClaudeCode } from "./claude-code.ts";
import type { AskClaude } from "./claude-code.ts";
import { CourseHistory } from "./history.ts";
import { Illustrator } from "./illustrator.ts";
import { LessonWriter } from "./lesson-writer.ts";
import { CourseStore } from "./store.ts";

const COURSE = CourseIdSchema.parse("flow");
const KINDS = TopicIdSchema.parse("kinds");
const CreatedSchema = z.object({ id: TopicIdSchema });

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

const svg = (content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">${content}</svg>`;
const DRAWN = svg('<rect width="640" height="400" fill="#fc0"/>');
const COVER = `<guide># Linocut</guide>\n${DRAWN}`;

const COURSE_CONTENT = {
  title: "Flow",
  mission: "Learn flow.",
  topics: [
    { id: "kinds", title: "Kinds", question: "What kind?", requires: [] },
    { id: "little", title: "Little's law", question: "", requires: ["kinds"] },
  ],
};

const answering = (...answers: readonly string[]) => {
  const prompts: string[] = [];
  const ask: AskClaude = ({ prompt }) =>
    Effect.sync(() => {
      prompts.push(prompt);
      return answers[Math.min(prompts.length, answers.length) - 1] ?? "";
    });
  return { ask, prompts };
};

const setUp = Effect.fnUntraced(function* (
  write: AskClaude = answering(LESSON).ask,
  draw: AskClaude = answering(COVER).ask,
) {
  const ask: AskClaude = (request) => (request.system === "Draw." ? draw(request) : write(request));
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "courses-test-" });
  const inCourse = (file: string) => paths.join(root, COURSE, file);
  yield* fs.makeDirectory(inCourse("sources"), { recursive: true });
  yield* fs.writeFileString(inCourse("sources/TOPIC.md"), "About flow.");
  yield* fs.writeFileString(inCourse("course.json"), JSON.stringify(COURSE_CONTENT));

  const logged: unknown[] = [];
  const logger = Logger.layer([Logger.make(({ message }) => logged.push(message))]);
  const store = CourseStore.layer(root).pipe(Layer.provide(CourseHistory.none));
  const services = yield* Layer.build(
    LessonWriter.layer("Teach.").pipe(
      Layer.provideMerge(Illustrator.layer("Draw.")),
      Layer.provide(Layer.succeed(ClaudeCode, { ask })),
      Layer.provideMerge(store),
      Layer.provideMerge(logger),
    ),
  );
  const { handler } = yield* Effect.acquireRelease(
    Effect.sync(() =>
      HttpRouter.toWebHandler(
        apiRoutes.pipe(Layer.provide(Layer.succeedContext(services)), Layer.provide(logger)),
        { disableLogger: true },
      ),
    ),
    ({ dispose }) => Effect.promise(dispose),
  );

  const send = (method: string, url: string, body: unknown = {}, headers = {}) =>
    Effect.promise(
      async () =>
        await handler(
          new Request(`http://localhost/api/courses/flow${url}`, {
            method,
            headers: { "content-type": "application/json", ...headers },
            ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
          }),
          services,
        ),
    );
  const read = (method: string, url: string, body?: unknown) =>
    send(method, url, body).pipe(
      Effect.flatMap((response) =>
        Effect.promise(async (): Promise<unknown> => await response.json()),
      ),
    );
  const writer = Context.get(services, LessonWriter);
  const illustrator = Context.get(services, Illustrator);

  return {
    writer,
    logged,
    send,
    read,
    topics: read("GET", "/topics").pipe(Effect.map((json) => z.array(TopicSchema).parse(json))),
    addTopic: (title: string) =>
      read("POST", "/topics", { title }).pipe(Effect.map((json) => CreatedSchema.parse(json).id)),
    write: (topicId = KINDS) =>
      writer.start(COURSE, topicId).pipe(
        Effect.flatMap((fiber) => Fiber.join(fiber)),
        Effect.provide(services),
      ),
    illustrate: () =>
      illustrator.start(COURSE, KINDS).pipe(
        Effect.flatMap((fiber) => Fiber.join(fiber)),
        Effect.provide(services),
      ),
    stored: (file: string) => fs.readFileString(inCourse(file)),
    store: (file: string, content: string) => fs.writeFileString(inCourse(file), content),
    files: (directory: string) => fs.readDirectory(inCourse(directory)),
  };
});

it.layer(NodeServices.layer)("the courses server", (test) => {
  describe("writing a lesson", () => {
    test.effect("gives Claude the sources and the map, then saves the lesson and its ideas", () =>
      Effect.gen(function* () {
        const { ask, prompts } = answering(LESSON);
        const { write, topics, read } = yield* setUp(ask);
        yield* write();

        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain("About flow.");
        expect(prompts[0]).toContain("<mission>\nLearn flow.\n</mission>");
        expect(prompts[0]).toContain("- little: Little's law, requires kinds");

        const saved = yield* topics;
        expect(saved.map(({ id, requires, lesson }) => [id, requires, lesson])).toStrictEqual([
          ["kinds", [], "written"],
          ["little", ["kinds"], "unwritten"],
          ["queues", ["kinds"], "unwritten"],
          ["slack", ["kinds"], "unwritten"],
        ]);
        expect(yield* read("GET", "/topics/kinds/lesson")).toStrictEqual({
          source: `${LESSON}\n`,
        });
      }),
    );

    test.effect("tells Claude the learner's mission, goals and what does not interest them", () =>
      Effect.gen(function* () {
        const { ask, prompts } = answering(LESSON);
        const { write, send } = yield* setUp(ask);
        yield* write();
        yield* send("PATCH", "", { mission: "Run a clinic." });
        yield* send("PATCH", "/topics/little", { goal: true });
        yield* send("PATCH", "/topics/queues", { setAside: true });
        yield* write();
        expect(prompts[1]).toContain("<mission>\nRun a clinic.\n</mission>");
        expect(prompts[1]).toContain("- little: Little's law (goal), requires kinds");
        expect(prompts[1]).toContain("- queues: Queues (not interested), requires kinds");
      }),
    );

    test.effect("asks Claude to repair a lesson that breaks the format", () =>
      Effect.gen(function* () {
        const { ask, prompts } = answering(LESSON.replace("Text.", "<Quiz>"), LESSON);
        const { write, topics } = yield* setUp(ask);
        yield* write();
        expect(prompts[1]).toContain("Line 7: <Quiz> is never closed");
        expect((yield* topics)[0]?.lesson).toBe("written");
      }),
    );

    test.effect("saves nothing and reports the failure when the repair fails too", () =>
      Effect.gen(function* () {
        const { write, topics, logged } = yield* setUp(answering("Sorry.").ask);
        yield* write();
        expect((yield* topics).map(({ lesson }) => lesson)).toStrictEqual(["failed", "unwritten"]);
        expect(logged).toHaveLength(1);
      }),
    );

    test.effect("can be tried again after a failure", () =>
      Effect.gen(function* () {
        const { write, topics } = yield* setUp(answering("Sorry.", "Sorry.", LESSON).ask);
        yield* write();
        yield* write();
        expect((yield* topics)[0]?.lesson).toBe("written");
      }),
    );

    test.effect("refuses to write or delete a lesson that is being written", () =>
      Effect.gen(function* () {
        const answer = yield* Deferred.make<string>();
        const { writer, send, topics } = yield* setUp(() => Deferred.await(answer));
        const fiber = yield* writer.start(COURSE, KINDS);
        expect((yield* topics)[0]?.lesson).toBe("writing");
        expect((yield* send("POST", "/topics/kinds/lesson")).status).toBe(409);
        expect((yield* send("DELETE", "/topics/kinds/lesson")).status).toBe(409);
        yield* Deferred.succeed(answer, LESSON);
        yield* Fiber.join(fiber);
        expect((yield* topics)[0]?.lesson).toBe("written");
      }),
    );

    test.effect("writes at most two lessons at once", () =>
      Effect.gen(function* () {
        const { send, addTopic } = yield* setUp(() => Effect.never);
        const third = yield* addTopic("Third");
        const statuses = yield* Effect.forEach(["kinds", "little", third], (topic) =>
          send("POST", `/topics/${topic}/lesson`).pipe(Effect.map(({ status }) => status)),
        );
        expect(statuses).toStrictEqual([202, 202, 409]);
      }),
    );

    test.effect("places the learner's own topic where Claude says it belongs", () =>
      Effect.gen(function* () {
        const placed = LESSON.replace("requires:", "requires: little, unknown");
        const { addTopic, write, topics } = yield* setUp(answering(placed).ask);
        const id = yield* addTopic("Kinds!");
        expect(id).toBe("kinds-2");
        yield* write(id);
        const topic = (yield* topics).find((candidate) => candidate.id === id);
        expect(topic?.requires).toStrictEqual(["little"]);
      }),
    );
  });

  describe("illustrating a lesson", () => {
    const withLesson = Effect.fnUntraced(function* (...answers: readonly string[]) {
      const { ask, prompts } = answering(...answers);
      const course = yield* setUp(undefined, ask);
      yield* course.write();
      yield* course.illustrate();
      return { ...course, prompts };
    });

    test.effect(
      "gives the course a style and a cover, and the lesson a picture in that style",
      () =>
        Effect.gen(function* () {
          const { topics, send, stored } = yield* withLesson(COVER);
          expect((yield* topics)[0]?.illustration).toBe("drawn");
          expect(yield* stored("illustrations/STYLE.md")).toBe("# Linocut\n");
          for (const url of ["/cover", "/topics/kinds/illustration"]) {
            const response = yield* send("GET", url);
            expect(response.headers.get("content-type")).toContain("image/svg+xml");
            expect(response.headers.get("content-security-policy")).toContain("sandbox");
            expect(yield* Effect.promise(async () => await response.text())).toBe(`${DRAWN}\n`);
          }
        }),
    );

    test.effect("keeps the style of the course for its next pictures", () =>
      Effect.gen(function* () {
        const { illustrate, prompts } = yield* withLesson(COVER);
        const before = prompts.length;
        yield* illustrate();
        const later = prompts.slice(before);
        expect(later).toHaveLength(2);
        expect(later[0]).toContain("# Linocut");
        expect(later[0]).toContain("title: Kinds");
      }),
    );

    test.effect("shows Claude its drawing, and takes the improved one", () =>
      Effect.gen(function* () {
        const better = svg('<circle r="9"/>');
        const images: boolean[] = [];
        const { write, illustrate, stored } = yield* setUp(undefined, ({ image }) =>
          Effect.sync(() => {
            images.push(image !== undefined);
            return image === undefined ? COVER : better;
          }),
        );
        yield* write();
        yield* illustrate();
        expect(images).toContain(true);
        expect(yield* stored("illustrations/lessons/kinds.svg")).toBe(`${better}\n`);
      }),
    );

    test.effect("saves nothing when the drawing is unsafe twice, and keeps the lesson", () =>
      Effect.gen(function* () {
        const unsafe = `<guide># Linocut</guide>${svg("<script/>")}`;
        const { topics, prompts, files, send } = yield* withLesson(unsafe);
        expect(prompts[1]).toContain("<script> is not allowed");
        expect((yield* topics)[0]).toMatchObject({ lesson: "written", illustration: "missing" });
        expect(yield* files(".")).not.toContain("illustrations");
        expect((yield* send("GET", "/cover")).status).toBe(404);
      }),
    );

    test.effect("deletes the picture with its lesson, but keeps the style", () =>
      Effect.gen(function* () {
        const { send, topics, files } = yield* withLesson(COVER);
        yield* send("DELETE", "/topics/kinds/lesson");
        expect((yield* topics)[0]?.illustration).toBe("missing");
        expect(yield* files("illustrations")).toContain("STYLE.md");
      }),
    );
  });

  describe("deleting a lesson", () => {
    test.effect("removes the text and unused ideas, but keeps the topic and its progress", () =>
      Effect.gen(function* () {
        const { write, send, topics } = yield* setUp();
        yield* write();
        yield* send("PATCH", "/topics/kinds", { completed: true, chapter: 2 });
        expect((yield* send("DELETE", "/topics/kinds/lesson")).status).toBe(204);
        const saved = yield* topics;
        expect(saved[0]).toMatchObject({ lesson: "unwritten", completed: true, chapter: 0 });
        expect(saved.map(({ id }) => id)).toStrictEqual(["kinds", "little"]);
        expect((yield* send("DELETE", "/topics/kinds/lesson")).status).toBe(404);
      }),
    );

    test.effect("keeps an idea that has a lesson, and what that idea builds on", () =>
      Effect.gen(function* () {
        const nested = LESSON.replace(
          "  - kinds: Kinds | What kind?",
          "  - batches: Batches | How big?",
        );
        const { write, send, topics } = yield* setUp(answering(nested, LESSON).ask);
        yield* write();
        yield* write(TopicIdSchema.parse("batches"));
        yield* send("DELETE", "/topics/kinds/lesson");
        const ids = (yield* topics).map(({ id }) => id);
        expect(ids).toStrictEqual(["kinds", "little", "queues", "batches"]);
      }),
    );

    test.effect("removes a topic the learner typed in, together with its ideas", () =>
      Effect.gen(function* () {
        const { addTopic, write, send, topics } = yield* setUp();
        const id = yield* addTopic("Test");
        yield* write(id);
        yield* send("DELETE", `/topics/${id}/lesson`);
        expect((yield* topics).map((topic) => topic.id)).toStrictEqual(["kinds", "little"]);
      }),
    );
  });

  describe("changing a topic", () => {
    test.effect("keeps every change when several arrive at once", () =>
      Effect.gen(function* () {
        const { send, topics, files } = yield* setUp();
        yield* Effect.all(
          [
            send("PATCH", "/topics/kinds", { completed: true }),
            send("PATCH", "/topics/kinds", { chapter: 3 }),
            send("PATCH", "/topics/little", { goal: true }),
          ],
          { concurrency: "unbounded" },
        );
        expect(yield* topics).toMatchObject([
          { completed: true, chapter: 3, goal: false },
          { completed: false, goal: true },
        ]);
        expect((yield* files(".")).filter((name) => name.endsWith(".tmp"))).toStrictEqual([]);
      }),
    );

    test.effect("keeps progress out of the course file", () =>
      Effect.gen(function* () {
        const { send, stored } = yield* setUp();
        const before = yield* stored("course.json");
        yield* send("PATCH", "/topics/kinds", { completed: true, chapter: 1 });
        yield* send("PATCH", "/topics/little", { goal: true });
        yield* send("PATCH", "", { mission: "Mine." });
        expect(yield* stored("course.json")).toBe(before);
        expect(JSON.parse(yield* stored("progress.json"))).toStrictEqual({
          mission: "Mine.",
          goals: ["little"],
          setAside: [],
          topics: { kinds: { completed: true, chapter: 1 } },
        });
      }),
    );

    test.effect("clears a goal once it is reached", () =>
      Effect.gen(function* () {
        const { send, topics } = yield* setUp();
        yield* send("PATCH", "/topics/kinds", { goal: true });
        yield* send("PATCH", "/topics/kinds", { completed: true });
        expect((yield* topics)[0]?.goal).toBe(false);
      }),
    );

    test.effect("turns the destination of an older version into a goal", () =>
      Effect.gen(function* () {
        const { store, topics } = yield* setUp();
        yield* store("progress.json", JSON.stringify({ destination: "little", topics: {} }));
        expect((yield* topics).map(({ goal }) => goal)).toStrictEqual([false, true]);
      }),
    );

    test.effect("puts a set aside topic back when it becomes a goal", () =>
      Effect.gen(function* () {
        const { send, topics } = yield* setUp();
        yield* send("PATCH", "/topics/little", { setAside: true });
        expect((yield* topics)[1]?.setAside).toBe(true);
        yield* send("PATCH", "/topics/little", { goal: true });
        expect((yield* topics)[1]).toMatchObject({ goal: true, setAside: false });
      }),
    );
  });

  test.effect("lists the lessons that are written, for the search", () =>
    Effect.gen(function* () {
      const { write, read } = yield* setUp();
      expect(yield* read("GET", "/../../lessons")).toStrictEqual([]);
      yield* write();
      expect(yield* read("GET", "/../../lessons")).toStrictEqual([
        {
          courseId: "flow",
          courseTitle: "Flow",
          topicId: "kinds",
          title: "Kinds",
          source: `${LESSON}\n`,
        },
      ]);
    }),
  );

  describe("requests the server refuses", () => {
    test.effect.each([
      ["another site", { "sec-fetch-site": "cross-site" }],
      ["a plain form", { "content-type": "text/plain" }],
    ] as const)("rejects changes from %s", ([, headers]) =>
      Effect.gen(function* () {
        const { send, files } = yield* setUp();
        const response = yield* send("PATCH", "/topics/kinds", { completed: true }, headers);
        expect(response.status).toBe(403);
        expect(yield* files(".")).not.toContain("progress.json");
      }),
    );

    test.effect.each([
      ["GET", "/topics/missing/lesson", 404],
      ["GET", "/topics/..%2F..%2Fcourse/lesson", 400],
      ["PATCH", "/topics/kinds", 400],
      ["POST", "/topics/missing/lesson", 404],
      ["GET", "/cover", 404],
      ["GET", "/topics/kinds/illustration", 404],
      ["POST", "/topics/kinds/illustration", 404],
      ["GET", "/nothing", 404],
    ] as const)("answers %s %s with %i", ([method, url, status]) =>
      Effect.gen(function* () {
        const { send } = yield* setUp();
        expect((yield* send(method, url, { chapter: -1 })).status).toBe(status);
      }),
    );

    test.effect("reports a damaged course as its own fault, and hides the details", () =>
      Effect.gen(function* () {
        const { send, read, store, logged } = yield* setUp();
        yield* store("course.json", "{");
        expect((yield* send("GET", "/topics")).status).toBe(500);
        expect(yield* read("GET", "/topics")).toStrictEqual({
          message: "Something went wrong on the server",
        });
        expect(logged).toHaveLength(2);
      }),
    );
  });
});
