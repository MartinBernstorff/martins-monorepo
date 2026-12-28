import { z } from "zod";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

export const CourseIdSchema = z.string().max(80).regex(SLUG).brand<"CourseId">();
export type CourseId = z.infer<typeof CourseIdSchema>;

export const TopicIdSchema = z.string().max(80).regex(SLUG).brand<"TopicId">();
export type TopicId = z.infer<typeof TopicIdSchema>;

export const TopicTitleSchema = z.string().trim().min(1).max(120).brand<"TopicTitle">();
export type TopicTitle = z.infer<typeof TopicTitleSchema>;

export const LessonSourceSchema = z.string().min(1).brand<"LessonSource">();
export type LessonSource = z.infer<typeof LessonSourceSchema>;

export const ChapterIndexSchema = z.int().nonnegative().brand<"ChapterIndex">();
export type ChapterIndex = z.infer<typeof ChapterIndexSchema>;

export const LessonStateSchema = z.enum(["unwritten", "writing", "failed", "written"]);
export type LessonState = z.infer<typeof LessonStateSchema>;

export const TopicSchema = z.object({
  id: TopicIdSchema,
  title: TopicTitleSchema,
  question: z.string(),
  requires: z.array(TopicIdSchema),
  completed: z.boolean(),
  chapter: ChapterIndexSchema,
  lesson: LessonStateSchema,
  destination: z.boolean(),
});
export type Topic = z.infer<typeof TopicSchema>;

export const CourseSummarySchema = z.object({ id: CourseIdSchema, title: z.string() });
export type CourseSummary = z.infer<typeof CourseSummarySchema>;

export const TopicChangeSchema = z.object({
  completed: z.boolean().optional(),
  chapter: ChapterIndexSchema.optional(),
  destination: z.boolean().optional(),
});
export type TopicChange = z.infer<typeof TopicChangeSchema>;

export const NewTopicSchema = z.object({ title: TopicTitleSchema });
