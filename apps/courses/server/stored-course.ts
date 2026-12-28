import {
  ChapterIndexSchema,
  TopicIdSchema,
  TopicSchema,
  wouldCreateCycle,
} from "@martins-monorepo/course-format";
import type {
  Idea,
  LessonSource,
  LessonState,
  Topic,
  TopicChange,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { z } from "zod";

export const CourseContentSchema = z.strictObject({
  title: z.string(),
  topics: z.array(
    z.strictObject({
      ...TopicSchema.pick({ id: true, title: true, question: true, requires: true }).shape,
      own: z.boolean().default(false),
    }),
  ),
});
type CourseContent = z.infer<typeof CourseContentSchema>;

const TopicProgressSchema = TopicSchema.pick({ completed: true, chapter: true });
type TopicProgress = z.infer<typeof TopicProgressSchema>;

export const ProgressSchema = z.object({
  destination: TopicIdSchema.nullable(),
  topics: z.record(z.string(), TopicProgressSchema),
});
type Progress = z.infer<typeof ProgressSchema>;

export type StoredTopic = CourseContent["topics"][number] & TopicProgress;
export type StoredCourse = Pick<CourseContent, "title"> &
  Pick<Progress, "destination"> & { readonly topics: readonly StoredTopic[] };

export type WrittenLesson = {
  readonly source: LessonSource;
  readonly requires: readonly TopicId[];
  readonly ideas: readonly Idea[];
};

const NOT_STARTED: TopicProgress = { completed: false, chapter: ChapterIndexSchema.parse(0) };
export const NO_PROGRESS: Progress = { destination: null, topics: {} };

export const joinCourse = (content: CourseContent, progress: Progress): StoredCourse => {
  const progressByTopic = new Map(Object.entries(progress.topics));
  return {
    title: content.title,
    destination: progress.destination,
    topics: content.topics.map((topic) => {
      const { completed, chapter } = progressByTopic.get(topic.id) ?? NOT_STARTED;
      return { ...topic, completed, chapter };
    }),
  };
};

export const contentOf = ({ title, topics }: StoredCourse): CourseContent => ({
  title,
  topics: topics.map(({ id, title: topicTitle, question, requires, own }) => ({
    id,
    title: topicTitle,
    question,
    requires,
    own,
  })),
});

export const progressOf = ({ destination, topics }: StoredCourse): Progress => ({
  destination,
  topics: Object.fromEntries(
    topics
      .filter(({ completed, chapter }) => completed || chapter > 0)
      .map(({ id, completed, chapter }) => [id, { completed, chapter }]),
  ),
});

export const toTopics = (
  course: StoredCourse,
  lessonState: (topicId: TopicId) => LessonState,
): Topic[] =>
  course.topics.map(({ id, title, question, requires, completed, chapter }) => ({
    id,
    title,
    question,
    requires,
    completed,
    chapter,
    destination: course.destination === id,
    lesson: lessonState(id),
  }));

const replaceTopic = (course: StoredCourse, changed: StoredTopic): StoredCourse => ({
  ...course,
  topics: course.topics.map((topic) => (topic.id === changed.id ? changed : topic)),
});

export const changeTopic = (
  course: StoredCourse,
  topic: StoredTopic,
  change: TopicChange,
): StoredCourse => {
  const completed = change.completed ?? topic.completed;
  const chapter = change.chapter ?? topic.chapter;
  const wanted = change.destination === true ? topic.id : course.destination;
  const reached = completed || change.destination === false;
  return {
    ...replaceTopic(course, { ...topic, completed, chapter }),
    destination: reached && wanted === topic.id ? null : wanted,
  };
};

const slugFor = (title: TopicTitle, taken: ReadonlySet<TopicId>): TopicId => {
  const base =
    title
      .toLowerCase()
      .normalize("NFKD")
      .replaceAll(/[^a-z0-9]+/gu, "-")
      .slice(0, 60)
      .replaceAll(/^-+|-+$/gu, "") || "topic";
  let candidate = TopicIdSchema.parse(base);
  for (let suffix = 2; taken.has(candidate); suffix += 1) {
    candidate = TopicIdSchema.parse(`${base}-${suffix}`);
  }
  return candidate;
};

export const addTopic = (course: StoredCourse, title: TopicTitle) => {
  const id = slugFor(title, new Set(course.topics.map((topic) => topic.id)));
  const topic: StoredTopic = { id, title, question: "", requires: [], own: true, ...NOT_STARTED };
  return { id, course: { ...course, topics: [...course.topics, topic] } };
};

export const addLesson = (
  course: StoredCourse,
  topic: StoredTopic,
  lesson: WrittenLesson,
): StoredCourse => {
  const known = new Set(course.topics.map(({ id }) => id));
  const requires = lesson.requires.filter((id) => known.has(id) && id !== topic.id);
  const placed =
    topic.own && !wouldCreateCycle(topic.id, requires, course.topics)
      ? replaceTopic(course, { ...topic, requires })
      : course;
  const ideas: StoredTopic[] = [];
  for (const { id, title, question, parent } of lesson.ideas) {
    if (!known.has(id)) {
      known.add(id);
      ideas.push({
        id,
        title,
        question,
        requires: [parent ?? topic.id],
        own: false,
        ...NOT_STARTED,
      });
    }
  }
  return { ...placed, topics: [...placed.topics, ...ideas] };
};

const topicsOnlyFrom = (
  course: StoredCourse,
  topic: StoredTopic,
  ideas: readonly Idea[],
  written: ReadonlySet<string>,
) => {
  const isUntouchedIdea = ({ id, title, question, completed, own }: StoredTopic) =>
    !own &&
    !completed &&
    !written.has(id) &&
    ideas.some((idea) => idea.id === id && idea.title === title && idea.question === question);
  const removable = new Set(
    course.topics
      .filter((candidate) => isUntouchedIdea(candidate) || (candidate.id === topic.id && topic.own))
      .map(({ id }) => id),
  );
  let needed: StoredTopic[] = [];
  do {
    needed = course.topics.filter(
      ({ id }) =>
        removable.has(id) &&
        course.topics.some((other) => !removable.has(other.id) && other.requires.includes(id)),
    );
    for (const { id } of needed) {
      removable.delete(id);
    }
  } while (needed.length > 0);
  return removable;
};

export const removeLesson = (
  course: StoredCourse,
  topic: StoredTopic,
  ideas: readonly Idea[],
  written: ReadonlySet<string>,
): StoredCourse => {
  const removed = topicsOnlyFrom(course, topic, ideas, written);
  const restarted = replaceTopic(course, { ...topic, chapter: NOT_STARTED.chapter });
  return {
    ...restarted,
    destination:
      course.destination !== null && removed.has(course.destination) ? null : course.destination,
    topics: restarted.topics.filter(({ id }) => !removed.has(id)),
  };
};
