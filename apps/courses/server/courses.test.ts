import path from "node:path";

import { parseLesson } from "@web-monorepo/course-format";
import { describe, expect, it } from "vitest";

import { createCourseStore } from "./store.ts";

const store = createCourseStore(path.resolve(import.meta.dirname, "../courses"));
const courses = await store.courses();

describe("the courses in this repository", () => {
  it.each(courses)("$title has a valid map and valid lessons", async ({ id }) => {
    const topics = await store.topics(id, () => null);
    const known = new Set(topics.map((topic) => topic.id));
    expect(
      topics.flatMap(({ requires }) => requires.filter((required) => !known.has(required))),
    ).toStrictEqual([]);

    const written = topics.filter(({ lesson }) => lesson === "written");
    expect(written).not.toHaveLength(0);
    const problems = await Promise.all(
      written.map(async (topic) => parseLesson(await store.lesson(id, topic.id)).problems),
    );
    expect(problems.flat()).toStrictEqual([]);
  });
});
