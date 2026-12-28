import {
  CourseIdSchema,
  NewTopicSchema,
  TopicChangeSchema,
  TopicIdSchema,
} from "@web-monorepo/course-format";
import type { CourseId, TopicId } from "@web-monorepo/course-format";
import { z } from "zod";

import { BusyError } from "./lesson-writer.ts";
import type { LessonWriter } from "./lesson-writer.ts";
import { NotFoundError } from "./store.ts";
import type { CourseStore } from "./store.ts";

const HTTP = {
  created: 201,
  accepted: 202,
  noContent: 204,
  badRequest: 400,
  forbidden: 403,
  notFound: 404,
  conflict: 409,
  serverError: 500,
} as const;

function failure(status: number, message: string) {
  return Response.json({ message }, { status });
}

function comesFromThisSite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const isJson = request.headers.get("content-type")?.startsWith("application/json") === true;
  return isJson && (site === null || site === "same-origin");
}

export function createApi({
  store,
  writer,
  reportError,
}: {
  store: CourseStore;
  writer: LessonWriter;
  reportError: (error: unknown) => void;
}) {
  const topicRoute = async (
    request: Request,
    courseId: CourseId,
    topicId: TopicId,
    resource: string | undefined,
  ) => {
    if (resource === "lesson" && request.method === "GET") {
      return Response.json({ source: await store.lesson(courseId, topicId) });
    }
    if (resource === "lesson" && request.method === "POST") {
      await writer.start(courseId, topicId);
      return new Response(null, { status: HTTP.accepted });
    }
    if (resource === "lesson" && request.method === "DELETE") {
      await writer.deleteLesson(courseId, topicId);
      return new Response(null, { status: HTTP.noContent });
    }
    if (resource === undefined && request.method === "PATCH") {
      const change = TopicChangeSchema.parse(await request.json());
      await store.changeTopic(courseId, topicId, change);
      return new Response(null, { status: HTTP.noContent });
    }
    return failure(HTTP.notFound, "Not found");
  };

  const route = async (request: Request) => {
    const [, , collection, course, topics, topic, resource, ...rest] = new URL(
      request.url,
    ).pathname.split("/");
    if (collection !== "courses" || rest.length > 0) {
      return failure(HTTP.notFound, "Not found");
    }
    if (course === undefined) {
      return Response.json(await store.courses());
    }
    const courseId = CourseIdSchema.parse(course);
    if (topics !== "topics") {
      return failure(HTTP.notFound, "Not found");
    }
    if (topic !== undefined) {
      return await topicRoute(request, courseId, TopicIdSchema.parse(topic), resource);
    }
    if (request.method === "POST") {
      const { title } = NewTopicSchema.parse(await request.json());
      const id = await store.addTopic(courseId, title);
      return Response.json({ id }, { status: HTTP.created });
    }
    return Response.json(
      await store.topics(courseId, (topicId) => writer.state(courseId, topicId)),
    );
  };

  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET" && !comesFromThisSite(request)) {
      return failure(HTTP.forbidden, "Changes must come from the app itself");
    }
    try {
      return await route(request);
    } catch (error) {
      if (error instanceof NotFoundError) {
        return failure(HTTP.notFound, error.message);
      }
      if (error instanceof BusyError) {
        return failure(HTTP.conflict, error.message);
      }
      if (error instanceof z.ZodError || error instanceof SyntaxError) {
        return failure(HTTP.badRequest, "The request is not valid");
      }
      reportError(error);
      return failure(HTTP.serverError, "Something went wrong on the server");
    }
  };
}
