import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  ChapterIndexSchema,
  CourseIdSchema,
  LessonSourceSchema,
  TopicIdSchema,
  TopicSchema,
  parseLesson,
  wouldCreateCycle,
} from "@web-monorepo/course-format";
import type {
  CourseId,
  CourseSummary,
  Idea,
  LessonSource,
  LessonState,
  Topic,
  TopicChange,
  TopicId,
  TopicTitle,
} from "@web-monorepo/course-format";
import { z } from "zod";

const StoredTopicSchema = TopicSchema.pick({
  id: true,
  title: true,
  question: true,
  requires: true,
}).extend({
  completed: z.boolean().default(false),
  chapter: ChapterIndexSchema.default(ChapterIndexSchema.parse(0)),
  own: z.boolean().default(false),
});

const StoredCourseSchema = z.object({
  title: z.string(),
  destination: TopicIdSchema.nullable().default(null),
  topics: z.array(StoredTopicSchema),
});
type StoredCourse = z.infer<typeof StoredCourseSchema>;
export type StoredTopic = z.infer<typeof StoredTopicSchema>;

export class NotFoundError extends Error {}

function isMissingFile(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

async function readIfPresent(file: string): Promise<string | null> {
  try {
    return await readFile(file, "utf8");
  } catch (error) {
    if (isMissingFile(error)) {
      return null;
    }
    throw error;
  }
}

async function filesIn(directory: string): Promise<string[]> {
  try {
    const names = await readdir(directory);
    return names.filter((name) => name.endsWith(".md")).toSorted();
  } catch (error) {
    if (isMissingFile(error)) {
      return [];
    }
    throw error;
  }
}

async function writeAtomically(file: string, content: string) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  await writeFile(temporary, content);
  await rename(temporary, file);
}

function slugFor(title: TopicTitle, taken: ReadonlySet<TopicId>): TopicId {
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
}

function findTopic(course: StoredCourse, topicId: TopicId): StoredTopic {
  const topic = course.topics.find(({ id }) => id === topicId);
  if (topic === undefined) {
    throw new NotFoundError(`There is no topic ${topicId}`);
  }
  return topic;
}

function topicsOnlyFrom(
  course: StoredCourse,
  topic: StoredTopic,
  ideas: readonly Idea[],
  written: ReadonlySet<string>,
) {
  const isUntouchedIdea = ({ id, title, question, completed, own }: StoredTopic) =>
    !own &&
    !completed &&
    !written.has(id) &&
    ideas.some((idea) => idea.id === id && idea.title === title && idea.question === question);
  const removable = new Set(
    course.topics
      .filter((candidate) => isUntouchedIdea(candidate) || (candidate === topic && topic.own))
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
}

export function createCourseStore(root: string) {
  const pending = new Map<CourseId, Promise<unknown>>();

  const courseFile = (courseId: CourseId) => path.join(root, courseId, "course.json");
  const lessonFile = (courseId: CourseId, topicId: TopicId) =>
    path.join(root, courseId, "lessons", `${topicId}.md`);

  const read = async (courseId: CourseId): Promise<StoredCourse> => {
    const content = await readIfPresent(courseFile(courseId));
    if (content === null) {
      throw new NotFoundError(`There is no course ${courseId}`);
    }
    return StoredCourseSchema.parse(JSON.parse(content));
  };

  const update = async <T>(
    courseId: CourseId,
    change: (course: StoredCourse) => T | Promise<T>,
  ): Promise<T> => {
    const previous = pending.get(courseId) ?? Promise.resolve();
    const run = async () => {
      try {
        await previous;
      } catch {
        pending.delete(courseId);
      }
      const course = await read(courseId);
      const result = await change(course);
      await writeAtomically(courseFile(courseId), `${JSON.stringify(course, null, 2)}\n`);
      return result;
    };
    const current = run();
    pending.set(courseId, current);
    return await current;
  };

  const writtenLessons = async (courseId: CourseId) => {
    const names = await filesIn(path.join(root, courseId, "lessons"));
    return new Set(names.map((name) => name.slice(0, -".md".length)));
  };

  const readLesson = async (courseId: CourseId, topicId: TopicId): Promise<LessonSource> => {
    const source = await readIfPresent(lessonFile(courseId, topicId));
    if (source === null) {
      throw new NotFoundError(`There is no lesson for ${topicId}`);
    }
    return LessonSourceSchema.parse(source);
  };

  return {
    async courses(): Promise<CourseSummary[]> {
      const entries = await readdir(root, { withFileTypes: true });
      const ids = entries
        .filter((entry) => entry.isDirectory())
        .flatMap((entry) => {
          const id = CourseIdSchema.safeParse(entry.name);
          return id.success ? [id.data] : [];
        });
      const summaries = await Promise.all(
        ids.map(async (id) => {
          const content = await readIfPresent(courseFile(id));
          return content === null
            ? []
            : [{ id, title: StoredCourseSchema.parse(JSON.parse(content)).title }];
        }),
      );
      return summaries.flat();
    },

    async topics(
      courseId: CourseId,
      activity: (topicId: TopicId) => LessonState | null,
    ): Promise<Topic[]> {
      const [course, written] = await Promise.all([read(courseId), writtenLessons(courseId)]);
      return course.topics.map(({ id, title, question, requires, completed, chapter }) => ({
        id,
        title,
        question,
        requires,
        completed,
        chapter,
        destination: course.destination === id,
        lesson: activity(id) ?? (written.has(id) ? "written" : "unwritten"),
      }));
    },

    async storedTopics(courseId: CourseId): Promise<readonly StoredTopic[]> {
      const course = await read(courseId);
      return course.topics;
    },

    async topic(courseId: CourseId, topicId: TopicId): Promise<StoredTopic> {
      return findTopic(await read(courseId), topicId);
    },

    async sources(courseId: CourseId): Promise<{ name: string; content: string }[]> {
      const directory = path.join(root, courseId, "sources");
      const names = await filesIn(directory);
      return await Promise.all(
        names.map(async (name) => ({
          name,
          content: await readFile(path.join(directory, name), "utf8"),
        })),
      );
    },

    lesson: readLesson,

    async deleteLesson(courseId: CourseId, topicId: TopicId) {
      const { ideas } = parseLesson(await readLesson(courseId, topicId));
      await update(courseId, async (course) => {
        const topic = findTopic(course, topicId);
        const written = await writtenLessons(courseId);
        const removed = topicsOnlyFrom(course, topic, ideas, written);
        course.topics = course.topics.filter(({ id }) => !removed.has(id));
        if (course.destination !== null && removed.has(course.destination)) {
          course.destination = null;
        }
        const kept = course.topics.find(({ id }) => id === topicId);
        if (kept !== undefined) {
          kept.chapter = ChapterIndexSchema.parse(0);
        }
        await rm(lessonFile(courseId, topicId));
      });
    },

    async changeTopic(courseId: CourseId, topicId: TopicId, change: TopicChange) {
      await update(courseId, (course) => {
        const topic = findTopic(course, topicId);
        topic.completed = change.completed ?? topic.completed;
        topic.chapter = change.chapter ?? topic.chapter;
        if (change.destination === true) {
          course.destination = topicId;
        }
        const reached = topic.completed || change.destination === false;
        if (reached && course.destination === topicId) {
          course.destination = null;
        }
      });
    },

    async addTopic(courseId: CourseId, title: TopicTitle): Promise<TopicId> {
      return await update(courseId, (course) => {
        const id = slugFor(title, new Set(course.topics.map((topic) => topic.id)));
        course.topics.push({
          id,
          title,
          question: "",
          requires: [],
          completed: false,
          chapter: ChapterIndexSchema.parse(0),
          own: true,
        });
        return id;
      });
    },

    async saveLesson(
      courseId: CourseId,
      topicId: TopicId,
      lesson: { source: LessonSource; requires: readonly TopicId[]; ideas: readonly Idea[] },
    ) {
      await update(courseId, async (course) => {
        const topic = findTopic(course, topicId);
        const known = new Set(course.topics.map(({ id }) => id));
        const requires = lesson.requires.filter((id) => known.has(id) && id !== topicId);
        if (topic.own && !wouldCreateCycle(topicId, requires, course.topics)) {
          topic.requires = requires;
        }
        for (const idea of lesson.ideas) {
          if (!known.has(idea.id)) {
            known.add(idea.id);
            course.topics.push({
              id: idea.id,
              title: idea.title,
              question: idea.question,
              requires: [idea.parent ?? topicId],
              completed: false,
              chapter: ChapterIndexSchema.parse(0),
              own: false,
            });
          }
        }
        await writeAtomically(lessonFile(courseId, topicId), lesson.source);
      });
    },
  };
}

export type CourseStore = ReturnType<typeof createCourseStore>;
