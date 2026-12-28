import type { Topic, TopicId } from "@martins-monorepo/course-format";

const PASSING_LINE_WIDTH = 0.3;
const SWEEPS = 6;

type LayoutTopic = Pick<Topic, "id" | "requires">;

export type PlacedTopic<T> = { topic: T; x: number; row: number };
export type EdgePoint = { x: number; row: number; passes: boolean };
export type Edge = { from: TopicId; to: TopicId; points: readonly EdgePoint[] };
export type MapLayout<T> = {
  nodes: readonly PlacedTopic<T>[];
  edges: readonly Edge[];
  rowCount: number;
  columnCount: number;
};

type Slot<T> = { topic: T | null; above: Slot<T>[]; below: Slot<T>[]; x: number; row: number };

function rowsByTopic<T extends LayoutTopic>(topics: readonly T[]) {
  const known = new Map(topics.map((topic) => [topic.id, topic]));
  const rows = new Map<TopicId, number>();
  const rowOf = (topic: T): number => {
    const existing = rows.get(topic.id);
    if (existing !== undefined) {
      return existing;
    }
    const above = topic.requires.flatMap((id) => {
      const required = known.get(id);
      return required === undefined ? [] : [rowOf(required)];
    });
    const row = above.length === 0 ? 0 : 1 + Math.max(...above);
    rows.set(topic.id, row);
    return row;
  };
  for (const topic of topics) {
    rowOf(topic);
  }
  return rows;
}

function widthOf<T>(slot: Slot<T>) {
  return slot.topic === null ? PASSING_LINE_WIDTH : 1;
}

function average(values: readonly number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function closestWithoutOverlap(wanted: readonly number[], widths: readonly number[]) {
  let offset = 0;
  const offsets = widths.map((width, index) => {
    offset += index === 0 ? 0 : (width + (widths[index - 1] ?? 0)) / 2;
    return offset;
  });
  const groups: { sum: number; count: number }[] = [];
  for (const [index, position] of wanted.entries()) {
    let sum = position - (offsets[index] ?? 0);
    let count = 1;
    let previous = groups.at(-1);
    while (previous !== undefined && previous.sum / previous.count >= sum / count) {
      sum += previous.sum;
      count += previous.count;
      groups.pop();
      previous = groups.at(-1);
    }
    groups.push({ sum, count });
  }
  return groups
    .flatMap(({ sum, count }) => Array.from({ length: count }, () => sum / count))
    .map((position, index) => position + (offsets[index] ?? 0));
}

function arrange<T>(row: Slot<T>[], side: "above" | "below") {
  const wantedX = new Map(
    row.map((slot) => {
      const connected = slot[side].map(({ x }) => x);
      return [slot, connected.length === 0 ? slot.x : average(connected)];
    }),
  );
  const ordered = row.toSorted((a, b) => (wantedX.get(a) ?? 0) - (wantedX.get(b) ?? 0));
  const positions = closestWithoutOverlap(
    ordered.map((slot) => wantedX.get(slot) ?? 0),
    ordered.map((slot) => widthOf(slot)),
  );
  for (const [index, slot] of ordered.entries()) {
    slot.x = positions[index] ?? slot.x;
  }
}

function connect<T>(above: Slot<T>, below: Slot<T>) {
  above.below.push(below);
  below.above.push(above);
}

export function layoutMap<T extends LayoutTopic>(topics: readonly T[]): MapLayout<T> {
  const rowOf = rowsByTopic(topics);
  const slots = new Map<TopicId, Slot<T>>();
  const rows: Slot<T>[][] = [];
  const addSlot = (topic: T | null, row: number) => {
    const siblings = (rows[row] ??= []);
    const slot: Slot<T> = { topic, above: [], below: [], x: siblings.length, row };
    siblings.push(slot);
    return slot;
  };
  const edges: { from: TopicId; to: TopicId; path: Slot<T>[] }[] = [];

  for (const topic of topics.toSorted((a, b) => (rowOf.get(a.id) ?? 0) - (rowOf.get(b.id) ?? 0))) {
    const target = addSlot(topic, rowOf.get(topic.id) ?? 0);
    slots.set(topic.id, target);
    for (const id of topic.requires) {
      const source = slots.get(id);
      if (source !== undefined) {
        const path = [source];
        let last = source;
        for (let between = source.row + 1; between < target.row; between += 1) {
          const passing = addSlot(null, between);
          connect(last, passing);
          path.push(passing);
          last = passing;
        }
        connect(last, target);
        edges.push({ from: id, to: topic.id, path: [...path, target] });
      }
    }
  }

  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    for (const row of rows) {
      arrange(row, "above");
    }
    for (const row of rows.toReversed()) {
      arrange(row, "below");
    }
  }

  const all = rows.flat();
  const left = Math.min(...all.map((slot) => slot.x - widthOf(slot) / 2));
  const right = Math.max(...all.map((slot) => slot.x + widthOf(slot) / 2));
  return {
    nodes: all.flatMap(({ topic, x, row }) =>
      topic === null ? [] : [{ topic, x: x - left, row }],
    ),
    edges: edges.map(({ from, to, path }) => ({
      from,
      to,
      points: path.map(({ x, row, topic }) => ({ x: x - left, row, passes: topic === null })),
    })),
    rowCount: rows.length,
    columnCount: all.length === 0 ? 0 : right - left,
  };
}

export type Direction = "up" | "down" | "left" | "right";

export function neighbour<T extends Pick<Topic, "id">>(
  { nodes }: MapLayout<T>,
  from: TopicId,
  direction: Direction,
): TopicId | null {
  const current = nodes.find(({ topic }) => topic.id === from);
  if (current === undefined) {
    return null;
  }
  const isCandidate = {
    up: (node: PlacedTopic<T>) => node.row === current.row - 1,
    down: (node: PlacedTopic<T>) => node.row === current.row + 1,
    left: (node: PlacedTopic<T>) => node.row === current.row && node.x < current.x,
    right: (node: PlacedTopic<T>) => node.row === current.row && node.x > current.x,
  }[direction];
  const [closest] = nodes
    .filter((node) => isCandidate(node))
    .toSorted((a, b) => Math.abs(a.x - current.x) - Math.abs(b.x - current.x));
  return closest?.topic.id ?? null;
}
