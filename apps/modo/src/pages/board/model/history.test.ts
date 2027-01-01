import {
  BoardIdSchema,
  ColumnSchema,
  TaskSchema,
  byRank,
  rankAfter,
} from "@martins-monorepo/modo-model";
import type { Column, Rank, Task, TaskId } from "@martins-monorepo/modo-model";
import { expect, test } from "vitest";

import { cardsIn, createHistory, replacedRanks, revertChange, taskStep } from "./history.ts";
import type { Change, Step, TaskValues } from "./history.ts";

const BOARD = BoardIdSchema.parse("00000000-0000-4000-8000-000000000000");

const column = (number: number): Column =>
  ColumnSchema.parse({
    id: `00000000-0000-4000-8000-00000000001${number}`,
    boardId: BOARD,
    title: `Column ${number}`,
    rank: `a${number}`,
    collapsed: false,
  });
const FIRST = column(1);
const SECOND = column(2);

const task = (number: number, fields = {}): Task =>
  TaskSchema.parse({
    id: `00000000-0000-4000-8000-00000000002${number}`,
    columnId: FIRST.id,
    rank: `a${number}`,
    title: `Task ${number}`,
    notes: "",
    link: null,
    snoozedUntil: null,
    tagIds: [],
    focused: false,
    createdAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    ...fields,
  });

const applyStep = (tasks: readonly Task[], step: Step): readonly Task[] => {
  if (step.kind === "existence") {
    const others = tasks.filter(({ id }) => id !== step.task.id);
    return step.exists ? [...others, step.task] : others;
  }
  return tasks.map((current) => {
    if (step.kind !== "task" || step.id !== current.id) {
      return current;
    }
    const { position, ...values } = step.after;
    return Object.assign({}, current, values, position);
  });
};
const apply = (tasks: readonly Task[], { steps }: Change) =>
  steps.reduce((current, step) => applyStep(current, step), tasks);
const titles = (tasks: readonly Task[]) => byRank(tasks).map(({ title }) => title);

const edit = (current: Task, values: Partial<TaskValues>): Change => ({
  label: "Edited",
  steps: [taskStep(current, values)],
});
function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) {
    throw new Error("Expected a value");
  }
  return value;
}

function createBoard() {
  const history = createHistory();
  let tasks: readonly Task[] = [task(1), task(2), task(3)];

  const order = () => titles(tasks).join(", ");
  const settle = (id: TaskId, rank: Rank) => {
    const saved = TaskSchema.shape.rank.parse(`${rank}V`);
    tasks = tasks.map((current) => (current.id === id ? { ...current, rank: saved } : current));
    history.replaceRank(id, rank, saved);
  };
  return {
    order,
    move(number: number, after: number | null) {
      const moving = present(tasks.find(({ id }) => id === task(number).id));
      const others = cardsIn(tasks, FIRST.id, moving.id);
      const rank = present(rankAfter(others, after === null ? null : task(after).id));
      const change = edit(moving, { position: { columnId: FIRST.id, rank } });
      tasks = apply(tasks, change);
      history.record(change);
      settle(moving.id, rank);
      return order();
    },
    revert(from: "undo" | "redo") {
      const change = history.take(from);
      if (change === undefined) {
        return "nothing";
      }
      const reverted = present(revertChange(change, { tasks, columns: [FIRST] }));
      const replaced = replacedRanks(change, reverted);
      for (const { id, from: old, to } of replaced) {
        history.replaceRank(id, old, to);
      }
      tasks = apply(tasks, reverted);
      history.put(from === "undo" ? "redo" : "undo", reverted);
      for (const { to } of replaced) {
        settle(task(1).id, to);
      }
      return order();
    },
  };
}

const renamed = (title: string) => TaskSchema.shape.title.parse(title);

test("reverts only the fields the change set, and keeps what changed elsewhere", () => {
  const before = task(1);
  const change = edit(before, { title: renamed("Mine"), focused: true });
  const mine = present(apply([before], change)[0]);
  const now = { ...mine, title: renamed("Theirs"), notes: task(1, { notes: "New" }).notes };

  const undo = present(revertChange(change, { tasks: [now], columns: [FIRST] }));
  expect(undo.steps).toStrictEqual([
    { kind: "task", id: before.id, before: { focused: true }, after: { focused: false } },
  ]);
});

test("has nothing to revert once every value has changed", () => {
  const before = task(1);
  const change = edit(before, { title: renamed("Mine") });
  const now = { ...before, title: renamed("Theirs") };
  expect(revertChange(change, { tasks: [now], columns: [FIRST] })).toBeNull();
  expect(revertChange(change, { tasks: [], columns: [FIRST] })).toBeNull();
});

test("returns a card to its old place, even if the card above it has left", () => {
  const all = [task(1), task(2), task(3), task(4)];
  const rank = present(rankAfter([], null));
  const change = edit(task(3), { position: { columnId: SECOND.id, rank } });
  const after = apply(all, change).filter(({ id }) => id !== task(2).id);
  const undo = present(revertChange(change, { tasks: after, columns: [FIRST, SECOND] }));
  const restored = cardsIn(apply(after, undo), FIRST.id, null);
  expect(titles(restored)).toStrictEqual(["Task 1", "Task 3", "Task 4"]);
  expect(revertChange(change, { tasks: after, columns: [SECOND] })).toBeNull();
});

test("a created task is removed, and comes back with redo", () => {
  const created: Change = {
    label: "Created",
    steps: [{ kind: "existence", task: task(1), exists: true }],
  };
  const undo = present(revertChange(created, { tasks: [task(1)], columns: [FIRST] }));
  expect(apply([task(1)], undo)).toStrictEqual([]);
  const redo = present(revertChange(undo, { tasks: [], columns: [FIRST] }));
  expect(apply([], redo)).toStrictEqual([task(1)]);
  expect(revertChange(created, { tasks: [], columns: [FIRST] })).toBeNull();
});

test("moves can be undone and redone all the way, whatever ranks the server picks", () => {
  const { order, move, revert } = createBoard();
  const start = order();
  const orders = [start, move(1, 2), move(1, 3), move(1, null), move(1, 2)];
  expect(new Set(orders).size).toBe(3);
  const undone = [revert("undo"), revert("undo"), revert("undo"), revert("undo")];
  expect(undone).toStrictEqual(orders.toReversed().slice(1));
  const redone = [revert("redo"), revert("redo"), revert("redo"), revert("redo")];
  expect(redone).toStrictEqual(orders.slice(1));
  expect(revert("redo")).toBe("nothing");
});
