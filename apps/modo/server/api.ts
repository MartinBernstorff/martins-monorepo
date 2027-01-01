import {
  BoardChangeSchema,
  BoardIdSchema,
  ColumnChangeSchema,
  ColumnDeletionSchema,
  ColumnIdSchema,
  NewBoardSchema,
  NewColumnSchema,
  NewTaskSchema,
  TaskChangeSchema,
  TaskIdSchema,
} from "@martins-monorepo/modo-model";
import { Effect } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import type { z } from "zod";

import { ForeignRequestError, InvalidRequestError } from "./errors.ts";
import type { ConflictError, NotFoundError } from "./errors.ts";
import { liveUpdates } from "./live-updates.ts";
import { BoardStore } from "./store.ts";

const HTTP = {
  created: 201,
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

const decode = <S extends z.ZodType>(schema: S, value: unknown) =>
  Effect.suspend((): Effect.Effect<z.output<S>, InvalidRequestError> => {
    const result = schema.safeParse(value);
    return result.success ? Effect.succeed(result.data) : Effect.fail(new InvalidRequestError());
  });

const body = <S extends z.ZodType>(schema: S) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const json = yield* request.json.pipe(Effect.mapError(() => new InvalidRequestError()));
    return yield* decode(schema, json);
  });

const idParam = <S extends z.ZodType>(schema: S) =>
  HttpRouter.params.pipe(Effect.flatMap(({ id }) => decode(schema, id)));

type ApiError = NotFoundError | ConflictError | InvalidRequestError;

const respond = <R>(handler: Effect.Effect<HttpServerResponse.HttpServerResponse, ApiError, R>) =>
  rejectOtherSites.pipe(
    Effect.andThen(handler),
    Effect.catchTags({
      ForeignRequestError: () =>
        Effect.succeed(failure(HTTP.forbidden, "Changes must come from the app itself")),
      InvalidRequestError: () =>
        Effect.succeed(failure(HTTP.badRequest, "The request is not valid")),
      NotFoundError: ({ message }) => Effect.succeed(failure(HTTP.notFound, message)),
      ConflictError: ({ message }) => Effect.succeed(failure(HTTP.conflict, message)),
    }),
    Effect.catchCause((cause) =>
      Effect.logError("A request failed", cause).pipe(
        Effect.as(failure(HTTP.serverError, "Something went wrong on the server")),
      ),
    ),
  );

const json = Effect.map((value: unknown) => HttpServerResponse.jsonUnsafe(value));
const created = Effect.map((value: unknown) =>
  HttpServerResponse.jsonUnsafe(value, { status: HTTP.created }),
);
const noContent = Effect.as(HttpServerResponse.empty({ status: HTTP.noContent }));

export const apiRoutes = HttpRouter.addAll(
  Effect.gen(function* () {
    const store = yield* BoardStore;
    const events = yield* liveUpdates;

    const addBoard = body(NewBoardSchema).pipe(Effect.flatMap(store.addBoard));
    const changeBoard = Effect.gen(function* () {
      return yield* store.changeBoard(
        yield* idParam(BoardIdSchema),
        yield* body(BoardChangeSchema),
      );
    });
    const deleteBoard = idParam(BoardIdSchema).pipe(Effect.flatMap(store.deleteBoard));

    const addColumn = body(NewColumnSchema).pipe(Effect.flatMap(store.addColumn));
    const changeColumn = Effect.gen(function* () {
      const id = yield* idParam(ColumnIdSchema);
      return yield* store.changeColumn(id, yield* body(ColumnChangeSchema));
    });
    const deleteColumn = Effect.gen(function* () {
      const id = yield* idParam(ColumnIdSchema);
      return yield* store.deleteColumn(id, yield* body(ColumnDeletionSchema));
    });

    const addTask = body(NewTaskSchema).pipe(Effect.flatMap(store.addTask));
    const changeTask = Effect.gen(function* () {
      return yield* store.changeTask(yield* idParam(TaskIdSchema), yield* body(TaskChangeSchema));
    });
    const deleteTask = idParam(TaskIdSchema).pipe(Effect.flatMap(store.deleteTask));
    const restoreTask = idParam(TaskIdSchema).pipe(Effect.flatMap(store.restoreTask));

    return [
      HttpRouter.route("GET", "/api/boards", respond(json(store.boards))),
      HttpRouter.route("POST", "/api/boards", respond(created(addBoard))),
      HttpRouter.route("PATCH", "/api/boards/:id", respond(json(changeBoard))),
      HttpRouter.route("DELETE", "/api/boards/:id", respond(noContent(deleteBoard))),
      HttpRouter.route("GET", "/api/columns", respond(json(store.columns))),
      HttpRouter.route("POST", "/api/columns", respond(created(addColumn))),
      HttpRouter.route("PATCH", "/api/columns/:id", respond(json(changeColumn))),
      HttpRouter.route("DELETE", "/api/columns/:id", respond(noContent(deleteColumn))),
      HttpRouter.route("GET", "/api/tasks", respond(json(store.tasks))),
      HttpRouter.route("POST", "/api/tasks", respond(created(addTask))),
      HttpRouter.route("PATCH", "/api/tasks/:id", respond(json(changeTask))),
      HttpRouter.route("DELETE", "/api/tasks/:id", respond(noContent(deleteTask))),
      HttpRouter.route("POST", "/api/tasks/:id/restore", respond(json(restoreTask))),
      HttpRouter.route("GET", "/api/events", respond(Effect.succeed(events))),
      HttpRouter.route("*", "/api/*", respond(Effect.succeed(failure(HTTP.notFound, "Not found")))),
    ];
  }),
);
