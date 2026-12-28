import { existsSync } from "node:fs";
import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { parseLesson } from "@martins-monorepo/course-format";
import { Effect, Layer } from "effect";

import { CourseHistory } from "./history.ts";
import { CourseStore } from "./store.ts";

const directory = process.env["COURSES_DIR"] ?? path.resolve(import.meta.dirname, "../courses");
const courses = CourseStore.layer(directory).pipe(
  Layer.provide(CourseHistory.none),
  Layer.provide(NodeServices.layer),
);

it.layer(courses)("the courses on this machine", (test) => {
  test.effect.skipIf(!existsSync(directory))("have valid maps and valid lessons", () =>
    Effect.gen(function* () {
      const store = yield* CourseStore;
      const all = yield* store.courses;
      expect(all).not.toHaveLength(0);

      for (const { id: courseId } of all) {
        const topics = yield* store.topics(courseId, new Map());
        const known = new Set(topics.map(({ id }) => id));
        const unknown = topics.flatMap(({ requires }) => requires.filter((id) => !known.has(id)));
        expect(unknown).toStrictEqual([]);

        const written = topics.filter(({ lesson }) => lesson === "written");
        expect(written).not.toHaveLength(0);
        for (const { id } of written) {
          const { problems } = parseLesson(yield* store.lesson(courseId, id));
          expect({ courseId, id, problems }).toStrictEqual({ courseId, id, problems: [] });
        }
      }
    }),
  );
});
