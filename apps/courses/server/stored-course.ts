import {
  ChapterIndexSchema,
  MissionSchema,
  TopicIdSchema,
  TopicSchema,
  wouldCreateCycle,
} from "@martins-monorepo/course-format";
import type {
  Idea,
  LessonSource,
  LessonState,
  Mission,
  Topic,
  TopicChange,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { z } from "zod";

export const CourseContentSchema = z.strictObject({
  title: z.string(),
  mission: MissionSchema.default(MissionSchema.parse("")),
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

export const ProgressSchema = z
  .object({
    mission: MissionSchema.optional(),
    goals: z.array(TopicIdSchema).optional(),
    destination: TopicIdSchema.nullable().optional(),
    setAside: z.array(TopicIdSchema).default([]),
    topics: z.record(z.string(), TopicProgressSchema),
  })
  .transform(({ destination, goals, ...progress }) => ({
    ...progress,
    goals: goals ?? (destination === null || destination === undefined ? [] : [destination]),
  }));
type Progress = z.infer<typeof ProgressSchema>;

export type StoredTopic = CourseContent["topics"][number] &
  TopicProgress &
  Pick<Topic, "goal" | "setAside">;
export type StoredCourse = {
  readonly title: string;
  readonly publicMission: Mission;
  readonly ownMission: Mission | undefined;
  readonly topics: readonly StoredTopic[];
};

export type WrittenLesson = {
  readonly source: LessonSource;
  readonly requires: readonly TopicId[];
  readonly ideas: readonly Idea[];
};

const NOT_STARTED: TopicProgress = { completed: false, chapter: ChapterIndexSchema.parse(0) };
const NEW_TOPIC = { ...NOT_STARTED, goal: false, setAside: false };
export const NO_PROGRESS: Progress = { goals: [], setAside: [], topics: {} };

export const joinCourse = (content: CourseContent, progress: Progress): StoredCourse => {
  const progressByTopic = new Map(Object.entries(progress.topics));
  const goals = new Set(progress.goals);
  const setAside = new Set(progress.setAside);
  return {
    title: content.title,
    publicMission: content.mission,
    ownMission: progress.mission,
    topics: content.topics.map((topic) => {
      const { completed, chapter } = progressByTopic.get(topic.id) ?? NOT_STARTED;
      return {
        ...topic,
        completed,
        chapter,
        goal: goals.has(topic.id),
        setAside: setAside.has(topic.id),
      };
    }),
  };
};

export const missionOf = ({ ownMission, publicMission }: StoredCourse): Mission =>
  ownMission ?? publicMission;

export const contentOf = ({ title, publicMission, topics }: StoredCourse): CourseContent => ({
  title,
  mission: publicMission,
  topics: topics.map(({ id, title: topicTitle, question, requires, own }) => ({
    id,
    title: topicTitle,
    question,
    requires,
    own,
  })),
});

export const progressOf = ({ ownMission, topics }: StoredCourse): Progress => ({
  ...(ownMission === undefined ? {} : { mission: ownMission }),
  goals: topics.filter(({ goal }) => goal).map(({ id }) => id),
  setAside: topics.filter(({ setAside }) => setAside).map(({ id }) => id),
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
  course.topics.map(({ id, title, question, requires, completed, chapter, goal, setAside }) => ({
    id,
    title,
    question,
    requires,
    completed,
    chapter,
    goal,
    setAside,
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
  return replaceTopic(course, {
    ...topic,
    title: change.title ?? topic.title,
    completed,
    chapter: change.chapter ?? topic.chapter,
    goal: !completed && (change.goal ?? topic.goal),
    setAside: change.setAside ?? (topic.setAside && change.goal !== true),
  });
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
  const topic: StoredTopic = { id, title, question: "", requires: [], own: true, ...NEW_TOPIC };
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
        ...NEW_TOPIC,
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
    topics: restarted.topics.filter(({ id }) => !removed.has(id)),
  };
};
