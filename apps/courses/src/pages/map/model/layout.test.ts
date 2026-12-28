import { TopicIdSchema } from "@martins-monorepo/course-format";
import { describe, expect, it } from "vitest";

import { layoutMap, neighbour } from "./layout.ts";

const id = (name: string) => TopicIdSchema.parse(name);
const topic = (name: string, requires: readonly string[] = []) => ({
  id: id(name),
  requires: requires.map((required) => id(required)),
});

const TOPICS = [
  topic("end", ["start", "right"]),
  topic("start"),
  topic("left", ["start"]),
  topic("right", ["start"]),
];

describe("layoutMap", () => {
  it("puts every topic below everything it requires", () => {
    const rows = new Map(layoutMap(TOPICS).nodes.map((node) => [node.topic.id, node.row]));
    expect(Object.fromEntries(rows)).toStrictEqual({ start: 0, left: 1, right: 1, end: 2 });
  });

  it("gives a line that skips a row its own place in that row", () => {
    const { edges, nodes } = layoutMap(TOPICS);
    const skipping = edges.find(({ points }) => points.length === 3);
    expect(skipping?.points.map(({ row, passes }) => [row, passes])).toStrictEqual([
      [0, false],
      [1, true],
      [2, false],
    ]);
    const passing = skipping?.points[1]?.x;
    expect(nodes.filter(({ row }) => row === 1).map(({ x }) => x)).not.toContain(passing);
  });

  it("keeps topics in a row a full column apart", () => {
    const wide = ["a", "b", "c", "d"].map((name) => topic(name, ["start"]));
    const { nodes, columnCount } = layoutMap([topic("start"), ...wide]);
    const row = nodes.filter((node) => node.row === 1).map(({ x }) => x);
    expect(row.toSorted((a, b) => a - b)).toStrictEqual([0.5, 1.5, 2.5, 3.5]);
    expect(nodes.find((node) => node.row === 0)?.x).toBe(2);
    expect(columnCount).toBe(4);
  });

  it("ignores a prerequisite that is not on the visible map", () => {
    const { nodes, edges } = layoutMap([topic("alone", ["hidden"])]);
    expect(nodes).toMatchObject([{ row: 0, x: 0.5 }]);
    expect(edges).toStrictEqual([]);
  });
});

describe("neighbour", () => {
  it.each([
    ["start", "down", "right"],
    ["left", "right", "right"],
    ["right", "left", "left"],
    ["end", "up", "right"],
    ["start", "up", null],
  ] as const)("goes from %s %s to %s", (from, direction, expected) => {
    expect(neighbour(layoutMap(TOPICS), id(from), direction)).toBe(expected);
  });
});
