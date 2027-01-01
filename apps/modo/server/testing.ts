import {
  BoardIdSchema,
  BoardSchema,
  ColumnIdSchema,
  ColumnSchema,
  TaskIdSchema,
  TaskSchema,
} from "@martins-monorepo/modo-model";
import type { ColumnId, TaskId } from "@martins-monorepo/modo-model";
import { Context, Effect, FileSystem, Layer, Logger, Path } from "effect";
import { HttpRouter } from "effect/http";
import { z } from "zod";

import { apiRoutes } from "./api.ts";
import { Database } from "./database.ts";
import { BoardStore } from "./store.ts";

export const newBoardId = () => BoardIdSchema.parse(crypto.randomUUID());
export const newColumnId = () => ColumnIdSchema.parse(crypto.randomUUID());
export const newTaskId = () => TaskIdSchema.parse(crypto.randomUUID());

export const startServer = Effect.fnUntraced(function* () {
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "modo-test-" });
  const logged: unknown[] = [];
  const logger = Logger.layer([Logger.make(({ message }) => logged.push(message))]);
  const services = yield* Layer.build(
    BoardStore.layer.pipe(
      Layer.provideMerge(Database.layer(paths.join(root, "modo.sqlite"), paths.join(root, "old"))),
      Layer.provideMerge(logger),
    ),
  );
  const { handler } = yield* Effect.acquireRelease(
    Effect.sync(() =>
      HttpRouter.toWebHandler(
        apiRoutes.pipe(Layer.provide(Layer.succeedContext(services)), Layer.provide(logger)),
        { disableLogger: true },
      ),
    ),
    ({ dispose }) => Effect.promise(dispose),
  );

  const send = (method: string, url: string, body: unknown = {}, headers = {}) =>
    Effect.promise(
      async () =>
        await handler(
          new Request(`http://localhost/api${url}`, {
            method,
            headers: { "content-type": "application/json", ...headers },
            ...(method === "GET" ? {} : { body: JSON.stringify(body) }),
          }),
          services,
        ),
    );
  const read = <S extends z.ZodType>(schema: S, method: string, url: string, body?: unknown) =>
    send(method, url, body).pipe(
      Effect.flatMap((response) => Effect.promise(async () => schema.parse(await response.json()))),
    );
  const status = (method: string, url: string, body?: unknown) =>
    send(method, url, body).pipe(Effect.map((response) => response.status));

  const tasks = read(z.array(TaskSchema), "GET", "/tasks");
  const columns = read(z.array(ColumnSchema), "GET", "/columns");
  const boards = read(z.array(BoardSchema), "GET", "/boards");

  const column = Effect.fnUntraced(function* (title: string) {
    const match = (yield* columns).find((candidate) => candidate.title === title);
    if (match === undefined) {
      throw new Error(`There is no column ${title}`);
    }
    return match.id;
  });
  const addTask = Effect.fnUntraced(function* (title: string, columnId: ColumnId, fields = {}) {
    const id = newTaskId();
    const task = { id, title, columnId, notes: "", link: null, snoozedUntil: null, ...fields };
    yield* read(TaskSchema, "POST", "/tasks", task);
    return id;
  });
  const move = (id: TaskId, columnId: ColumnId, afterTaskId: TaskId | null) =>
    status("PATCH", `/tasks/${id}`, { place: { columnId, afterTaskId } });
  const titlesIn = (columnId: ColumnId) =>
    tasks.pipe(
      Effect.map((all) =>
        all
          .filter((task) => task.columnId === columnId)
          .map(({ title }) => title)
          .join(" "),
      ),
    );

  const request: typeof fetch = async (input, init) =>
    await handler(new Request(input, init), services);

  return {
    request,
    database: Context.get(services, Database),
    logged,
    root,
    send,
    read,
    status,
    tasks,
    columns,
    boards,
    column,
    addTask,
    move,
    titlesIn,
  };
});
