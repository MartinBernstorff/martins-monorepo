import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection } from "@tanstack/react-db";
import { chapterText, parseLesson, plainText } from "@martins-monorepo/course-format";
import type {
  CourseId,
  SavedLesson,
  Topic,
  TopicChange,
  TopicId,
} from "@martins-monorepo/course-format";

import type { CoursesApi } from "../../../shared/api/index.ts";

const PROGRESS_REFRESH_INTERVAL_MS = 3000;

function changeBetween(before: Topic, after: Topic): TopicChange {
  return {
    ...(before.completed === after.completed ? {} : { completed: after.completed }),
    ...(before.chapter === after.chapter || after.lesson === "unwritten"
      ? {}
      : { chapter: after.chapter }),
    ...(before.title === after.title ? {} : { title: after.title }),
    ...(before.goal === after.goal ? {} : { goal: after.goal }),
    ...(before.setAside === after.setAside ? {} : { setAside: after.setAside }),
  };
}

async function persistTopic(api: CoursesApi, courseId: CourseId, before: Topic, after: Topic) {
  const change = changeBetween(before, after);
  if (Object.keys(change).length > 0) {
    await api.changeTopic(courseId, after.id, change);
  }
  if (after.lesson === "writing" && before.lesson !== "writing") {
    await api.writeLesson(courseId, after.id);
  }
  if (after.illustration === "drawing" && before.illustration !== "drawing") {
    await api.drawIllustration(courseId, after.id);
  }
  if (after.lesson === "unwritten" && before.lesson === "written") {
    await api.deleteLesson(courseId, after.id);
  }
}

function createTopics(api: CoursesApi, queryClient: QueryClient, courseId: CourseId) {
  return createCollection(
    queryCollectionOptions({
      id: `topics:${courseId}`,
      queryKey: ["topics", courseId],
      queryFn: async () => await api.topics(courseId),
      queryClient,
      getKey: (topic) => topic.id,
      refetchInterval: ({ state }) =>
        state.data?.some(
          ({ lesson, illustration }) => lesson === "writing" || illustration === "drawing",
        ) === true
          ? PROGRESS_REFRESH_INTERVAL_MS
          : false,
      onUpdate: async ({ transaction, collection }) => {
        await Promise.all(
          transaction.mutations.map(async ({ original, modified }) => {
            await persistTopic(api, courseId, original, modified);
          }),
        );
        await collection.utils.refetch();
      },
    }),
  );
}

function createLesson(
  api: CoursesApi,
  queryClient: QueryClient,
  courseId: CourseId,
  topicId: TopicId,
) {
  return createCollection(
    queryCollectionOptions({
      id: `lesson:${courseId}:${topicId}`,
      queryKey: ["lesson", courseId, topicId],
      queryFn: async () => [{ id: topicId, source: await api.lesson(courseId, topicId) }],
      queryClient,
      getKey: (lesson) => lesson.id,
    }),
  );
}

function readable({ source, ...lesson }: SavedLesson) {
  return {
    ...lesson,
    chapters: parseLesson(source).chapters.map((chapter) => ({
      title: plainText(chapter.title),
      passages: chapterText(chapter),
    })),
  };
}

export type ReadableLesson = ReturnType<typeof readable>;

function createReadableLessons(api: CoursesApi, queryClient: QueryClient) {
  return createCollection(
    queryCollectionOptions({
      id: "readable-lessons",
      queryKey: ["readable-lessons"],
      queryFn: async () => (await api.lessons()).map((lesson) => readable(lesson)),
      queryClient,
      getKey: ({ courseId, topicId }) => `${courseId}/${topicId}`,
    }),
  );
}

function remember<K, V>(cache: Map<K, V>, key: K, create: () => V): V {
  const existing = cache.get(key);
  if (existing !== undefined) {
    return existing;
  }
  const created = create();
  cache.set(key, created);
  return created;
}

export function createCourseCollections(api: CoursesApi) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  const topics = new Map<CourseId, ReturnType<typeof createTopics>>();
  const lessons = new Map<string, ReturnType<typeof createLesson>>();
  return {
    api,
    courses: createCollection(
      queryCollectionOptions({
        id: "courses",
        queryKey: ["courses"],
        queryFn: async () => await api.courses(),
        queryClient,
        getKey: (course) => course.id,
        onUpdate: async ({ transaction, collection }) => {
          await Promise.all(
            transaction.mutations.map(async ({ modified: { id, mission } }) => {
              await api.changeCourse(id, { mission });
            }),
          );
          await collection.utils.refetch();
        },
      }),
    ),
    readableLessons: createReadableLessons(api, queryClient),
    topics: (courseId: CourseId) =>
      remember(topics, courseId, () => createTopics(api, queryClient, courseId)),
    lesson: (courseId: CourseId, topicId: TopicId) =>
      remember(lessons, `${courseId}/${topicId}`, () =>
        createLesson(api, queryClient, courseId, topicId),
      ),
    forgetLesson(courseId: CourseId, topicId: TopicId) {
      lessons.delete(`${courseId}/${topicId}`);
      queryClient.removeQueries({ queryKey: ["lesson", courseId, topicId] });
    },
  };
}

export type CourseCollections = ReturnType<typeof createCourseCollections>;
