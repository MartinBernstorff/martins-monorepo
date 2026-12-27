import type { z } from "zod";
import { debugLog, DebugMessageSchema } from "@/shared/lib/debug-log";
import {
  delay,
  durationSince,
  DurationMsSchema,
  epochNow,
  type DurationMs,
  type EpochMs,
} from "@/shared/lib/time";
import {
  AnkiConnectError,
  ankiFailureKind,
  HttpStatusSchema,
  isRpcError,
  rpcErrorType,
} from "./anki-error";
import {
  AckSchema,
  AnswerResultSchema,
  CardSearchPageSchema,
  CardSuspensionResultSchema,
  CardCountSchema,
  DeckCountsSchema,
  DeckPresetSchema,
  DeckSchema,
  MediaFileSchema,
  OperationHandleSchema,
  OperationSchema,
  PageSizeSchema,
  PermissionSchema,
  PredictionsSchema,
  RenderedCardSchema,
  ReviewIdSchema,
  ReviewsPageSchema,
  RpcIdSchema,
  RpcResponseSchema,
  SchedulingQueueSchema,
  SyncResultSchema,
  UndoResultSchema,
  type AnswerResult,
  type CardCount,
  type CardId,
  type CardSearchPage,
  type Deck,
  type DeckCounts,
  type DeckId,
  type DeckPreset,
  type DeckReference,
  type ElapsedMs,
  type FetchLimit,
  type MediaFile,
  type MediaFilename,
  type Operation,
  type OperationHandle,
  type OperationId,
  type PageCursor,
  type Permission,
  type PresetId,
  type PresetSettings,
  type Prediction,
  type Predictions,
  type Rating,
  type RenderedCard,
  type ReviewRecord,
  type ReviewsPage,
  type RpcId,
  type RpcResponse,
  type SchedulingQueue,
  type SearchQuery,
  type StateToken,
  type SyncResult,
  type UndoResult,
} from "./anki-schemas";
import type { AnkiConnection } from "./settings";

type RpcMethod =
  | "access.requestPermission"
  | "application.navigate"
  | "cards.render"
  | "cards.setSuspended"
  | "collection.sync"
  | "collection.undo"
  | "cards.search"
  | "deckPresets.update"
  | "decks.get"
  | "decks.getCounts"
  | "decks.list"
  | "media.get"
  | "operations.get"
  | "reviews.list"
  | "scheduling.answer"
  | "scheduling.getQueue"
  | "scheduling.predict";

type RpcCall = { method: RpcMethod; params: object };

export type BatchItem<T> = { ok: true; value: T } | { ok: false; error: AnkiConnectError };

const REQUEST_TIMEOUT = DurationMsSchema.parse(20_000);
const MAX_BATCH_ITEMS = 100;
const MAX_PAGE_SIZE = PageSizeSchema.parse(1000);
const POLL_FIRST_DELAY = DurationMsSchema.parse(100);
const POLL_BACKOFF = 1.5;
const POLL_MAX_DELAY = DurationMsSchema.parse(2000);
const POLL_DEADLINE = DurationMsSchema.parse(30_000);
const SYNC_DEADLINE = DurationMsSchema.parse(600_000);
const BUSY_FIRST_DELAY = DurationMsSchema.parse(250);
const BUSY_MAX_DELAY = DurationMsSchema.parse(2000);
const BUSY_DEADLINE = DurationMsSchema.parse(120_000);

let lastRpcId = 0;
function nextRpcId(): RpcId {
  lastRpcId += 1;
  return RpcIdSchema.parse(lastRpcId);
}

function envelope(id: RpcId, request: RpcCall) {
  return { jsonrpc: "2.0", id, method: request.method, params: request.params } as const;
}

async function post(connection: AnkiConnection, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${connection.address}/api/v1`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(connection.apiKey === null ? {} : { Authorization: `Bearer ${connection.apiKey}` }),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT),
    });
  } catch {
    throw new AnkiConnectError({ kind: "unreachable" });
  }
  if (response.status === 401) throw new AnkiConnectError({ kind: "unauthorized" });
  if (!response.ok)
    throw new AnkiConnectError(
      { kind: "http", status: HttpStatusSchema.parse(response.status) },
      `AnkiConnect answered HTTP ${response.status}.`,
    );
  try {
    return await response.json();
  } catch {
    throw new AnkiConnectError({ kind: "invalidResponse" });
  }
}

type RpcOutcome = { ok: true } | { ok: false; error: unknown };

function describeFailure(error: unknown): string {
  return rpcErrorType(error) ?? ankiFailureKind(error) ?? String(error);
}

function traceRpc(request: RpcCall, outcome: RpcOutcome, started: EpochMs): void {
  const result = outcome.ok ? "ok" : `failed: ${describeFailure(outcome.error)}`;
  debugLog(
    "rpc",
    DebugMessageSchema.parse(
      `${request.method} ${JSON.stringify(request.params).slice(0, 80)} ${result} ${durationSince(started)}ms`,
    ),
  );
}

function invalidResponse(): AnkiConnectError {
  return new AnkiConnectError({ kind: "invalidResponse" });
}

function settle<T>(response: RpcResponse, schema: z.ZodType<T>): BatchItem<T> {
  if ("error" in response)
    return { ok: false, error: AnkiConnectError.fromRpcError(response.error) };
  const parsed = schema.safeParse(response.result);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: invalidResponse() };
}

function unwrap<T>(item: BatchItem<T>): T {
  if (!item.ok) throw item.error;
  return item.value;
}

async function whileBusy<T>(attempt: () => Promise<T>): Promise<T> {
  const started = epochNow();
  let wait: DurationMs = BUSY_FIRST_DELAY;
  for (;;) {
    try {
      // oxlint-disable-next-line no-await-in-loop
      return await attempt();
    } catch (error) {
      if (!isRpcError(error, "busy") || durationSince(started) >= BUSY_DEADLINE) throw error;
    }
    // oxlint-disable-next-line no-await-in-loop
    await delay(wait);
    wait = DurationMsSchema.parse(Math.min(Math.round(wait * POLL_BACKOFF), BUSY_MAX_DELAY));
  }
}

function call<T>(
  connection: AnkiConnection,
  method: RpcMethod,
  params: object,
  schema: z.ZodType<T>,
): Promise<T> {
  return whileBusy(() => callOnce(connection, method, params, schema));
}

async function callOnce<T>(
  connection: AnkiConnection,
  method: RpcMethod,
  params: object,
  schema: z.ZodType<T>,
): Promise<T> {
  const started = epochNow();
  try {
    const parsed = RpcResponseSchema.safeParse(
      await post(connection, envelope(nextRpcId(), { method, params })),
    );
    if (!parsed.success) throw invalidResponse();
    const result = unwrap(settle(parsed.data, schema));
    traceRpc({ method, params }, { ok: true }, started);
    return result;
  } catch (error) {
    traceRpc({ method, params }, { ok: false, error }, started);
    throw error;
  }
}

function batchRaw(connection: AnkiConnection, calls: RpcCall[]): Promise<RpcResponse[]> {
  return whileBusy(async () => {
    const replies = await batchRawOnce(connection, calls);
    for (const reply of replies) {
      if (!("error" in reply)) continue;
      const error = AnkiConnectError.fromRpcError(reply.error);
      if (isRpcError(error, "busy")) throw error;
    }
    return replies;
  });
}

async function batchRawOnce(connection: AnkiConnection, calls: RpcCall[]): Promise<RpcResponse[]> {
  if (calls.length === 0) return [];
  const started = epochNow();
  try {
    const replies = await batchReplies(connection, calls);
    replies.forEach((reply, index) => {
      const request = calls[index];
      if (request === undefined) return;
      traceRpc(
        request,
        "error" in reply
          ? { ok: false, error: AnkiConnectError.fromRpcError(reply.error) }
          : { ok: true },
        started,
      );
    });
    return replies;
  } catch (error) {
    for (const request of calls) traceRpc(request, { ok: false, error }, started);
    throw error;
  }
}

async function batchReplies(connection: AnkiConnection, calls: RpcCall[]): Promise<RpcResponse[]> {
  const requests = calls.map((each) => envelope(nextRpcId(), each));
  const body = await post(connection, requests);
  const single = RpcResponseSchema.safeParse(body);
  if (single.success) {
    if ("error" in single.data) throw AnkiConnectError.fromRpcError(single.data.error);
    throw invalidResponse();
  }
  const parsed = RpcResponseSchema.array().safeParse(body);
  if (!parsed.success) throw invalidResponse();
  const byId = new Map(parsed.data.map((response) => [response.id, response]));
  return requests.map(({ id }) => byId.get(id) ?? missingReply(id));
}

function missingReply(id: RpcId): RpcResponse {
  return RpcResponseSchema.parse({
    id,
    error: { code: -32_603, message: "Missing batch reply.", data: { type: "internalError" } },
  });
}

async function batch<T>(
  connection: AnkiConnection,
  method: RpcMethod,
  paramsList: object[],
  schema: z.ZodType<T>,
): Promise<BatchItem<T>[]> {
  const chunks: object[][] = [];
  for (let start = 0; start < paramsList.length; start += MAX_BATCH_ITEMS)
    chunks.push(paramsList.slice(start, start + MAX_BATCH_ITEMS));
  const replies = await Promise.all(
    chunks.map((chunk) =>
      batchRaw(
        connection,
        chunk.map((params) => ({ method, params })),
      ),
    ),
  );
  return replies.flat().map((reply) => settle(reply, schema));
}

async function readAllPages<Page extends { nextCursor: PageCursor | null }>(
  connection: AnkiConnection,
  method: RpcMethod,
  params: object,
  schema: z.ZodType<Page>,
): Promise<Page[]> {
  const pages: Page[] = [];
  let cursor: PageCursor | null = null;
  do {
    // oxlint-disable-next-line no-await-in-loop
    const page: Page = await call(
      connection,
      method,
      { ...params, limit: MAX_PAGE_SIZE, ...(cursor === null ? {} : { cursor }) },
      schema,
    );
    pages.push(page);
    cursor = page.nextCursor;
  } while (cursor !== null);
  return pages;
}

function getOperation(connection: AnkiConnection, operationId: OperationId): Promise<Operation> {
  return call(connection, "operations.get", { operationId }, OperationSchema);
}

async function waitForOperation<T>(
  connection: AnkiConnection,
  handle: OperationHandle,
  schema: z.ZodType<T>,
  deadline: DurationMs,
): Promise<T> {
  const started = epochNow();
  let wait: DurationMs = POLL_FIRST_DELAY;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const operation = await getOperation(connection, handle.operationId);
    switch (operation.state) {
      case "succeeded": {
        const parsed = schema.safeParse(operation.result);
        if (!parsed.success) throw invalidResponse();
        return parsed.data;
      }
      case "failed":
      case "cancelled": {
        throw AnkiConnectError.fromRpcError(operation.error);
      }
      case "queued":
      case "running":
      case "waitingForUser": {
        break;
      }
    }
    if (durationSince(started) >= deadline) throw new AnkiConnectError({ kind: "timeout" });
    // oxlint-disable-next-line no-await-in-loop
    await delay(wait);
    wait = DurationMsSchema.parse(Math.min(Math.round(wait * POLL_BACKOFF), POLL_MAX_DELAY));
  }
}

async function startOperation<T>(
  connection: AnkiConnection,
  method: RpcMethod,
  params: object,
  schema: z.ZodType<T>,
  deadline: DurationMs,
): Promise<T> {
  const handle = await callOnce(connection, method, params, OperationHandleSchema);
  return waitForOperation(connection, handle, schema, deadline);
}

function runOperation<T>(
  connection: AnkiConnection,
  method: RpcMethod,
  params: object,
  schema: z.ZodType<T>,
): Promise<T> {
  return whileBusy(() => startOperation(connection, method, params, schema, POLL_DEADLINE));
}

export type AnswerRequest = {
  predictions: Predictions;
  rating: Rating;
  elapsedMs: ElapsedMs;
};

export type LoadedCard = {
  rendered: RenderedCard;
  predictions: Predictions;
};

function sameOutcome(a: Prediction, b: Prediction): boolean {
  if (a.rating !== b.rating || a.interval?.unit !== b.interval?.unit) return false;
  if (a.interval?.unit === "days") return true;
  return a.label === b.label && a.interval?.value === b.interval?.value;
}

function sameOutcomes(a: Predictions, b: Predictions): boolean {
  return (
    a.cardId === b.cardId &&
    a.answers.length === b.answers.length &&
    a.answers.every((answer, index) => {
      const other = b.answers[index];
      return other !== undefined && sameOutcome(answer, other);
    })
  );
}

export function createAnkiClient(connection: AnkiConnection) {
  const predict = (cardId: CardId): Promise<Predictions> =>
    call(connection, "scheduling.predict", { cardId }, PredictionsSchema);

  const answer = (
    { predictions, rating, elapsedMs }: AnswerRequest,
    stateToken: StateToken,
  ): Promise<AnswerResult> =>
    call(
      connection,
      "scheduling.answer",
      { cardId: predictions.cardId, rating, stateToken, elapsedMs },
      AnswerResultSchema,
    );

  return {
    requestPermission: (): Promise<Permission> =>
      call(connection, "access.requestPermission", {}, PermissionSchema),

    selectDeck: async (deck: DeckReference): Promise<void> => {
      await runOperation(
        connection,
        "application.navigate",
        { view: "deckOverview", deck },
        AckSchema,
      );
    },

    listDecks: (): Promise<Deck[]> => call(connection, "decks.list", {}, DeckSchema.array()),

    getDeck: (deckId: DeckId): Promise<Deck> =>
      call(connection, "decks.get", { deck: { id: deckId } }, DeckSchema),

    updatePreset: (presetId: PresetId, settings: Partial<PresetSettings>): Promise<DeckPreset> =>
      runOperation(
        connection,
        "deckPresets.update",
        { preset: { id: presetId }, settings },
        DeckPresetSchema,
      ),

    countCards: async (query: SearchQuery): Promise<CardCount> => {
      const pages: CardSearchPage[] = await readAllPages(
        connection,
        "cards.search",
        { query },
        CardSearchPageSchema,
      );
      return CardCountSchema.parse(pages.reduce((sum, page) => sum + page.ids.length, 0));
    },

    listReviews: async (deckId: DeckId, since: EpochMs): Promise<ReviewRecord[]> => {
      const pages: ReviewsPage[] = await readAllPages(
        connection,
        "reviews.list",
        {
          deck: { id: deckId },
          includeChildren: true,
          afterId: ReviewIdSchema.parse(String(since)),
          includeManual: false,
        },
        ReviewsPageSchema,
      );
      return pages.flatMap((page) => page.items);
    },

    getDeckCountsMany: (deckIds: DeckId[]): Promise<BatchItem<DeckCounts>[]> =>
      batch(
        connection,
        "decks.getCounts",
        deckIds.map((id) => ({ deck: { id }, includeChildren: true })),
        DeckCountsSchema,
      ),

    getQueue: (fetchLimit?: FetchLimit): Promise<SchedulingQueue> =>
      call(
        connection,
        "scheduling.getQueue",
        fetchLimit === undefined ? {} : { fetchLimit },
        SchedulingQueueSchema,
      ),

    predict,

    loadCard: async (cardId: CardId): Promise<LoadedCard> => {
      const [rendered, predictions] = await batchRaw(connection, [
        { method: "cards.render", params: { id: cardId } },
        { method: "scheduling.predict", params: { cardId } },
      ]);
      if (rendered === undefined || predictions === undefined) throw invalidResponse();
      return {
        rendered: unwrap(settle(rendered, RenderedCardSchema)),
        predictions: unwrap(settle(predictions, PredictionsSchema)),
      };
    },

    answerCard: async (request: AnswerRequest): Promise<AnswerResult> => {
      try {
        return await answer(request, request.predictions.stateToken);
      } catch (error) {
        if (!isRpcError(error, "conflict")) throw error;
        const fresh = await predict(request.predictions.cardId);
        if (!sameOutcomes(fresh, request.predictions)) throw error;
        return answer(request, fresh.stateToken);
      }
    },

    suspendCard: async (cardId: CardId): Promise<void> => {
      const { items } = await call(
        connection,
        "cards.setSuspended",
        { ids: [cardId], suspended: true },
        CardSuspensionResultSchema,
      );
      const [item] = items;
      if (item === undefined) throw invalidResponse();
      if ("error" in item) throw AnkiConnectError.fromRpcError(item.error);
    },

    getMedia: (filename: MediaFilename): Promise<MediaFile> =>
      call(connection, "media.get", { filename }, MediaFileSchema),

    undo: (): Promise<UndoResult> =>
      runOperation(connection, "collection.undo", {}, UndoResultSchema),

    sync: (): Promise<SyncResult> =>
      startOperation(
        connection,
        "collection.sync",
        { includeMedia: false },
        SyncResultSchema,
        SYNC_DEADLINE,
      ),
  };
}

export type AnkiClient = ReturnType<typeof createAnkiClient>;
