import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { parseLesson } from "@martins-monorepo/course-format";
import { Effect, Layer } from "effect";

import { CourseStore } from "./store.ts";

const repositoryCourses = CourseStore.layer(path.resolve(import.meta.dirname, "../courses")).pipe(
  Layer.provide(NodeServices.layer),
);

it.layer(repositoryCourses)("the courses in this repository", (test) => {
  test.effect("have valid maps and valid lessons", () =>
    Effect.gen(function* () {
      const store = yield* CourseStore;
      const courses = yield* store.courses;
      expect(courses).not.toHaveLength(0);

      for (const { id: courseId } of courses) {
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
