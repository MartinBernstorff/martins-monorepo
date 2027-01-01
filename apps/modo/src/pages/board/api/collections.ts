import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection } from "@tanstack/react-db";

import type { ModoApi } from "../../../shared/api/index.ts";

export function createBoardCollections(api: ModoApi) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
  const boards = createCollection(
    queryCollectionOptions({
      id: "boards",
      queryKey: ["boards"],
      queryFn: async () => await api.boards(),
      queryClient,
      getKey: (board) => board.id,
    }),
  );
  const columns = createCollection(
    queryCollectionOptions({
      id: "columns",
      queryKey: ["columns"],
      queryFn: async () => await api.columns(),
      queryClient,
      getKey: (column) => column.id,
    }),
  );
  const tasks = createCollection(
    queryCollectionOptions({
      id: "tasks",
      queryKey: ["tasks"],
      queryFn: async () => await api.tasks(),
      queryClient,
      getKey: (task) => task.id,
    }),
  );
  return {
    api,
    boards,
    columns,
    tasks,
    async refetch() {
      await Promise.all([boards.utils.refetch(), columns.utils.refetch(), tasks.utils.refetch()]);
    },
  };
}

export type BoardCollections = ReturnType<typeof createBoardCollections>;
