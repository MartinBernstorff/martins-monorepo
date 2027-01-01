import type { DatabaseSync } from "node:sqlite";

import {
  BoardTitleSchema,
  ColumnIdSchema,
  ColumnTitleSchema,
  UrlPatternSchema,
  groupWithSeveral,
  lastId,
  rankAfter,
  ranksAtEnd,
} from "@martins-monorepo/modo-model";
import type {
  Board,
  BoardChange,
  BoardId,
  Column,
  ColumnChange,
  ColumnDeletion,
  ColumnId,
  NewBoard,
  NewColumn,
  NewTask,
  Place,
  Task,
  TaskChange,
  TaskId,
} from "@martins-monorepo/modo-model";
import { BoardIdSchema } from "@martins-monorepo/modo-model";
import { Context, Effect, Layer } from "effect";

import { Database } from "./database.ts";
import { ConflictError, NotFoundError } from "./errors.ts";
import {
  allBoards,
  allColumns,
  allTasks,
  boardById,
  columnById,
  columnsOf,
  insertBoard,
  insertColumn,
  insertTask,
  ranksIn,
  relocateTask,
  taskById,
  updateBoard,
  updateColumn,
  updateTask,
} from "./rows.ts";

const FIRST_BOARD = BoardTitleSchema.parse("Modo");
const STARTING_COLUMNS = ["To do", "Doing", "Archive"] as const;

const newColumnId = () => ColumnIdSchema.parse(crypto.randomUUID());

function refuseDuplicate(sql: DatabaseSync, table: "board" | '"column"' | "task", id: string) {
  if (sql.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) !== undefined) {
    throw new ConflictError({ message: "This was already created" });
  }
}

function rankAt(sql: DatabaseSync, { columnId, afterTaskId }: Place, movingId: TaskId | null) {
  const others = ranksIn(sql, columnId).filter(({ id }) => id !== movingId);
  const rank = rankAfter(others, afterTaskId);
  if (rank === null) {
    throw new ConflictError({ message: "The card above has moved. Try again" });
  }
  return rank;
}

function columnRankAfter(columns: readonly Column[], afterId: ColumnId | null) {
  const rank = rankAfter(columns, afterId);
  if (rank === null) {
    throw new ConflictError({ message: "The column before it is gone. Try again" });
  }
  return rank;
}

function refuseExclusiveTags(
  sql: DatabaseSync,
  { columnId, tagIds }: Pick<Task, "columnId" | "tagIds">,
) {
  const { tagGroups } = boardById(sql, columnById(sql, columnId).boardId);
  const group = groupWithSeveral(tagGroups, tagIds);
  if (group !== undefined) {
    throw new ConflictError({ message: `A task can have only one tag from ${group.title}` });
  }
}

function createBoard(sql: DatabaseSync, { id, title }: NewBoard): Board {
  refuseDuplicate(sql, "board", id);
  const ranks = ranksAtEnd([], STARTING_COLUMNS.length);
  const columns = ranks.map((rank, index) => ({
    id: newColumnId(),
    boardId: id,
    title: ColumnTitleSchema.parse(STARTING_COLUMNS[index]),
    rank,
    collapsed: index === STARTING_COLUMNS.length - 1,
  }));
  const defaultColumnId = columns.at(0)?.id ?? newColumnId();
  const archiveColumnId = columns.at(-1)?.id ?? newColumnId();
  const board = {
    id,
    title,
    urlPattern: UrlPatternSchema.parse(""),
    defaultColumnId,
    archiveColumnId,
    tagGroups: [],
  };
  insertBoard(sql, board);
  for (const column of columns) {
    insertColumn(sql, column);
  }
  return board;
}

function emptyColumn(sql: DatabaseSync, column: Column, board: Board, target: ColumnId | null) {
  const tasks = ranksIn(sql, column.id);
  if (target === null && tasks.some(({ isDeleted }) => !isDeleted)) {
    throw new ConflictError({ message: "Choose where to move the tasks in this column" });
  }
  const columnId = target ?? board.defaultColumnId;
  const isOnBoard = columnsOf(sql, board.id).some(({ id }) => id === columnId);
  if (columnId === column.id || !isOnBoard) {
    throw new ConflictError({ message: "Move the tasks to another column of this board" });
  }
  const ranks = ranksAtEnd(ranksIn(sql, columnId), tasks.length);
  return tasks.flatMap(({ id }, index) => {
    const rank = ranks[index];
    return rank === undefined ? [] : [{ id, columnId, rank }];
  });
}

const make = Effect.gen(function* () {
  const database = yield* Database;

  yield* database.write((sql) => {
    if (allBoards(sql).length === 0) {
      createBoard(sql, { id: BoardIdSchema.parse(crypto.randomUUID()), title: FIRST_BOARD });
    }
  });

  return {
    boards: database.read(allBoards),
    columns: database.read(allColumns),
    tasks: database.read(allTasks),

    addBoard: (board: NewBoard) => database.write((sql) => createBoard(sql, board)),

    changeBoard: (id: BoardId, change: BoardChange) =>
      database.write((sql) => {
        const board = { ...boardById(sql, id), ...change };
        const columns = new Set(columnsOf(sql, id).map((column) => column.id));
        if (!columns.has(board.defaultColumnId) || !columns.has(board.archiveColumnId)) {
          throw new NotFoundError({ message: "This column no longer exists" });
        }
        if (board.defaultColumnId === board.archiveColumnId) {
          throw new ConflictError({ message: "New tasks can't start in the archive" });
        }
        updateBoard(sql, board);
        return board;
      }),

    deleteBoard: (id: BoardId) =>
      database.write((sql, now) => {
        boardById(sql, id);
        if (allBoards(sql).length === 1) {
          throw new ConflictError({ message: "The last board can't be deleted" });
        }
        sql
          .prepare(
            `UPDATE task SET focused = 0 WHERE focused = 1
             AND column_id IN (SELECT id FROM "column" WHERE board_id = ?)`,
          )
          .run(id);
        sql.prepare("UPDATE board SET deleted_at = ? WHERE id = ?").run(now, id);
      }),

    addColumn: ({ id, boardId, title, afterColumnId }: NewColumn) =>
      database.write((sql) => {
        boardById(sql, boardId);
        refuseDuplicate(sql, '"column"', id);
        const rank = columnRankAfter(columnsOf(sql, boardId), afterColumnId);
        const column = { id, boardId, title, rank, collapsed: false };
        insertColumn(sql, column);
        return column;
      }),

    changeColumn: (id: ColumnId, { afterColumnId, ...change }: ColumnChange) =>
      database.write((sql) => {
        const column = { ...columnById(sql, id), ...change };
        if (afterColumnId !== undefined) {
          const others = columnsOf(sql, column.boardId).filter((other) => other.id !== id);
          column.rank = columnRankAfter(others, afterColumnId);
        }
        updateColumn(sql, column);
        return column;
      }),

    deleteColumn: (id: ColumnId, { moveTasksTo }: ColumnDeletion) =>
      database.write((sql, now) => {
        const column = columnById(sql, id);
        const board = boardById(sql, column.boardId);
        if (id === board.defaultColumnId || id === board.archiveColumnId) {
          throw new ConflictError({
            message: "New tasks or archived tasks go here. Choose another column for them first",
          });
        }
        for (const task of emptyColumn(sql, column, board, moveTasksTo)) {
          relocateTask(sql, task, now);
        }
        sql.prepare(`DELETE FROM "column" WHERE id = ?`).run(id);
      }),

    addTask: (fields: NewTask) =>
      database.write((sql, now): Task => {
        refuseExclusiveTags(sql, fields);
        refuseDuplicate(sql, "task", fields.id);
        const afterTaskId = lastId(ranksIn(sql, fields.columnId));
        const rank = rankAt(sql, { columnId: fields.columnId, afterTaskId }, null);
        const task = { ...fields, rank, focused: false, createdAt: now, updatedAt: now };
        insertTask(sql, task);
        return task;
      }),

    changeTask: (id: TaskId, { place, ...change }: TaskChange) =>
      database.write((sql, now): Task => {
        const task = { ...taskById(sql, id), ...change, updatedAt: now };
        if (place !== undefined) {
          task.columnId = columnById(sql, place.columnId).id;
          task.rank = rankAt(sql, place, id);
        }
        if (change.tagIds !== undefined) {
          refuseExclusiveTags(sql, task);
        }
        if (change.focused === true) {
          sql
            .prepare("UPDATE task SET focused = 0, updated_at = ? WHERE focused = 1 AND id <> ?")
            .run(now, id);
        }
        updateTask(sql, task);
        return task;
      }),

    deleteTask: (id: TaskId) =>
      database.write((sql, now) => {
        taskById(sql, id);
        sql
          .prepare("UPDATE task SET focused = 0, updated_at = ?, deleted_at = ? WHERE id = ?")
          .run(now, now, id);
      }),

    restoreTask: (id: TaskId) =>
      database.write((sql, now): Task => {
        sql.prepare("UPDATE task SET deleted_at = NULL, updated_at = ? WHERE id = ?").run(now, id);
        return taskById(sql, id);
      }),
  };
});

export class BoardStore extends Context.Service<BoardStore, Effect.Success<typeof make>>()(
  "modo/BoardStore",
) {
  static readonly layer = Layer.effect(BoardStore, make);
}
