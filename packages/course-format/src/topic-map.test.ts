import { describe, expect, it } from "vitest";

import { TopicIdSchema } from "./course.ts";
import type { LessonState } from "./course.ts";
import { horizon, pathTo, standing, wouldCreateCycle } from "./topic-map.ts";

const id = (value: string) => TopicIdSchema.parse(value);

function topic(
  name: string,
  requires: readonly string[] = [],
  state: { completed?: boolean; lesson?: LessonState; destination?: boolean } = {},
) {
  return {
    id: id(name),
    requires: requires.map((required) => id(required)),
    completed: false,
    lesson: "unwritten" as const,
    destination: false,
    ...state,
  };
}

const TOPICS = [
  topic("a", [], { completed: true, lesson: "written" }),
  topic("b", ["a"], { completed: true, lesson: "written" }),
  topic("c", ["b"], { lesson: "written" }),
  topic("d", ["b"]),
  topic("e", ["c", "d"]),
  topic("f", ["e"]),
  topic("g", ["f"]),
];

describe("topic map", () => {
  it("derives where each topic stands from what is completed", () => {
    expect(TOPICS.map((entry) => standing(entry, TOPICS))).toStrictEqual([
      "known",
      "edge",
      "ready",
      "next",
      "far",
      "far",
      "far",
    ]);
  });

  it("lists what remains before a destination, prerequisites first", () => {
    expect(pathTo(id("f"), TOPICS)).toStrictEqual(["c", "d", "e", "f"]);
    expect(pathTo(id("a"), TOPICS)).toStrictEqual([]);
  });

  it("detects prerequisites that would loop back", () => {
    expect(wouldCreateCycle(id("b"), [id("f")], TOPICS)).toBe(true);
    expect(wouldCreateCycle(id("f"), [id("b")], TOPICS)).toBe(false);
  });

  it("shows only a few steps past the focus, and the way to the destination", () => {
    expect(horizon(TOPICS, id("c"), 1).map((entry) => entry.id)).toStrictEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);
    const withDestination = TOPICS.map((entry) => ({ ...entry, destination: entry.id === "g" }));
    expect(horizon(withDestination, null, 0)).toHaveLength(TOPICS.length);
  });
});
