import {
  CourseSummarySchema,
  LessonSourceSchema,
  SavedLessonSchema,
  TopicIdSchema,
  TopicSchema,
} from "@martins-monorepo/course-format";
import type {
  CourseChange,
  CourseId,
  TopicChange,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { z } from "zod";

const FailureSchema = z.object({ message: z.string() });

async function send(method: "GET" | "POST" | "PATCH" | "DELETE", path: string, body: unknown = {}) {
  const response = await fetch(`/api${path}`, {
    method,
    ...(method === "GET"
      ? {}
      : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const failure = FailureSchema.safeParse(await response.json().catch(() => null));
    throw new Error(failure.data?.message ?? `The server answered ${response.status}`);
  }
  return response;
}

function topicPath(courseId: CourseId, topicId: TopicId) {
  return `/courses/${courseId}/topics/${topicId}`;
}

export function coverUrl(courseId: CourseId) {
  return `/api/courses/${courseId}/cover`;
}

export function illustrationUrl(courseId: CourseId, topicId: TopicId) {
  return `/api${topicPath(courseId, topicId)}/illustration`;
}

export function createCoursesApi() {
  return {
    async courses() {
      const response = await send("GET", "/courses");
      return z.array(CourseSummarySchema).parse(await response.json());
    },
    async lessons() {
      const response = await send("GET", "/lessons");
      return z.array(SavedLessonSchema).parse(await response.json());
    },
    async changeCourse(courseId: CourseId, change: CourseChange) {
      await send("PATCH", `/courses/${courseId}`, change);
    },
    async topics(courseId: CourseId) {
      const response = await send("GET", `/courses/${courseId}/topics`);
      return z.array(TopicSchema).parse(await response.json());
    },
    async addTopic(courseId: CourseId, title: TopicTitle) {
      const response = await send("POST", `/courses/${courseId}/topics`, { title });
      return z.object({ id: TopicIdSchema }).parse(await response.json()).id;
    },
    async changeTopic(courseId: CourseId, topicId: TopicId, change: TopicChange) {
      await send("PATCH", topicPath(courseId, topicId), change);
    },
    async lesson(courseId: CourseId, topicId: TopicId) {
      const response = await send("GET", `${topicPath(courseId, topicId)}/lesson`);
      return z.object({ source: LessonSourceSchema }).parse(await response.json()).source;
    },
    async deleteLesson(courseId: CourseId, topicId: TopicId) {
      await send("DELETE", `${topicPath(courseId, topicId)}/lesson`);
    },
    async writeLesson(courseId: CourseId, topicId: TopicId) {
      await send("POST", `${topicPath(courseId, topicId)}/lesson`);
    },
    async drawIllustration(courseId: CourseId, topicId: TopicId) {
      await send("POST", `${topicPath(courseId, topicId)}/illustration`);
    },
  };
}

export type CoursesApi = ReturnType<typeof createCoursesApi>;
