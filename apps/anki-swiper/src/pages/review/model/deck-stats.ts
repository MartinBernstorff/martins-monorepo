import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";
import {
  createAnkiClient,
  SearchQuerySchema,
  type AnkiClient,
  type AnkiConnection,
  type CardCount,
  type DeckId,
  type DeckName,
  type ReviewRecord,
} from "@/shared/api";
import { epochNow, EpochMsSchema, type EpochMs } from "@/shared/lib/time";
import {
  AnswerCountSchema,
  ShareSchema,
  WaitDaysSchema,
  WINDOW_DAYS,
  type AnswerCount,
  type MixInputs,
  type Share,
  type WaitDays,
} from "./review-mix";

const DAY_MS = 86_400_000;
const WINDOW_MS = WINDOW_DAYS * DAY_MS;
const REFRESH_INTERVAL_MS = 60_000;
const AGAIN_RATE_ANSWERS = 200;

type ReviewAnswer = { at: EpochMs; again: boolean };

type ReviewHistory = { answers: readonly ReviewAnswer[]; readUpTo: EpochMs };

export type DeckStats = Omit<MixInputs, "reviewAnswers"> & { history: ReviewHistory };

function answeredAt(record: ReviewRecord): EpochMs {
  return EpochMsSchema.parse(Number(record.id));
}

async function readHistory(
  client: AnkiClient,
  deckId: DeckId,
  previous: ReviewHistory | null,
): Promise<ReviewHistory> {
  const windowStart = EpochMsSchema.parse(Math.max(epochNow() - WINDOW_MS, 0));
  const after =
    previous === null || previous.readUpTo < windowStart ? windowStart : previous.readUpTo;
  const records = await client.listReviews(deckId, after);
  const answers = [
    ...(previous?.answers ?? []),
    ...records
      .filter((record) => record.kind === "review")
      .map((record) => ({ at: answeredAt(record), again: record.rating === "again" })),
  ].filter(({ at }) => at > windowStart);
  const newest = records.at(-1);
  return { answers, readUpTo: newest === undefined ? after : answeredAt(newest) };
}

async function deckCounter(
  client: AnkiClient,
  deckId: DeckId,
): Promise<(search: string) => Promise<CardCount>> {
  const decks = await client.listDecks();
  const deck = decks.find(({ id }) => id === deckId);
  if (deck === undefined) throw new Error("The deck is no longer in Anki.");
  const subdecks = decks.filter(({ name }) => name.startsWith(`${deck.name}::`));
  const inDecks = `did:${[deck, ...subdecks].map(({ id }) => id).join(",")}`;
  return (search) => client.countCards(SearchQuerySchema.parse(`${inDecks} ${search}`));
}

async function loadDeckStats(
  client: AnkiClient,
  deckId: DeckId,
  previous: DeckStats | null,
): Promise<DeckStats> {
  const count = await deckCounter(client, deckId);
  const [backlog, introduced, added, history] = await Promise.all([
    count("is:new -is:suspended -is:buried"),
    count(`introduced:${WINDOW_DAYS}`),
    count(`added:${WINDOW_DAYS}`),
    readHistory(client, deckId, previous?.history ?? null),
  ]);
  return { backlog, introduced, added, history };
}

export function reviewAnswerCount(stats: DeckStats): AnswerCount {
  return AnswerCountSchema.parse(stats.history.answers.length);
}

export function mixInputs(stats: DeckStats): MixInputs {
  return { ...stats, reviewAnswers: reviewAnswerCount(stats) };
}

export function againRate(stats: DeckStats): Share | null {
  const latest = stats.history.answers.slice(-AGAIN_RATE_ANSWERS);
  if (latest.length === 0) return null;
  return ShareSchema.parse(latest.filter(({ again }) => again).length / latest.length);
}

export function againRateSample(stats: DeckStats): AnswerCount {
  return AnswerCountSchema.parse(Math.min(stats.history.answers.length, AGAIN_RATE_ANSWERS));
}

export function againTrend(stats: DeckStats): readonly (Share | null)[] {
  const now = epochNow();
  return Array.from({ length: WINDOW_DAYS }, (_, index) => {
    const end = now - (WINDOW_DAYS - 1 - index) * DAY_MS;
    const latest = stats.history.answers.filter(({ at }) => at <= end).slice(-AGAIN_RATE_ANSWERS);
    if (latest.length === 0) return null;
    return ShareSchema.parse(latest.filter(({ again }) => again).length / latest.length);
  });
}

async function loadWaitTrend(
  client: AnkiClient,
  deckId: DeckId,
): Promise<readonly (WaitDays | null)[]> {
  const count = await deckCounter(client, deckId);
  const waits: (WaitDays | null)[] = [];
  for (let since = WINDOW_DAYS; since >= 1; since -= 1) {
    // oxlint-disable-next-line no-await-in-loop
    const [stillNew, introducedNotAdded, introduced] = await Promise.all([
      count(`-added:${since} is:new -is:suspended -is:buried`),
      count(`introduced:${since} -added:${since}`),
      count(`introduced:${since + WINDOW_DAYS} -introduced:${since}`),
    ]);
    const backlog = stillNew + introducedNotAdded;
    if (backlog === 0) waits.push(WaitDaysSchema.parse(0));
    else if (introduced === 0) waits.push(null);
    else waits.push(WaitDaysSchema.parse(backlog / (introduced / WINDOW_DAYS)));
  }
  return waits;
}

const WAIT_TREND_STALE_MS = 60 * 60_000;

export function useWaitTrend(connection: AnkiConnection, deckId: DeckId, enabled: boolean) {
  const client = createAnkiClient(connection);
  return useQuery({
    queryKey: ["anki", connection.address, "waitTrend", deckId],
    queryFn: () => loadWaitTrend(client, deckId),
    staleTime: WAIT_TREND_STALE_MS,
    enabled,
    retry: false,
  });
}

export function useDecksStats(
  connection: AnkiConnection,
  deckIds: readonly DeckId[],
  enabled: boolean,
) {
  const client = createAnkiClient(connection);
  return useQueries({
    queries: deckIds.map((deckId) => {
      const queryKey = ["anki", connection.address, "deckStats", deckId];
      return {
        queryKey,
        queryFn: ({ client: queryClient }: { client: QueryClient }) =>
          loadDeckStats(client, deckId, queryClient.getQueryData<DeckStats>(queryKey) ?? null),
        refetchInterval: REFRESH_INTERVAL_MS,
        staleTime: REFRESH_INTERVAL_MS,
        enabled,
        retry: false,
      };
    }),
  });
}

export function useDeckNames(connection: AnkiConnection, enabled: boolean) {
  const client = createAnkiClient(connection);
  return useQuery({
    queryKey: ["anki", connection.address, "deckNames"],
    queryFn: async (): Promise<ReadonlyMap<DeckId, DeckName>> =>
      new Map((await client.listDecks()).map(({ id, name }) => [id, name])),
    staleTime: REFRESH_INTERVAL_MS,
    enabled,
    retry: false,
  });
}
