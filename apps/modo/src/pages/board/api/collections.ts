import { BoardSchema, ColumnSchema, TaskSchema } from "@martins-monorepo/modo-model";
import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection } from "@tanstack/react-db";

import type { ModoApi } from "../../../shared/api/index.ts";
import { savedRows } from "./saved-rows.ts";

function startFrom<T>(rows: T[] | null) {
  return rows === null ? {} : { initialData: rows, initialDataUpdatedAt: 0 };
}

export function createBoardCollections(api: ModoApi) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  const saved = {
    boards: savedRows("boards", BoardSchema),
    columns: savedRows("columns", ColumnSchema),
    tasks: savedRows("tasks", TaskSchema),
  };
  const boards = createCollection(
    queryCollectionOptions({
      id: "boards",
      queryKey: ["boards"],
      queryFn: async () => {
        const rows = await api.boards();
        saved.boards.save(rows);
        return rows;
      },
      queryClient,
      getKey: (board) => board.id,
      ...startFrom(saved.boards.read()),
    }),
  );
  const columns = createCollection(
    queryCollectionOptions({
      id: "columns",
      queryKey: ["columns"],
      queryFn: async () => {
        const rows = await api.columns();
        saved.columns.save(rows);
        return rows;
      },
      queryClient,
      getKey: (column) => column.id,
      ...startFrom(saved.columns.read()),
    }),
  );
  const tasks = createCollection(
    queryCollectionOptions({
      id: "tasks",
      queryKey: ["tasks"],
      queryFn: async () => {
        const rows = await api.tasks();
        saved.tasks.save(rows);
        return rows;
      },
      queryClient,
      getKey: (task) => task.id,
      ...startFrom(saved.tasks.read()),
    }),
  );
  const queries = queryClient.getQueryCache();
  return {
    api,
    boards,
    columns,
    tasks,
    async refetch() {
      await Promise.all([boards.utils.refetch(), columns.utils.refetch(), tasks.utils.refetch()]);
    },
    freshness: {
      subscribe: (onChange: () => void) => queries.subscribe(onChange),
      read() {
        const states = queries.getAll().map(({ state }) => state);
        if (states.some(({ status }) => status === "error")) {
          return "unreachable";
        }
        return states.some(({ dataUpdatedAt }) => dataUpdatedAt === 0) ? "checking" : "current";
      },
    },
  };
}

export type BoardCollections = ReturnType<typeof createBoardCollections>;
