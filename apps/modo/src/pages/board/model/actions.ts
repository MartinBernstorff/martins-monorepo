import {
  BoardIdSchema,
  ColumnIdSchema,
  TaskIdSchema,
  byRank,
  idBefore,
  isSnoozed,
  lastId,
  rankAfter,
  toSnoozedUntil,
  toTimestamp,
} from "@martins-monorepo/modo-model";
import type {
  BoardChange,
  BoardId,
  BoardTitle,
  Column,
  ColumnId,
  ColumnTitle,
  NewTask,
  SnoozedUntil,
  Task,
  TaskId,
} from "@martins-monorepo/modo-model";
import { showActionToast } from "@martins-monorepo/ui-lib";
import { createTransaction } from "@tanstack/react-db";

import type { BoardCollections } from "../api/collections.ts";
import {
  cardsIn,
  changesSomething,
  columnStep,
  createHistory,
  replacedRanks,
  revertChange,
  taskStep,
} from "./history.ts";
import type { Change, ColumnStep, ExistenceStep, Step, TaskStep, TaskValues } from "./history.ts";
import { formatSnooze, tomorrowMorning } from "./snooze-time.ts";

const LONGEST_TITLE = 40;
const UNDO_HOTKEY = "Mod+Z";

export type TaskFields = Omit<NewTask, "id">;

function quote(title: string) {
  return title.length > LONGEST_TITLE ? `“${title.slice(0, LONGEST_TITLE)}…”` : `“${title}”`;
}

function reportFailure(what: string, error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  showActionToast({ title: `${what}: ${reason}` });
}

function createQueue() {
  let last: Promise<unknown> = Promise.resolve();
  return async (run: () => Promise<void>) => {
    const previous = last;
    const next = (async () => {
      await previous;
      await run();
    })();
    last = next.catch(() => null);
    await next;
  };
}

export function createBoardActions({ api, boards, columns, tasks, refetch }: BoardCollections) {
  const history = createHistory();
  const inOrder = createQueue();
  const state = () => ({ tasks: tasks.toArray, columns: columns.toArray });

  const columnsOnBoard = (boardId: BoardId) =>
    byRank(columns.toArray.filter((column) => column.boardId === boardId));

  const sendTask = ({ id, after }: TaskStep) => {
    const { position, ...change } = after;
    const place =
      position === undefined
        ? {}
        : {
            place: {
              columnId: position.columnId,
              afterTaskId: idBefore(cardsIn(tasks.toArray, position.columnId, id), position.rank),
            },
          };
    return async () => {
      const saved = await api.changeTask(id, { ...change, ...place });
      if (position !== undefined) {
        history.replaceRank(id, position.rank, saved.rank);
      }
    };
  };

  const sendColumn = ({ id, after }: ColumnStep) => {
    const { rank, ...change } = after;
    const boardId = columns.get(id)?.boardId;
    const others = columns.toArray.filter((other) => other.boardId === boardId && other.id !== id);
    const place = rank === undefined ? {} : { afterColumnId: idBefore(others, rank) };
    return async () => {
      const saved = await api.changeColumn(id, { ...change, ...place });
      if (rank !== undefined) {
        history.replaceRank(id, rank, saved.rank);
      }
    };
  };

  const sendExistence =
    ({ task, exists }: ExistenceStep, isNew: boolean) =>
    async () => {
      if (!exists) {
        await api.deleteTask(task.id);
        return;
      }
      const { id, columnId, title, notes, link, snoozedUntil, tagIds } = task;
      const saved = isNew
        ? await api.addTask({ id, columnId, title, notes, link, snoozedUntil, tagIds })
        : await api.restoreTask(id);
      history.replaceRank(id, task.rank, saved.rank);
    };

  const send = (step: Step, isNew: boolean) => {
    switch (step.kind) {
      case "task": {
        return sendTask(step);
      }
      case "column": {
        return sendColumn(step);
      }
      default: {
        return sendExistence(step, isNew);
      }
    }
  };

  const show = (step: Step) => {
    if (step.kind === "task") {
      const { position, ...values } = step.after;
      tasks.update(step.id, (task) => {
        Object.assign(task, values, position);
      });
    } else if (step.kind === "column") {
      columns.update(step.id, (column) => {
        Object.assign(column, step.after);
      });
    } else if (step.exists) {
      tasks.insert(step.task);
    } else {
      tasks.delete(step.task.id);
    }
  };

  const perform = async (run: () => void, requests: readonly (() => Promise<void>)[]) => {
    const transaction = createTransaction({
      mutationFn: async () => {
        await inOrder(async () => {
          for (const request of requests) {
            // oxlint-disable-next-line no-await-in-loop -- the server must get them in this order
            await request();
          }
        });
        await refetch();
      },
    });
    transaction.mutate(run);
    await transaction.when("settled");
  };

  const execute = async (change: Change, stack: "undo" | "redo" | "new", isNew = false) => {
    const requests = change.steps.map((step) => send(step, isNew));
    const entry = stack === "new" ? history.record(change) : history.put(stack, change);
    try {
      await perform(() => {
        for (const step of change.steps) {
          show(step);
        }
      }, requests);
      return true;
    } catch (error) {
      history.forget(entry);
      reportFailure("Couldn’t save, so the change was reverted", error);
      await refetch();
      return false;
    }
  };

  const revert = (from: "undo" | "redo") => {
    const [done, nothing, to] =
      from === "undo"
        ? (["Undone", "Nothing to undo", "redo"] as const)
        : (["Redone", "Nothing to redo", "undo"] as const);
    const change = history.take(from);
    if (change === undefined) {
      showActionToast({ title: nothing });
      return;
    }
    const reverted = revertChange(change, state());
    if (reverted === null) {
      showActionToast({ title: `${nothing}: it has changed since (${change.label})` });
      return;
    }
    for (const { id, from: old, to: current } of replacedRanks(change, reverted)) {
      history.replaceRank(id, old, current);
    }
    void execute(reverted, to);
    showActionToast({ title: `${done}: ${change.label}` });
  };

  const undo = () => {
    revert("undo");
  };

  const change = (
    label: string,
    steps: readonly Step[],
    { isNew = false, onFailure }: { isNew?: boolean; onFailure?: (() => void) | undefined } = {},
  ) => {
    const effective = steps.filter((step) => changesSomething(step));
    if (effective.length === 0) {
      return;
    }
    void (async () => {
      if (!(await execute({ label, steps: effective }, "new", isNew))) {
        onFailure?.();
      }
    })();
    showActionToast({
      title: label,
      action: { label: "Undo", hotkey: UNDO_HOTKEY, onAction: undo },
    });
  };

  const atBottom = (columnId: ColumnId, movingId: TaskId | null) => {
    const cards = cardsIn(tasks.toArray, columnId, movingId);
    return { columnId, rank: rankAfter(cards, lastId(cards)) };
  };

  const moved = (task: Task, columnId: ColumnId): Partial<TaskValues> => {
    const { rank } = atBottom(columnId, task.id);
    return rank === null || columnId === task.columnId ? {} : { position: { columnId, rank } };
  };

  const direct = async (what: string, request: () => Promise<unknown>) => {
    try {
      await inOrder(async () => {
        await request();
      });
      return true;
    } catch (error) {
      reportFailure(what, error);
      return false;
    } finally {
      await refetch();
    }
  };

  const snooze = (task: Task, until: SnoozedUntil, label: string) => {
    change(label, [taskStep(task, { snoozedUntil: until, focused: false })]);
  };

  return {
    undo,
    redo: () => {
      revert("redo");
    },

    addTask(fields: TaskFields, onFailure?: () => void) {
      const now = toTimestamp(new Date());
      const { columnId, rank } = atBottom(fields.columnId, null);
      if (rank === null) {
        return;
      }
      const id = TaskIdSchema.parse(crypto.randomUUID());
      const task = {
        ...fields,
        id,
        columnId,
        rank,
        focused: false,
        createdAt: now,
        updatedAt: now,
      };
      change(`Created ${quote(task.title)}`, [{ kind: "existence", task, exists: true }], {
        isNew: true,
        onFailure,
      });
    },
    editTask(task: Task, { columnId, ...values }: Partial<TaskFields>) {
      const position = columnId === undefined ? {} : moved(task, columnId);
      change(`Edited ${quote(task.title)}`, [taskStep(task, { ...values, ...position })]);
    },
    moveTask(task: Task, columnId: ColumnId, afterTaskId: TaskId | null) {
      const cards = cardsIn(tasks.toArray, columnId, task.id);
      const isInPlace = task.columnId === columnId && idBefore(cards, task.rank) === afterTaskId;
      const rank = isInPlace ? null : rankAfter(cards, afterTaskId);
      if (rank !== null) {
        const where = task.columnId === columnId ? "" : ` to ${columns.get(columnId)?.title ?? ""}`;
        change(`Moved ${quote(task.title)}${where}`, [
          taskStep(task, { position: { columnId, rank } }),
        ]);
      }
    },
    moveTaskSideways(task: Task, offset: 1 | -1) {
      const boardId = columns.get(task.columnId)?.boardId;
      const siblings = boardId === undefined ? [] : columnsOnBoard(boardId);
      const index = siblings.findIndex(({ id }) => id === task.columnId) + offset;
      const target = siblings[index];
      if (target !== undefined) {
        change(`Moved ${quote(task.title)} to ${target.title}`, [
          taskStep(task, moved(task, target.id)),
        ]);
      }
    },
    archiveTask(task: Task) {
      const boardId = columns.get(task.columnId)?.boardId;
      const board = boardId === undefined ? undefined : boards.get(boardId);
      if (board !== undefined) {
        change(`Archived ${quote(task.title)}`, [
          taskStep(task, { ...moved(task, board.archiveColumnId), focused: false }),
        ]);
      }
    },
    toggleSnooze(task: Task) {
      const now = new Date();
      if (isSnoozed(task, now)) {
        snooze(task, toSnoozedUntil(now), `Unsnoozed ${quote(task.title)}`);
        return;
      }
      const until = tomorrowMorning(now);
      snooze(task, until, `Snoozed ${quote(task.title)} until ${formatSnooze(until, now)}`);
    },
    toggleFocus(task: Task) {
      const others = tasks.toArray.filter((other) => other.focused && other.id !== task.id);
      change(task.focused ? `Left focus on ${quote(task.title)}` : `Focused ${quote(task.title)}`, [
        ...others.map((other) => taskStep(other, { focused: false })),
        taskStep(task, { focused: !task.focused }),
      ]);
    },
    deleteTask(task: Task) {
      change(`Deleted ${quote(task.title)}`, [{ kind: "existence", task, exists: false }]);
    },

    async addColumn(boardId: BoardId, title: ColumnTitle, afterColumnId: ColumnId | null) {
      const id = ColumnIdSchema.parse(crypto.randomUUID());
      await direct(
        "Couldn’t create the column",
        async () => await api.addColumn({ id, boardId, title, afterColumnId }),
      );
    },
    editColumn(column: Column, title: ColumnTitle, afterColumnId: ColumnId | null) {
      const others = columnsOnBoard(column.boardId).filter(({ id }) => id !== column.id);
      const isInPlace = idBefore(others, column.rank) === afterColumnId;
      const rank = isInPlace ? null : rankAfter(others, afterColumnId);
      change(`Edited the column ${quote(column.title)}`, [
        columnStep(column, { title, ...(rank === null ? {} : { rank }) }),
      ]);
    },
    async toggleCollapsed({ id, collapsed }: Column) {
      try {
        await perform(() => {
          columns.update(id, (column) => {
            column.collapsed = !collapsed;
          });
        }, [
          async () => {
            await api.changeColumn(id, { collapsed: !collapsed });
          },
        ]);
      } catch (error) {
        reportFailure("Couldn’t save the column", error);
      }
    },
    async deleteColumn(column: Column, moveTasksTo: ColumnId | null) {
      const isDeleted = await direct("Couldn’t delete the column", async () => {
        await api.deleteColumn(column.id, { moveTasksTo });
      });
      if (isDeleted) {
        showActionToast({ title: `Deleted the column ${quote(column.title)}` });
      }
    },

    async addBoard(title: BoardTitle) {
      const id = BoardIdSchema.parse(crypto.randomUUID());
      const isAdded = await direct(
        "Couldn’t create the board",
        async () => await api.addBoard({ id, title }),
      );
      return isAdded ? id : null;
    },
    async editBoard(id: BoardId, edit: BoardChange) {
      await direct("Couldn’t save the board", async () => await api.changeBoard(id, edit));
    },
    deleteBoard: async (id: BoardId) =>
      await direct("Couldn’t delete the board", async () => {
        await api.deleteBoard(id);
      }),
  };
}

export type BoardActions = ReturnType<typeof createBoardActions>;
