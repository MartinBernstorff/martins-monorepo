import type { DatabaseSync, SQLInputValue } from "node:sqlite";

import { BoardSchema, ColumnSchema, TaskSchema } from "@martins-monorepo/modo-model";
import type {
  Board,
  BoardId,
  Column,
  ColumnId,
  Rank,
  Task,
  TaskId,
  Timestamp,
} from "@martins-monorepo/modo-model";
import { z } from "zod";

import { NotFoundError } from "./errors.ts";

const StoredFlagSchema = z.literal([0, 1]).transform((flag) => flag === 1);
const StoredJsonSchema = z.string().transform((text): unknown => JSON.parse(text));
const StoredBoardSchema = BoardSchema.extend({
  tagGroups: StoredJsonSchema.pipe(BoardSchema.shape.tagGroups),
});
const StoredColumnSchema = ColumnSchema.extend({ collapsed: StoredFlagSchema });
const StoredTaskSchema = TaskSchema.extend({
  focused: StoredFlagSchema,
  tagIds: StoredJsonSchema.pipe(TaskSchema.shape.tagIds),
});
const RankedTaskSchema = TaskSchema.pick({ id: true, rank: true }).extend({
  isDeleted: StoredFlagSchema,
});

const BOARD = `SELECT id, title, url_pattern AS urlPattern, default_column_id AS defaultColumnId,
  archive_column_id AS archiveColumnId, tag_groups AS tagGroups FROM board WHERE deleted_at IS NULL`;
const COLUMN = `SELECT "column".id, board_id AS boardId, "column".title, rank, collapsed
  FROM "column" JOIN board ON board.id = board_id AND board.deleted_at IS NULL`;
const TASK = `SELECT task.id, column_id AS columnId, task.rank, task.title, notes, link,
  snoozed_until AS snoozedUntil, tag_ids AS tagIds, focused, created_at AS createdAt, updated_at AS updatedAt
  FROM task JOIN "column" ON "column".id = column_id
  JOIN board ON board.id = board_id AND board.deleted_at IS NULL`;

function select<S extends z.ZodType>(
  sql: DatabaseSync,
  schema: S,
  query: string,
  ...values: readonly SQLInputValue[]
): z.output<S>[] {
  return z.array(schema).parse(sql.prepare(query).all(...values));
}

function found<T>(rows: readonly T[], what: string): T {
  const [row] = rows;
  if (row === undefined) {
    throw new NotFoundError({ message: `This ${what} no longer exists` });
  }
  return row;
}

export const allBoards = (sql: DatabaseSync): Board[] =>
  select(sql, StoredBoardSchema, `${BOARD} ORDER BY title, id`);

export const allColumns = (sql: DatabaseSync): Column[] =>
  select(sql, StoredColumnSchema, `${COLUMN} ORDER BY board_id, rank`);

export const allTasks = (sql: DatabaseSync): Task[] =>
  select(
    sql,
    StoredTaskSchema,
    `${TASK} WHERE task.deleted_at IS NULL ORDER BY column_id, task.rank`,
  );

export const boardById = (sql: DatabaseSync, id: BoardId): Board =>
  found(select(sql, StoredBoardSchema, `${BOARD} AND id = ?`, id), "board");

export const columnById = (sql: DatabaseSync, id: ColumnId): Column =>
  found(select(sql, StoredColumnSchema, `${COLUMN} WHERE "column".id = ?`, id), "column");

export const taskById = (sql: DatabaseSync, id: TaskId): Task =>
  found(
    select(sql, StoredTaskSchema, `${TASK} WHERE task.id = ? AND task.deleted_at IS NULL`, id),
    "task",
  );

export const columnsOf = (sql: DatabaseSync, boardId: BoardId): Column[] =>
  select(sql, StoredColumnSchema, `${COLUMN} WHERE board_id = ? ORDER BY rank`, boardId);

export const ranksIn = (sql: DatabaseSync, columnId: ColumnId) =>
  select(
    sql,
    RankedTaskSchema,
    `SELECT id, rank, deleted_at IS NOT NULL AS isDeleted FROM task WHERE column_id = ? ORDER BY rank`,
    columnId,
  );

export function insertBoard(sql: DatabaseSync, board: Board) {
  sql
    .prepare(
      `INSERT INTO board (id, title, url_pattern, default_column_id, archive_column_id, tag_groups)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      board.id,
      board.title,
      board.urlPattern,
      board.defaultColumnId,
      board.archiveColumnId,
      JSON.stringify(board.tagGroups),
    );
}

export function updateBoard(sql: DatabaseSync, board: Board) {
  sql
    .prepare(
      `UPDATE board SET title = ?, url_pattern = ?, default_column_id = ?, archive_column_id = ?,
         tag_groups = ?
       WHERE id = ?`,
    )
    .run(
      board.title,
      board.urlPattern,
      board.defaultColumnId,
      board.archiveColumnId,
      JSON.stringify(board.tagGroups),
      board.id,
    );
}

export function insertColumn(sql: DatabaseSync, column: Column) {
  sql
    .prepare(`INSERT INTO "column" (id, board_id, title, rank, collapsed) VALUES (?, ?, ?, ?, ?)`)
    .run(column.id, column.boardId, column.title, column.rank, Number(column.collapsed));
}

export function updateColumn(sql: DatabaseSync, column: Column) {
  sql
    .prepare(`UPDATE "column" SET title = ?, rank = ?, collapsed = ? WHERE id = ?`)
    .run(column.title, column.rank, Number(column.collapsed), column.id);
}

export function insertTask(sql: DatabaseSync, task: Task) {
  sql
    .prepare(
      `INSERT INTO task (id, column_id, rank, title, notes, link, snoozed_until, tag_ids, focused,
         created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      task.id,
      task.columnId,
      task.rank,
      task.title,
      task.notes,
      task.link,
      task.snoozedUntil,
      JSON.stringify(task.tagIds),
      Number(task.focused),
      task.createdAt,
      task.updatedAt,
    );
}

export function updateTask(sql: DatabaseSync, task: Task) {
  sql
    .prepare(
      `UPDATE task SET column_id = ?, rank = ?, title = ?, notes = ?, link = ?, snoozed_until = ?,
         tag_ids = ?, focused = ?, updated_at = ? WHERE id = ?`,
    )
    .run(
      task.columnId,
      task.rank,
      task.title,
      task.notes,
      task.link,
      task.snoozedUntil,
      JSON.stringify(task.tagIds),
      Number(task.focused),
      task.updatedAt,
      task.id,
    );
}

export function relocateTask(
  sql: DatabaseSync,
  task: { readonly id: TaskId; readonly columnId: ColumnId; readonly rank: Rank },
  now: Timestamp,
) {
  sql
    .prepare("UPDATE task SET column_id = ?, rank = ?, updated_at = ? WHERE id = ?")
    .run(task.columnId, task.rank, now, task.id);
}
