import { describe, expect, it } from "vitest";

import { TopicIdSchema } from "./course.ts";
import type { LessonState } from "./course.ts";
import {
  alsoSetAside,
  aroundGoals,
  offMap,
  onMap,
  pathTo,
  standing,
  wouldCreateCycle,
} from "./topic-map.ts";

const id = (value: string) => TopicIdSchema.parse(value);

function topic(
  name: string,
  requires: readonly string[] = [],
  state: { completed?: boolean; lesson?: LessonState; goal?: boolean; setAside?: boolean } = {},
) {
  return {
    id: id(name),
    requires: requires.map((required) => id(required)),
    completed: false,
    lesson: "unwritten" as const,
    illustration: "missing" as const,
    goal: false,
    setAside: false,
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

  it("lists what remains before a goal, prerequisites first", () => {
    expect(pathTo(id("f"), TOPICS)).toStrictEqual(["c", "d", "e", "f"]);
    expect(pathTo(id("a"), TOPICS)).toStrictEqual([]);
  });

  it("detects prerequisites that would loop back", () => {
    expect(wouldCreateCycle(id("b"), [id("f")], TOPICS)).toBe(true);
    expect(wouldCreateCycle(id("f"), [id("b")], TOPICS)).toBe(false);
  });
});

const ids = (topics: readonly { id: string }[]) => topics.map((entry) => entry.id);

describe("setting topics aside", () => {
  const marked = (name: string, mark: { goal?: boolean; setAside?: boolean }) =>
    BRANCHES.map((entry) => (entry.id === name ? { ...entry, ...mark } : entry));
  const BRANCHES = [
    topic("root", [], { completed: true, lesson: "written" }),
    topic("left", ["root"]),
    topic("right", ["root"]),
    topic("only-left", ["left"]),
    topic("deeper-left", ["only-left"]),
    topic("both", ["left", "right"]),
    topic("lesson", ["left"], { lesson: "written" }),
  ];

  it("takes along what nothing else leads to, but never a topic with a lesson", () => {
    expect(alsoSetAside(id("left"), BRANCHES)).toStrictEqual(["only-left", "deeper-left"]);
    expect(ids(onMap(marked("left", { setAside: true })))).toStrictEqual([
      "root",
      "right",
      "both",
      "lesson",
    ]);
  });

  it("no longer counts a set aside topic as a prerequisite", () => {
    const both = onMap(marked("left", { setAside: true })).find((entry) => entry.id === "both");
    expect(both?.requires).toStrictEqual(["right"]);
  });

  it("keeps a goal and the way to it", () => {
    const topics = marked("deeper-left", { goal: true });
    expect(alsoSetAside(id("left"), topics)).toStrictEqual([]);
  });

  it("keeps a topic that was set aside before it got a lesson", () => {
    expect(offMap(marked("lesson", { setAside: true })).size).toBe(0);
  });
});

describe("the map around goals", () => {
  const withGoal = [
    ...TOPICS.map((entry) => ({ ...entry, goal: entry.id === "e" })),
    topic("side", ["b"]),
    topic("side-end", ["side"]),
  ];
  const visible = (opened: readonly string[], selected?: string) =>
    ids(
      aroundGoals(
        withGoal,
        new Set(opened.map((name) => id(name))),
        selected === undefined ? undefined : id(selected),
      ),
    );

  it("shows everything until there is a goal", () => {
    expect(aroundGoals(TOPICS, new Set())).toHaveLength(TOPICS.length);
  });

  it("shows lessons, goals and the way to them", () => {
    expect(visible([])).toStrictEqual(["a", "b", "c", "d", "e"]);
  });

  it("shows what an opened topic leads to, one step at a time", () => {
    expect(visible(["b"])).toStrictEqual(["a", "b", "c", "d", "e", "side"]);
    expect(visible(["b", "side"])).toContain("side-end");
    expect(visible(["side"])).not.toContain("side-end");
  });

  it("always shows the selected topic and what it builds on", () => {
    expect(visible([], "side-end")).toStrictEqual(["a", "b", "c", "d", "e", "side", "side-end"]);
  });
});
