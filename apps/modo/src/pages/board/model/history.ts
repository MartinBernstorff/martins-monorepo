import type { Column, ColumnId, Rank, Task, TaskId } from "@martins-monorepo/modo-model";
import { idBefore, rankAfter } from "@martins-monorepo/modo-model";

type Position = Pick<Task, "columnId" | "rank">;
export type TaskValues = Pick<
  Task,
  "title" | "notes" | "link" | "snoozedUntil" | "tagIds" | "focused"
> & {
  position: Position;
};
export type ColumnValues = Pick<Column, "title" | "rank">;

const TASK_FIELDS = [
  "title",
  "notes",
  "link",
  "snoozedUntil",
  "tagIds",
  "focused",
  "position",
] as const;
const COLUMN_FIELDS = ["title", "rank"] as const;

export type TaskStep = {
  kind: "task";
  id: TaskId;
  before: Partial<TaskValues>;
  after: Partial<TaskValues>;
};
export type ExistenceStep = { kind: "existence"; task: Task; exists: boolean };
export type ColumnStep = {
  kind: "column";
  id: ColumnId;
  before: Partial<ColumnValues>;
  after: Partial<ColumnValues>;
};
export type Step = TaskStep | ExistenceStep | ColumnStep;
export type Change = { label: string; steps: readonly Step[] };

export type BoardState = { tasks: readonly Task[]; columns: readonly Column[] };

const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function pick<Values extends object, Field extends keyof Values>(
  values: Partial<Values>,
  fields: readonly Field[],
): Partial<Values> {
  const picked: Partial<Values> = {};
  for (const field of fields) {
    const value = values[field];
    if (value !== undefined) {
      picked[field] = value;
    }
  }
  return picked;
}

export function taskValues({
  title,
  notes,
  link,
  snoozedUntil,
  tagIds,
  focused,
  columnId,
  rank,
}: Task) {
  return { title, notes, link, snoozedUntil, tagIds, focused, position: { columnId, rank } };
}

export function taskStep(task: Task, edit: Partial<TaskValues>): TaskStep {
  const current: TaskValues = taskValues(task);
  const changed = TASK_FIELDS.filter(
    (field) => edit[field] !== undefined && !isSame(edit[field], current[field]),
  );
  return {
    kind: "task",
    id: task.id,
    before: pick(current, changed),
    after: pick(edit, changed),
  };
}

export function columnStep(column: Column, edit: Partial<ColumnValues>): ColumnStep {
  const changed = COLUMN_FIELDS.filter(
    (field) => edit[field] !== undefined && edit[field] !== column[field],
  );
  return {
    kind: "column",
    id: column.id,
    before: pick<ColumnValues, keyof ColumnValues>(column, changed),
    after: pick(edit, changed),
  };
}

export function changesSomething(step: Step) {
  return step.kind === "existence" || Object.keys(step.after).length > 0;
}

export function cardsIn(tasks: readonly Task[], columnId: ColumnId, movingId: TaskId | null) {
  return tasks.filter((task) => task.columnId === columnId && task.id !== movingId);
}

function returnTo(items: readonly { id: string; rank: Rank }[], rank: Rank) {
  return rankAfter(items, idBefore(items, rank));
}

function revertTask(step: TaskStep, { tasks, columns }: BoardState): TaskStep | null {
  const task = tasks.find(({ id }) => id === step.id);
  if (task === undefined) {
    return null;
  }
  const current: TaskValues = taskValues(task);
  const untouched = TASK_FIELDS.filter(
    (field) => step.after[field] !== undefined && isSame(step.after[field], current[field]),
  );
  const { position, ...values } = pick(step.before, untouched);
  const column = columns.find(({ id }) => id === position?.columnId);
  const rank =
    position === undefined || column === undefined
      ? null
      : returnTo(cardsIn(tasks, column.id, task.id), position.rank);
  return taskStep(task, {
    ...values,
    ...(rank === null || column === undefined ? {} : { position: { columnId: column.id, rank } }),
  });
}

function revertColumn(step: ColumnStep, { columns }: BoardState): ColumnStep | null {
  const column = columns.find(({ id }) => id === step.id);
  if (column === undefined) {
    return null;
  }
  const untouched = COLUMN_FIELDS.filter((field) => step.after[field] === column[field]);
  const { rank, ...values } = pick(step.before, untouched);
  const others = columns.filter(
    ({ id, boardId }) => boardId === column.boardId && id !== column.id,
  );
  const returned = rank === undefined ? null : returnTo(others, rank);
  return columnStep(column, { ...values, ...(returned === null ? {} : { rank: returned }) });
}

function revertExistence(step: ExistenceStep, { tasks }: BoardState): ExistenceStep | null {
  const task = tasks.find(({ id }) => id === step.task.id);
  if ((task !== undefined) !== step.exists) {
    return null;
  }
  return { kind: "existence", task: task ?? step.task, exists: !step.exists };
}

function revertStep(step: Step, state: BoardState): Step | null {
  switch (step.kind) {
    case "task": {
      return revertTask(step, state);
    }
    case "column": {
      return revertColumn(step, state);
    }
    default: {
      return revertExistence(step, state);
    }
  }
}

export function revertChange({ label, steps }: Change, state: BoardState): Change | null {
  const reverted = steps
    .toReversed()
    .map((step) => revertStep(step, state))
    .filter((step) => step !== null)
    .filter((step) => changesSomething(step));
  return reverted.length === 0 ? null : { label, steps: reverted };
}

const idOf = (step: Step) => (step.kind === "existence" ? step.task.id : step.id);

function rankOf(step: Step | undefined, side: "before" | "after") {
  switch (step?.kind) {
    case "task": {
      return step[side].position?.rank;
    }
    case "column": {
      return step[side].rank;
    }
    default: {
      return null;
    }
  }
}

export function replacedRanks(change: Change, reverted: Change) {
  return reverted.steps.flatMap((step) => {
    const id = idOf(step);
    const from = rankOf(
      change.steps.find((other) => idOf(other) === id),
      "before",
    );
    const to = rankOf(step, "after");
    return typeof from !== "string" || typeof to !== "string" ? [] : [{ id, from, to }];
  });
}

function withRank(step: Step, id: string, from: Rank, to: Rank): Step {
  if (step.kind === "existence") {
    return step.task.id === id && step.task.rank === from
      ? { ...step, task: { ...step.task, rank: to } }
      : step;
  }
  if (step.id !== id) {
    return step;
  }
  if (step.kind === "column") {
    const fix = (values: Partial<ColumnValues>) =>
      values.rank === from ? { ...values, rank: to } : values;
    return { ...step, before: fix(step.before), after: fix(step.after) };
  }
  const fix = (values: Partial<TaskValues>) =>
    values.position?.rank === from
      ? { ...values, position: { ...values.position, rank: to } }
      : values;
  return { ...step, before: fix(step.before), after: fix(step.after) };
}

type Entry = { change: Change };

export function createHistory() {
  const stacks: { undo: Entry[]; redo: Entry[] } = { undo: [], redo: [] };

  const put = (stack: "undo" | "redo", change: Change): Entry => {
    const entry = { change };
    stacks[stack].push(entry);
    return entry;
  };

  return {
    record(change: Change) {
      stacks.redo = [];
      return put("undo", change);
    },
    put,
    take: (stack: "undo" | "redo") => stacks[stack].pop()?.change,
    forget(entry: Entry) {
      stacks.undo = stacks.undo.filter((other) => other !== entry);
      stacks.redo = stacks.redo.filter((other) => other !== entry);
    },
    replaceRank(id: TaskId | ColumnId, from: Rank, to: Rank) {
      for (const entry of [...stacks.undo, ...stacks.redo]) {
        const { label, steps } = entry.change;
        entry.change = { label, steps: steps.map((step) => withRank(step, id, from, to)) };
      }
    },
  };
}
