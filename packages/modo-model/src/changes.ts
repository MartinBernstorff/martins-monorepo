import { z } from "zod";

import {
  BoardIdSchema,
  BoardSchema,
  ColumnIdSchema,
  ColumnSchema,
  TaskIdSchema,
  TaskSchema,
} from "./board.ts";

export const PlaceSchema = z.strictObject({
  columnId: ColumnIdSchema,
  afterTaskId: TaskIdSchema.nullable(),
});
export type Place = z.infer<typeof PlaceSchema>;

export const NewTaskSchema = z.strictObject({
  ...TaskSchema.pick({
    id: true,
    columnId: true,
    title: true,
    notes: true,
    link: true,
    snoozedUntil: true,
  }).shape,
  tagIds: TaskSchema.shape.tagIds.default([]),
});
export type NewTask = z.infer<typeof NewTaskSchema>;

export const TaskChangeSchema = z
  .strictObject({
    ...TaskSchema.pick({
      title: true,
      notes: true,
      link: true,
      snoozedUntil: true,
      tagIds: true,
      focused: true,
    }).shape,
    place: PlaceSchema,
  })
  .exactPartial();
export type TaskChange = z.infer<typeof TaskChangeSchema>;

export const NewColumnSchema = z.strictObject({
  ...ColumnSchema.pick({ id: true, boardId: true, title: true }).shape,
  afterColumnId: ColumnIdSchema.nullable(),
});
export type NewColumn = z.infer<typeof NewColumnSchema>;

export const ColumnChangeSchema = z
  .strictObject({
    ...ColumnSchema.pick({ title: true, collapsed: true }).shape,
    afterColumnId: ColumnIdSchema.nullable(),
  })
  .exactPartial();
export type ColumnChange = z.infer<typeof ColumnChangeSchema>;

export const ColumnDeletionSchema = z.strictObject({ moveTasksTo: ColumnIdSchema.nullable() });
export type ColumnDeletion = z.infer<typeof ColumnDeletionSchema>;

export const NewBoardSchema = z.strictObject({
  id: BoardIdSchema,
  title: BoardSchema.shape.title,
});
export type NewBoard = z.infer<typeof NewBoardSchema>;

export const BoardChangeSchema = z
  .strictObject(
    BoardSchema.pick({
      title: true,
      urlPattern: true,
      defaultColumnId: true,
      archiveColumnId: true,
      tagGroups: true,
    }).shape,
  )
  .exactPartial();
export type BoardChange = z.infer<typeof BoardChangeSchema>;
