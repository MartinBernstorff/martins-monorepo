import type { Board, Column, Task } from "@martins-monorepo/modo-model";
import { byRank, isSnoozed, tagsOf } from "@martins-monorepo/modo-model";
import { Context, Effect, Layer } from "effect";

import { createModoApi } from "../src/shared/api/index.ts";
import type { ModoApi } from "../src/shared/api/index.ts";
import { CommandFailure } from "./failure.ts";

const reasonOf = (error: unknown) => {
  const { message, cause } = error instanceof Error ? error : new Error(String(error));
  return cause instanceof Error ? `${message}: ${cause.message}` : message;
};

export type Snapshot = {
  readonly boards: readonly Board[];
  readonly columns: readonly Column[];
  readonly tasks: readonly Task[];
};

export class Modo extends Context.Service<
  Modo,
  { readonly call: <A>(run: (api: ModoApi) => Promise<A>) => Effect.Effect<A, CommandFailure> }
>()("modo/Modo") {
  static readonly layer = (address: string, send: typeof fetch = fetch) => {
    const api = createModoApi(address, send);
    return Layer.succeed(
      Modo,
      Modo.of({
        call: (run) =>
          Effect.tryPromise({
            try: async () => await run(api),
            catch: (error) => new CommandFailure({ message: reasonOf(error) }),
          }),
      }),
    );
  };
}

export const snapshot = Effect.gen(function* () {
  const { call } = yield* Modo;
  return yield* call(async (api): Promise<Snapshot> => {
    const [boards, columns, tasks] = await Promise.all([api.boards(), api.columns(), api.tasks()]);
    return { boards, columns, tasks };
  });
});

export const columnsOf = ({ columns }: Snapshot, board: Board) =>
  byRank(columns.filter(({ boardId }) => boardId === board.id));

export function describeBoard(all: Snapshot, board: Board) {
  const columns = columnsOf(all, board);
  const titleOf = (id: Column["id"]) => columns.find((column) => column.id === id)?.title;
  return {
    id: board.id,
    title: board.title,
    urlPattern: board.urlPattern,
    newTasksColumn: titleOf(board.defaultColumnId),
    archiveColumn: titleOf(board.archiveColumnId),
    tagGroups: board.tagGroups,
    columns: columns.map(({ id, title, collapsed }) => ({
      id,
      title,
      collapsed,
      tasks: all.tasks.filter(({ columnId }) => columnId === id).length,
    })),
  };
}

export function describeTask(
  all: Snapshot,
  { rank: _rank, columnId, tagIds, ...task }: Task,
  now: Date,
) {
  const column = all.columns.find(({ id }) => id === columnId);
  const board = all.boards.find(({ id }) => id === column?.boardId);
  return {
    ...task,
    board: board?.title,
    column: column?.title,
    tags: tagsOf(board?.tagGroups ?? [], tagIds).map(({ title }) => title),
    isSnoozed: isSnoozed(task, now),
  };
}
