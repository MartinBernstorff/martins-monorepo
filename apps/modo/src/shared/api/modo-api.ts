import { BoardSchema, ColumnSchema, TaskSchema } from "@martins-monorepo/modo-model";
import type {
  BoardChange,
  BoardId,
  ColumnChange,
  ColumnDeletion,
  ColumnId,
  NewBoard,
  NewColumn,
  NewTask,
  TaskChange,
  TaskId,
} from "@martins-monorepo/modo-model";
import { z } from "zod";

const FailureSchema = z.object({ message: z.string() });

type Method = "GET" | "POST" | "PATCH" | "DELETE";

const createSend =
  (origin: string, request: typeof fetch) =>
  async (method: Method, path: string, body: unknown = {}) => {
    const response = await request(`${origin}/api${path}`, {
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
  };

async function receive<S extends z.ZodType>(schema: S, request: Promise<Response>) {
  const response = await request;
  return schema.parse(await response.json());
}

export function createModoApi(
  origin = "",
  request: typeof fetch = async (...args) => await fetch(...args),
) {
  const send = createSend(origin, request);
  return {
    boards: async () => await receive(z.array(BoardSchema), send("GET", "/boards")),
    columns: async () => await receive(z.array(ColumnSchema), send("GET", "/columns")),
    tasks: async () => await receive(z.array(TaskSchema), send("GET", "/tasks")),

    addBoard: async (board: NewBoard) => await receive(BoardSchema, send("POST", "/boards", board)),
    changeBoard: async (id: BoardId, change: BoardChange) =>
      await receive(BoardSchema, send("PATCH", `/boards/${id}`, change)),
    async deleteBoard(id: BoardId) {
      await send("DELETE", `/boards/${id}`);
    },

    addColumn: async (column: NewColumn) =>
      await receive(ColumnSchema, send("POST", "/columns", column)),
    changeColumn: async (id: ColumnId, change: ColumnChange) =>
      await receive(ColumnSchema, send("PATCH", `/columns/${id}`, change)),
    async deleteColumn(id: ColumnId, deletion: ColumnDeletion) {
      await send("DELETE", `/columns/${id}`, deletion);
    },

    addTask: async (task: NewTask) => await receive(TaskSchema, send("POST", "/tasks", task)),
    changeTask: async (id: TaskId, change: TaskChange) =>
      await receive(TaskSchema, send("PATCH", `/tasks/${id}`, change)),
    async deleteTask(id: TaskId) {
      await send("DELETE", `/tasks/${id}`);
    },
    restoreTask: async (id: TaskId) =>
      await receive(TaskSchema, send("POST", `/tasks/${id}/restore`)),
  };
}

export type ModoApi = ReturnType<typeof createModoApi>;
