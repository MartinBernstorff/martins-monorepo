import { CourseIdSchema, TopicIdSchema, TopicTitleSchema } from "@martins-monorepo/course-format";
import { describe, expect, it } from "vitest";

import { searchLessons, splitMatches } from "./search.ts";

function lesson(title: string, ...chapters: { title: string; passages: string[] }[]) {
  return {
    courseId: CourseIdSchema.parse("flow"),
    courseTitle: "Flow",
    topicId: TopicIdSchema.parse(title.toLowerCase().replaceAll(/[^a-z]+/gu, "-")),
    title: TopicTitleSchema.parse(title),
    chapters,
  };
}

const LESSONS = [
  lesson(
    "Busy days",
    { title: "The clinic", passages: ["Patients wait in a long queue.", "Nurses are busy."] },
    { title: "Queue length", passages: ["Count the people."] },
  ),
  lesson("Queue theory", { title: "Start", passages: ["A long and slow line.", "What's C++?"] }),
];

const found = (query: string) =>
  searchLessons(LESSONS, query).map(({ lessonTitle, chapterTitle }) => [lessonTitle, chapterTitle]);

describe("searchLessons", () => {
  it("puts lesson titles first, then chapter titles, then text", () => {
    expect(found("QUEUE")).toStrictEqual([
      ["Queue theory", ""],
      ["Busy days", "Queue length"],
      ["Busy days", "The clinic"],
    ]);
  });

  it("needs every word, and lets the lesson's title supply some of them", () => {
    expect(found("busy people")).toStrictEqual([["Busy days", "Queue length"]]);
    expect(found("patients line")).toStrictEqual([]);
  });

  it("puts the exact phrase before scattered words", () => {
    const scattered = lesson("A", { title: "One", passages: ["long ago, a queue"] });
    const exact = lesson("B", { title: "Two", passages: ["a long queue"] });
    const hits = searchLessons([scattered, exact], "long queue");
    expect(hits.map(({ lessonTitle }) => lessonTitle)).toStrictEqual(["B", "A"]);
  });

  it("takes punctuation literally, and either kind of apostrophe", () => {
    expect(found("c++")).toStrictEqual([["Queue theory", "Start"]]);
    expect(found("what’s")).toStrictEqual([["Queue theory", "Start"]]);
    expect(found(".*")).toStrictEqual([]);
  });

  it("finds nothing for an empty search", () => {
    expect(found("  ")).toStrictEqual([]);
  });

  it("shortens a long passage around the match", () => {
    const long = `${"before ".repeat(50)}needle ${"after ".repeat(50)}`;
    const [hit] = searchLessons([lesson("A", { title: "One", passages: [long] })], "needle");
    expect(hit?.excerpt).toMatch(/^…before .*needle after .*…$/u);
    expect(hit?.excerpt.length).toBeLessThan(200);
  });
});

it("splits text into what matches and what does not", () => {
  expect(splitMatches("A long queue", "QUEUE a")).toStrictEqual([
    { text: "A", isMatch: true },
    { text: " long ", isMatch: false },
    { text: "queue", isMatch: true },
  ]);
});
