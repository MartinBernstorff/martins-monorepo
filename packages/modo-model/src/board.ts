import { z } from "zod";

import { TaskLinkSchema, UrlPatternSchema } from "./link.ts";
import { RankSchema } from "./rank.ts";
import { SnoozedUntilSchema, TimestampSchema } from "./snooze.ts";
import { TagGroupsSchema, TagIdsSchema } from "./tag.ts";

export const BoardIdSchema = z.uuid().brand<"BoardId">();
export type BoardId = z.infer<typeof BoardIdSchema>;

export const ColumnIdSchema = z.uuid().brand<"ColumnId">();
export type ColumnId = z.infer<typeof ColumnIdSchema>;

export const TaskIdSchema = z.uuid().brand<"TaskId">();
export type TaskId = z.infer<typeof TaskIdSchema>;

export const BoardTitleSchema = z.string().trim().min(1).brand<"BoardTitle">();
export type BoardTitle = z.infer<typeof BoardTitleSchema>;

export const ColumnTitleSchema = z.string().trim().min(1).brand<"ColumnTitle">();
export type ColumnTitle = z.infer<typeof ColumnTitleSchema>;

export const TaskTitleSchema = z.string().trim().min(1).brand<"TaskTitle">();
export type TaskTitle = z.infer<typeof TaskTitleSchema>;

export const TaskNotesSchema = z.string().brand<"TaskNotes">();
export type TaskNotes = z.infer<typeof TaskNotesSchema>;

export const BoardSchema = z.object({
  id: BoardIdSchema,
  title: BoardTitleSchema,
  urlPattern: UrlPatternSchema,
  defaultColumnId: ColumnIdSchema,
  archiveColumnId: ColumnIdSchema,
  tagGroups: TagGroupsSchema,
});
export type Board = z.infer<typeof BoardSchema>;

export const ColumnSchema = z.object({
  id: ColumnIdSchema,
  boardId: BoardIdSchema,
  title: ColumnTitleSchema,
  rank: RankSchema,
  collapsed: z.boolean(),
});
export type Column = z.infer<typeof ColumnSchema>;

export const TaskSchema = z.object({
  id: TaskIdSchema,
  columnId: ColumnIdSchema,
  rank: RankSchema,
  title: TaskTitleSchema,
  notes: TaskNotesSchema,
  link: TaskLinkSchema.nullable(),
  snoozedUntil: SnoozedUntilSchema.nullable(),
  tagIds: TagIdsSchema,
  focused: z.boolean(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Task = z.infer<typeof TaskSchema>;
