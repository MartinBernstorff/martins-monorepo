import {
  CourseChangeSchema,
  CourseIdSchema,
  NewTopicSchema,
  TopicChangeSchema,
  TopicIdSchema,
} from "@martins-monorepo/course-format";
import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { z } from "zod";

import { decode } from "./decode.ts";
import { ForeignRequestError, InvalidRequestError } from "./errors.ts";
import type { BusyError } from "./errors.ts";
import type { Illustration } from "./illustration.ts";
import { Illustrator } from "./illustrator.ts";
import { LessonWriter } from "./lesson-writer.ts";
import { CourseStore } from "./store.ts";
import type { StoreError } from "./store.ts";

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

const failure = (status: number, message: string) =>
  HttpServerResponse.jsonUnsafe({ message }, { status });

const rejectOtherSites = Effect.gen(function* () {
  const { method, headers } = yield* HttpServerRequest.HttpServerRequest;
  const site = headers["sec-fetch-site"];
  const isJson = headers["content-type"]?.startsWith("application/json") === true;
  const isOwn = isJson && (site === undefined || site === "same-origin");
  if (method !== "GET" && method !== "HEAD" && !isOwn) {
    return yield* new ForeignRequestError();
  }
});

const decodeRequest = <S extends z.ZodType>(schema: S, value: unknown) =>
  decode(schema, value).pipe(Effect.mapError(() => new InvalidRequestError()));

const body = <S extends z.ZodType>(schema: S) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const json = yield* request.json.pipe(Effect.mapError(() => new InvalidRequestError()));
    return yield* decodeRequest(schema, json);
  });

const courseParam = HttpRouter.params.pipe(
  Effect.flatMap(({ course }) => decodeRequest(CourseIdSchema, course)),
);
const topicParam = HttpRouter.params.pipe(
  Effect.flatMap(({ topic }) => decodeRequest(TopicIdSchema, topic)),
);

type ApiError = StoreError | BusyError | InvalidRequestError;

const respond = <R>(handler: Effect.Effect<HttpServerResponse.HttpServerResponse, ApiError, R>) =>
  rejectOtherSites.pipe(
    Effect.andThen(handler),
    Effect.catchTags({
      ForeignRequestError: () =>
        Effect.succeed(failure(HTTP.forbidden, "Changes must come from the app itself")),
      InvalidRequestError: () =>
        Effect.succeed(failure(HTTP.badRequest, "The request is not valid")),
      NotFoundError: ({ message }) => Effect.succeed(failure(HTTP.notFound, message)),
      BusyError: ({ message }) => Effect.succeed(failure(HTTP.conflict, message)),
    }),
    Effect.catchCause((cause) =>
      Effect.logError("A request failed", cause).pipe(
        Effect.as(failure(HTTP.serverError, "Something went wrong on the server")),
      ),
    ),
  );

const svg = (illustration: Illustration) =>
  HttpServerResponse.text(illustration, {
    contentType: "image/svg+xml",
    headers: {
      "cache-control": "no-cache",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "x-content-type-options": "nosniff",
    },
  });

const noContent = HttpServerResponse.empty({ status: HTTP.noContent });

export const apiRoutes = HttpRouter.addAll(
  Effect.gen(function* () {
    const store = yield* CourseStore;
    const writer = yield* LessonWriter;
    const illustrator = yield* Illustrator;

    const courses = store.courses.pipe(Effect.map((all) => HttpServerResponse.jsonUnsafe(all)));

    const lessons = store.lessons.pipe(Effect.map((all) => HttpServerResponse.jsonUnsafe(all)));

    const changeCourse = Effect.gen(function* () {
      yield* store.changeCourse(yield* courseParam, yield* body(CourseChangeSchema));
      return noContent;
    });

    const topics = Effect.gen(function* () {
      const courseId = yield* courseParam;
      const activity = yield* writer.activity(courseId);
      const drawing = yield* illustrator.drawing(courseId);
      return HttpServerResponse.jsonUnsafe(yield* store.topics(courseId, activity, drawing));
    });

    const addTopic = Effect.gen(function* () {
      const courseId = yield* courseParam;
      const { title } = yield* body(NewTopicSchema);
      const id = yield* store.addTopic(courseId, title);
      return HttpServerResponse.jsonUnsafe({ id }, { status: HTTP.created });
    });

    const changeTopic = Effect.gen(function* () {
      const courseId = yield* courseParam;
      const topicId = yield* topicParam;
      yield* store.changeTopic(courseId, topicId, yield* body(TopicChangeSchema));
      return noContent;
    });

    const lesson = Effect.gen(function* () {
      const source = yield* store.lesson(yield* courseParam, yield* topicParam);
      return HttpServerResponse.jsonUnsafe({ source });
    });

    const writeLesson = Effect.gen(function* () {
      yield* writer.start(yield* courseParam, yield* topicParam);
      return HttpServerResponse.empty({ status: HTTP.accepted });
    });

    const deleteLesson = Effect.gen(function* () {
      yield* writer.deleteLesson(yield* courseParam, yield* topicParam);
      return noContent;
    });

    const cover = Effect.gen(function* () {
      const art = yield* store.art(yield* courseParam);
      return art === null ? failure(HTTP.notFound, "This course has no cover") : svg(art.cover);
    });

    const illustration = Effect.gen(function* () {
      return svg(yield* store.illustration(yield* courseParam, yield* topicParam));
    });

    const drawIllustration = Effect.gen(function* () {
      yield* illustrator.start(yield* courseParam, yield* topicParam);
      return HttpServerResponse.empty({ status: HTTP.accepted });
    });

    return [
      HttpRouter.route("GET", "/api/courses", respond(courses)),
      HttpRouter.route("GET", "/api/lessons", respond(lessons)),
      HttpRouter.route("GET", "/api/courses/:course/cover", respond(cover)),
      HttpRouter.route(
        "GET",
        "/api/courses/:course/topics/:topic/illustration",
        respond(illustration),
      ),
      HttpRouter.route(
        "POST",
        "/api/courses/:course/topics/:topic/illustration",
        respond(drawIllustration),
      ),
      HttpRouter.route("PATCH", "/api/courses/:course", respond(changeCourse)),
      HttpRouter.route("GET", "/api/courses/:course/topics", respond(topics)),
      HttpRouter.route("POST", "/api/courses/:course/topics", respond(addTopic)),
      HttpRouter.route("PATCH", "/api/courses/:course/topics/:topic", respond(changeTopic)),
      HttpRouter.route("GET", "/api/courses/:course/topics/:topic/lesson", respond(lesson)),
      HttpRouter.route("POST", "/api/courses/:course/topics/:topic/lesson", respond(writeLesson)),
      HttpRouter.route(
        "DELETE",
        "/api/courses/:course/topics/:topic/lesson",
        respond(deleteLesson),
      ),
      HttpRouter.route("*", "/api/*", respond(Effect.succeed(failure(HTTP.notFound, "Not found")))),
    ];
  }),
);
