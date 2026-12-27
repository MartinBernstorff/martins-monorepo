import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { debugLog, DebugMessageSchema } from "@/shared/lib/debug-log";
import { reportError } from "@/shared/lib/error-reporting";
import { durationSince, DurationMsSchema, epochNow, type EpochMs } from "@/shared/lib/time";
import {
  CardCountSchema,
  createAnkiClient,
  ElapsedMsSchema,
  FetchLimitSchema,
  isBlockingFailure,
  isRpcError,
  NewPerDaySchema,
  rpcErrorType,
  readSettings,
  updateSettings,
  type AnkiClient,
  type AnkiConnection,
  type CardCount,
  type CardId,
  type DeckId,
  type DeckTargets,
  type ElapsedMs,
  type NewMix,
  type Predictions,
  type PresetId,
  type PresetSettings,
  type QueueKind,
  type Turn,
  type Rating,
  type UndoLabel,
  type UndoResult,
  UndoLabelSchema,
} from "@/shared/api";
import { cardDocuments, type CardDocuments } from "../lib/card-document";
import { obsidianUrlIn, type ObsidianUrl } from "../lib/obsidian-link";
import {
  EMPTY_TALLY,
  nextCategory,
  stepRatio,
  withAnswer,
  withoutAnswer,
  type Category,
  type MixRatio,
  type SessionTally,
} from "./review-mix";

export type ReviewAction = { kind: "answer"; rating: Rating } | { kind: "suspend" };

export type QueueCounts = { new: CardCount; learning: CardCount; review: CardCount };

export type ReviewCard = {
  cardId: CardId;
  deckId: DeckId;
  queue: QueueKind;
  documents: CardDocuments;
  obsidianUrl: ObsidianUrl | null;
  predictions: Predictions;
  first: Category | null;
};

export type ReviewStep = { counts: QueueCounts; card: ReviewCard | null };

export type SessionPlan = { turns: readonly Turn[] };

const DeckTurnSchema = z.number().int().nonnegative().brand<"DeckTurn">();
type DeckTurn = z.infer<typeof DeckTurnSchema>;

const CardCountInTurnSchema = z.number().int().nonnegative().brand<"CardCountInTurn">();
type CardCountInTurn = z.infer<typeof CardCountInTurnSchema>;

type Rotation = { turn: DeckTurn; inTurn: CardCountInTurn };

const FIRST_TURN: Rotation = {
  turn: DeckTurnSchema.parse(0),
  inTurn: CardCountInTurnSchema.parse(0),
};

const FailureNoticeSchema = z.string().min(1).brand<"FailureNotice">();
export type FailureNotice = z.infer<typeof FailureNoticeSchema>;

const QUEUE_DEPTH = FetchLimitSchema.parse(50);
const PREPARE_DEPTH = 3;
const ALTERNATE_DEPTH = 2;

const SESSION_IDLE_TIMEOUT = DurationMsSchema.parse(30 * 60_000);

const MIX_FOR: Record<Category, NewMix> = { new: "beforeReviews", review: "afterReviews" };

const SESSION_PRESET_SETTINGS = {
  newPerDay: NewPerDaySchema.parse(9999),
  newGatherOrder: "randomCards",
  newSortOrder: "randomCard",
} satisfies Partial<PresetSettings>;

const SESSION_UNDO_LABELS: ReadonlySet<UndoLabel> = new Set([
  UndoLabelSchema.parse("Deck Options"),
  UndoLabelSchema.parse("Select Deck"),
]);
const MAX_UNDO_STEPS = 10;

export type MixTarget = { ratio: MixRatio; targets: DeckTargets };

const UNDO_DEPTH = 10;

type QueuedCard = { cardId: CardId; queue: QueueKind; deckId: DeckId };

type LinedUpCard = QueuedCard & { first: Category | null };

type ListedCards = { cards: readonly QueuedCard[]; fetchedFrom: EpochMs };

type QueueSnapshot = {
  counts: QueueCounts;
  listed: ListedCards;
  intraday: ListedCards;
  new: ListedCards;
  review: ListedCards;
  steered: boolean;
};

type Steering = { presetOf: Map<DeckId, PresetId | null>; first: Map<PresetId, Category> };

type Selection = { deckId: DeckId | null };

function firstFor(steering: Steering, deckId: DeckId): Category | null {
  const presetId = steering.presetOf.get(deckId) ?? null;
  return presetId === null ? null : (steering.first.get(presetId) ?? null);
}

type PreparedCard = Pick<ReviewCard, "documents" | "obsidianUrl" | "predictions">;

async function loadQueue(
  client: AnkiClient,
  deckId: DeckId,
  previous: QueueSnapshot,
  steering: Steering,
  selection: Selection,
): Promise<QueueSnapshot> {
  await selectForReading(client, deckId, selection);
  return readQueue(client, deckId, previous, previous.steered, steering);
}

async function selectForReading(
  client: AnkiClient,
  deckId: DeckId,
  selection: Selection,
): Promise<void> {
  try {
    selection.deckId = null;
    await client.selectDeck({ id: deckId });
    selection.deckId = deckId;
  } catch (error) {
    if (isRpcError(error, "notFound") && readSettings().defaultDeckId === deckId) {
      updateSettings({ defaultDeckId: null });
    }
    throw error;
  }
}

async function setUpPreset(
  client: AnkiClient,
  deckId: DeckId,
  steering: Steering,
  category: Category,
): Promise<PresetId | null> {
  const { presetId } = await client.getDeck(deckId);
  steering.presetOf.set(deckId, presetId);
  if (presetId === null) return null;
  steering.first.delete(presetId);
  await client.updatePreset(presetId, { ...SESSION_PRESET_SETTINGS, newMix: MIX_FOR[category] });
  steering.first.set(presetId, category);
  return presetId;
}

async function startDeck(
  client: AnkiClient,
  deckId: DeckId,
  steering: Steering,
  selection: Selection,
  category: Category,
  showFirstCard: (firstRead: QueueSnapshot) => Promise<void>,
): Promise<QueueSnapshot> {
  const [presetId] = await Promise.all([
    setUpPreset(client, deckId, steering, category),
    selectForReading(client, deckId, selection),
  ]);
  const firstRead = await readQueue(client, deckId, null, presetId !== null, steering);
  if (presetId === null) return firstRead;
  await showFirstCard(firstRead);
  await steerTo(client, steering, deckId, otherCategory(category));
  return readQueue(client, deckId, firstRead, true, steering);
}

async function readQueue(
  client: AnkiClient,
  deckId: DeckId,
  previous: QueueSnapshot | null,
  steered: boolean,
  steering: Steering,
): Promise<QueueSnapshot> {
  const fetchedFrom = epochNow();
  const first = firstFor(steering, deckId);
  const queue = await client.getQueue(QUEUE_DEPTH);
  const firstCategory = firstFor(steering, deckId) === first ? first : null;
  trace(`queue read (${deckId}): ${queue.cards.map(({ cardId }) => cardId).join(", ") || "empty"}`);
  const cards = queue.cards.map(({ cardId, queue: kind }) => ({ cardId, queue: kind, deckId }));
  const counts = { new: queue.newCount, learning: queue.learningCount, review: queue.reviewCount };
  const firstNotLearning = cards.findIndex(({ queue: kind }) => kind !== "learning");
  const learning = firstNotLearning === -1 ? cards : cards.slice(0, firstNotLearning);
  const atFront = new Set(learning.map(({ cardId }) => cardId));
  const intraday =
    firstCategory === "new" || previous === null
      ? learning
      : previous.intraday.cards.filter(({ cardId }) => atFront.has(cardId));
  const categoryCards = (category: Category): ListedCards => {
    const listed = cards.filter(({ queue: kind }) =>
      category === "new" ? kind === "new" : kind !== "new",
    );
    const reached = listed.some(({ queue: kind }) => kind === category);
    if (reached || counts[category] === 0 || previous === null) {
      return { cards: listed, fetchedFrom };
    }
    return previous[category];
  };
  return {
    counts,
    listed: { cards, fetchedFrom },
    intraday: { cards: intraday, fetchedFrom },
    new: categoryCards("new"),
    review: categoryCards("review"),
    steered,
  };
}

async function steerTo(
  client: AnkiClient,
  steering: Steering,
  deckId: DeckId,
  category: Category,
): Promise<void> {
  const presetId = steering.presetOf.get(deckId) ?? null;
  if (presetId === null || steering.first.get(presetId) === category) return;
  steering.first.delete(presetId);
  await client.updatePreset(presetId, { newMix: MIX_FOR[category] });
  steering.first.set(presetId, category);
}

function otherCategory(category: Category): Category {
  return category === "new" ? "review" : "new";
}

function linedUp(queued: QueuedCard, first: Category | null): LinedUpCard {
  return { ...queued, first };
}

function inOwnCategory(queued: QueuedCard): LinedUpCard {
  return linedUp(queued, queued.queue === "learning" ? null : queued.queue);
}

function lineUp(
  snapshot: QueueSnapshot,
  category: Category | null,
  isAvailable: (queued: QueuedCard, listed: ListedCards) => boolean,
): { lineup: readonly LinedUpCard[]; alternate: readonly LinedUpCard[] } {
  const available = (listed: ListedCards) =>
    listed.cards.filter((queued) => isAvailable(queued, listed));
  const inAnkiOrder = available(snapshot.listed).map((queued) => inOwnCategory(queued));
  if (category === null || !snapshot.steered) return { lineup: inAnkiOrder, alternate: [] };
  const other = otherCategory(category);
  const withFirst = (shown: Category): readonly LinedUpCard[] =>
    [...(shown === "new" ? available(snapshot.intraday) : []), ...available(snapshot[shown])].map(
      (queued) => linedUp(queued, shown),
    );
  const hasCards = (shown: Category) =>
    available(snapshot[shown]).some(({ queue: kind }) =>
      shown === "new" ? kind === "new" : kind !== "new",
    );
  if (hasCards(category)) {
    return { lineup: withFirst(category), alternate: withFirst(other) };
  }
  if (hasCards(other)) return { lineup: withFirst(other), alternate: [] };
  return { lineup: inAnkiOrder, alternate: [] };
}

async function prepareCard(client: AnkiClient, cardId: CardId): Promise<PreparedCard> {
  const { rendered, predictions } = await client.loadCard(cardId);
  const documents = await cardDocuments(client, rendered);
  return {
    documents,
    obsidianUrl: obsidianUrlIn(rendered.questionHtml),
    predictions,
  };
}

class QueueChangedError extends Error {
  constructor() {
    super("Anki's next card changed, so this answer was not saved.");
    this.name = "QueueChangedError";
  }
}

async function performReviewAction(
  client: AnkiClient,
  steering: Steering,
  selection: Selection,
  card: ReviewCard,
  action: ReviewAction,
  elapsedMs: ElapsedMs,
): Promise<void> {
  if (action.kind === "suspend") {
    await client.suspendCard(card.cardId);
    return;
  }
  if (card.first !== null) await steerTo(client, steering, card.deckId, card.first);
  if (selection.deckId !== card.deckId) {
    selection.deckId = null;
    await client.selectDeck({ id: card.deckId });
    selection.deckId = card.deckId;
  }
  const { cards } = await client.getQueue(QUEUE_DEPTH);
  if (cards[0]?.cardId !== card.cardId) throw new QueueChangedError();
  await client.answerCard({
    predictions: card.predictions,
    rating: action.rating,
    elapsedMs,
  });
}

async function undoAction(client: AnkiClient): Promise<UndoResult> {
  for (let step = 1; ; step += 1) {
    // oxlint-disable-next-line no-await-in-loop
    const result = await client.undo();
    if (!SESSION_UNDO_LABELS.has(result.label) || step >= MAX_UNDO_STEPS) return result;
  }
}

function elapsedSince(shownAt: EpochMs): ElapsedMs {
  return ElapsedMsSchema.parse(durationSince(shownAt));
}

function throwIfBlocking(error: Error): boolean {
  return isBlockingFailure(error);
}

function notice(error: Error): FailureNotice {
  return FailureNoticeSchema.parse(error.message || "Something went wrong.");
}

function actionFailureNotice(error: Error): FailureNotice {
  if (error instanceof QueueChangedError) return notice(error);
  return isRpcError(error, "conflict")
    ? FailureNoticeSchema.parse(
        "The card changed in Anki (e.g. reviewed on your Mac), so this answer was not saved.",
      )
    : notice(error);
}

function undoFailureNotice(error: Error): FailureNotice {
  switch (rpcErrorType(error)) {
    case "editorConflict":
      return FailureNoticeSchema.parse(
        "Close the Browser and editor windows in Anki on your Mac, then undo again.",
      );
    case "invalidState":
      return FailureNoticeSchema.parse("Nothing to undo in Anki.");
    default:
      return notice(error);
  }
}

type ActedCards = ReadonlyMap<CardId, EpochMs | null>;

function isActedOnSince(acted: ActedCards, cardId: CardId, fetchedFrom: EpochMs): boolean {
  if (!acted.has(cardId)) return false;
  const finishedAt = acted.get(cardId) ?? null;
  return finishedAt === null || finishedAt > fetchedFrom;
}

function withActed(acted: ActedCards, cardId: CardId, finishedAt: EpochMs | null): ActedCards {
  return new Map(acted).set(cardId, finishedAt);
}

function withoutActed(acted: ActedCards, cardId: CardId): ActedCards {
  const next = new Map(acted);
  next.delete(cardId);
  return next;
}

type ActedEntry = { card: ReviewCard; saved: Promise<boolean>; counted: Category | null };

type RestoredCard = { card: ReviewCard; undoneAt: EpochMs | null };

function isShownAsRestored(restored: RestoredCard, snapshot: QueueSnapshot | null): boolean {
  if (restored.undoneAt === null) return true;
  return snapshot !== null && restored.undoneAt > snapshot.listed.fetchedFrom;
}

function countedCategory(card: ReviewCard, action: ReviewAction): Category | null {
  return action.kind === "answer" && card.queue !== "learning" ? card.queue : null;
}

function sameTargets(a: DeckTargets, b: DeckTargets): boolean {
  return a.goalDays === b.goalDays && a.againLow === b.againLow && a.againHigh === b.againHigh;
}

type DeckBalance = { tally: SessionTally; limited: MixTarget | null; category: Category | null };

const NEW_BALANCE: DeckBalance = { tally: EMPTY_TALLY, limited: null, category: null };

type Balances = ReadonlyMap<DeckId, DeckBalance>;

function withoutTallies(balances: Balances): Map<DeckId, DeckBalance> {
  return new Map(
    [...balances].map(([deckId, balance]) => [deckId, { ...balance, tally: EMPTY_TALLY }]),
  );
}

function lastAnswerIn(balances: Balances): EpochMs | null {
  return [...balances.values()].reduce<EpochMs | null>((latest, { tally }) => {
    const at = tally.lastAnswerAt;
    return at !== null && (latest === null || at > latest) ? at : latest;
  }, null);
}

function nextTurn(
  deckIds: readonly DeckId[],
  turn: DeckTurn,
  skipped: ReadonlySet<DeckId>,
): DeckTurn | null {
  for (let step = 1; step <= deckIds.length; step += 1) {
    const index = (turn + step) % deckIds.length;
    const deckId = deckIds[index];
    if (deckId !== undefined && !skipped.has(deckId)) return DeckTurnSchema.parse(index);
  }
  return null;
}

function sumCounts(counts: readonly QueueCounts[]): QueueCounts {
  const total = (kind: keyof QueueCounts) =>
    CardCountSchema.parse(counts.reduce((sum, item) => sum + item[kind], 0));
  return { new: total("new"), learning: total("learning"), review: total("review") };
}

const NO_ACTED_CARDS: ActedCards = new Map();
const NO_DECKS: ReadonlySet<DeckId> = new Set();

function trace(message: string): void {
  debugLog("review", DebugMessageSchema.parse(message));
}

export type ReviewDebugState = {
  queue: { status: string; fetchStatus: string; cards: readonly CardId[] | null };
  upcoming: readonly {
    cardId: CardId;
    status: string;
    fetchStatus: string;
    error: string | null;
  }[];
  acted: readonly { cardId: CardId; finishedAt: EpochMs | null }[];
  rotation: {
    turns: readonly Turn[];
    turn: DeckTurn;
    inTurn: CardCountInTurn;
    loaded: DeckId;
    finished: readonly DeckId[];
  };
  category: Category | null;
  ratio: MixRatio | null;
  tally: SessionTally;
  buffers: {
    intraday: readonly CardId[];
    new: readonly CardId[];
    review: readonly CardId[];
  } | null;
  shown: { cardId: CardId | null; at: EpochMs };
  undoable: readonly CardId[];
  restored: readonly { cardId: CardId; undoneAt: EpochMs | null }[];
  actionPending: boolean;
  undoPending: boolean;
};

export function useReviewSession({
  connection,
  plan,
  mixTargets,
  onFailure,
}: {
  connection: AnkiConnection;
  plan: SessionPlan;
  mixTargets: ReadonlyMap<DeckId, MixTarget | null>;
  onFailure: (failure: FailureNotice) => void;
}) {
  const client = createAnkiClient(connection);
  const queryClient = useQueryClient();
  const steering = useRef<Steering>({ presetOf: new Map(), first: new Map() });
  const selection = useRef<Selection>({ deckId: null });
  const snapshots = useRef<Map<DeckId, QueueSnapshot>>(new Map());
  const started = useRef<Promise<unknown>>(Promise.resolve());
  const { turns } = plan;
  const deckIds = turns.map(({ deckId }) => deckId);

  const [balances, setBalances] = useState<Balances>(new Map());
  const balanceOf = (deckId: DeckId): DeckBalance => balances.get(deckId) ?? NEW_BALANCE;
  const ratioOf = (deckId: DeckId): MixRatio | null => {
    const target = mixTargets.get(deckId) ?? null;
    if (target === null) return null;
    const { limited } = balanceOf(deckId);
    return limited !== null && sameTargets(limited.targets, target.targets)
      ? limited.ratio
      : target.ratio;
  };
  const uncount = (deckId: DeckId, counted: Category): void => {
    const ratio = ratioOf(deckId);
    setBalances((current) => {
      const balance = current.get(deckId) ?? NEW_BALANCE;
      const tally = withoutAnswer(balance.tally, counted);
      const category = ratio === null ? balance.category : nextCategory(tally, ratio);
      return new Map(current).set(deckId, { ...balance, tally, category });
    });
  };

  const [rotation, setRotation] = useState<Rotation>(FIRST_TURN);
  const firstDeck = deckIds[0];
  if (firstDeck === undefined) throw new Error("A review session needs a deck.");
  const turnDeck = deckIds[rotation.turn] ?? firstDeck;
  const turnLength = turns[rotation.turn]?.cardsPerTurn ?? null;
  const [loaded, setLoaded] = useState<DeckId>(turnDeck);
  const [finished, setFinished] = useState<ReadonlySet<DeckId>>(NO_DECKS);
  const [finishedCounts, setFinishedCounts] = useState<ReadonlyMap<DeckId, QueueCounts>>(new Map());

  const lastAnswerAt = lastAnswerIn(balances);
  useEffect(() => {
    if (lastAnswerAt === null) return;
    const timer = setTimeout(
      () => {
        setBalances(withoutTallies);
      },
      Math.max(SESSION_IDLE_TIMEOUT - durationSince(lastAnswerAt), 0),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [lastAnswerAt]);

  const [undoable, setUndoable] = useState<readonly ActedEntry[]>([]);
  const [acted, setActed] = useState<ActedCards>(NO_ACTED_CARDS);
  const [restored, setRestored] = useState<readonly RestoredCard[]>([]);

  const queueKey = ["anki", connection.address, "reviewQueue", loaded];
  const cardsKey = ["anki", connection.address, "reviewCard"];
  const cardQuery = (cardId: CardId) => ({
    queryKey: [...cardsKey, cardId],
    queryFn: () => prepareCard(client, cardId),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
  });
  const startLoaded = (): Promise<QueueSnapshot> => {
    const { tally, category: decided } = balanceOf(loaded);
    const ratio = ratioOf(loaded);
    const category = decided ?? (ratio === null ? "review" : nextCategory(tally, ratio));
    setBalances((current) => {
      const balance = current.get(loaded) ?? NEW_BALANCE;
      return new Map(current).set(loaded, { ...balance, category: balance.category ?? category });
    });
    const starting = startDeck(
      client,
      loaded,
      steering.current,
      selection.current,
      category,
      async (firstRead) => {
        queryClient.setQueryData<QueueSnapshot>(queueKey, firstRead);
        const [front] = lineUp(firstRead, category, () => true).lineup;
        if (front !== undefined) await queryClient.prefetchQuery(cardQuery(front.cardId));
      },
    );
    started.current = Promise.allSettled([starting]);
    return starting;
  };
  const queue = useQuery({
    queryKey: queueKey,
    queryFn: async () => {
      const previous = snapshots.current.get(loaded);
      const snapshot =
        previous === undefined
          ? await startLoaded()
          : await loadQueue(client, loaded, previous, steering.current, selection.current);
      snapshots.current.set(loaded, snapshot);
      return snapshot;
    },
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: false,
    retry: false,
    throwOnError: throwIfBlocking,
  });

  const loadedBalance = balanceOf(loaded);

  const moving = turnDeck !== loaded;
  const snapshot = queue.isError ? null : (queue.data ?? null);
  const shownRestored = restored
    .filter((entry) => isShownAsRestored(entry, snapshot))
    .map(({ card: restoredCard }) => restoredCard);
  const restoredIds = new Set(shownRestored.map(({ cardId }) => cardId));
  const { lineup, alternate } =
    snapshot === null || moving
      ? { lineup: [], alternate: [] }
      : lineUp(
          snapshot,
          loadedBalance.category,
          (queued, listed) =>
            !restoredIds.has(queued.cardId) &&
            !isActedOnSince(acted, queued.cardId, listed.fetchedFrom),
        );
  const upcoming = [
    ...new Map(
      [...lineup.slice(0, PREPARE_DEPTH), ...alternate.slice(0, ALTERNATE_DEPTH)].map((queued) => [
        queued.cardId,
        queued,
      ]),
    ).values(),
  ];

  const prepared = useQueries({
    queries: upcoming.map((queued) => ({
      ...cardQuery(queued.cardId),
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      throwOnError: throwIfBlocking,
    })),
  });

  const pending = [...acted.values()].some((finishedAt) => finishedAt === null);
  const preparedById = new Map(
    upcoming.map((queued, index) => [queued.cardId, prepared[index]] as const),
  );
  const ahead: readonly (ReviewCard | null)[] = [
    ...shownRestored,
    ...lineup.map((queued) => {
      const data = preparedById.get(queued.cardId)?.data;
      return data === undefined ? null : { ...queued, ...data };
    }),
  ];
  const card = ahead[0] ?? null;
  const next = card === null ? null : (ahead[1] ?? null);

  const [shown, setShown] = useState<{ cardId: CardId | null; at: EpochMs }>(() => ({
    cardId: null,
    at: epochNow(),
  }));
  if (shown.cardId !== (card?.cardId ?? null)) {
    trace(`shown: ${card?.cardId ?? "no card"} (was ${shown.cardId ?? "no card"})`);
    setShown({ cardId: card?.cardId ?? null, at: epochNow() });
  }

  const finish = (cardId: CardId, failed: boolean): Promise<void> => {
    trace(`finished ${cardId}; reading the queue`);
    const cardKey = [...cardsKey, cardId];
    if (failed) void queryClient.invalidateQueries({ queryKey: cardKey, exact: true });
    else queryClient.removeQueries({ queryKey: cardKey, exact: true });
    setActed((current) => withActed(current, cardId, epochNow()));
    return queryClient.refetchQueries({ queryKey: queueKey, exact: true });
  };

  const scope = { id: `review ${connection.address}` };

  const action = useMutation({
    scope,
    mutationFn: async ({
      card: target,
      reviewAction,
      elapsedMs,
    }: {
      card: ReviewCard;
      reviewAction: ReviewAction;
      elapsedMs: ElapsedMs;
    }) => {
      await started.current;
      await performReviewAction(
        client,
        steering.current,
        selection.current,
        target,
        reviewAction,
        elapsedMs,
      );
    },
    throwOnError: throwIfBlocking,
    onSuccess: (_result, { card: target, reviewAction }) => {
      trace(`${reviewAction.kind} ${target.cardId} saved`);
    },
    onError: (error, { card: target, reviewAction }) => {
      trace(`${reviewAction.kind} ${target.cardId} failed: ${error.message}`);
      steering.current.first.clear();
      selection.current.deckId = null;
      const counted = countedCategory(target, reviewAction);
      setUndoable((entries) => entries.filter((entry) => entry.card !== target));
      setRestored((current) => [
        { card: target, undoneAt: epochNow() },
        ...current.filter((other) => other.card.cardId !== target.cardId),
      ]);
      if (counted !== null) uncount(target.deckId, counted);
      if (isBlockingFailure(error)) return;
      reportError(error);
      onFailure(actionFailureNotice(error));
    },
    onSettled: (_result, error, { card: target }) => finish(target.cardId, error !== null),
  });

  const undo = useMutation({
    scope,
    mutationFn: async (entry: ActedEntry): Promise<UndoResult | null> => {
      if (!(await entry.saved)) return null;
      await started.current;
      try {
        return await undoAction(client);
      } finally {
        steering.current.first.clear();
        selection.current.deckId = null;
      }
    },
    throwOnError: throwIfBlocking,
    onSuccess: (result, entry) => {
      if (result === null) {
        trace(`undo of ${entry.card.cardId} skipped: its action failed`);
        return;
      }
      const { label } = result;
      trace(`undo saved: ${label}`);
      const { cardId, documents, obsidianUrl, predictions } = entry.card;
      queryClient.setQueryData<PreparedCard>([...cardsKey, cardId], {
        documents,
        obsidianUrl,
        predictions,
      });
      toast.success(label === "" ? "Undone in Anki." : `Undid ${label} in Anki.`);
    },
    onError: (error, entry) => {
      trace(`undo failed: ${error.message}`);
      setUndoable((entries) =>
        isRpcError(error, "invalidState") ? [] : [...entries, entry].slice(-UNDO_DEPTH),
      );
      if (isBlockingFailure(error)) return;
      reportError(error);
      onFailure(undoFailureNotice(error));
    },
    onSettled: (_result, _error, entry) => {
      trace(`undo of ${entry.card.cardId} settled; reading the queue`);
      const undoneAt = epochNow();
      setRestored((current) =>
        current.map((restoredCard) =>
          restoredCard.card.cardId === entry.card.cardId
            ? { ...restoredCard, undoneAt }
            : restoredCard,
        ),
      );
      return queryClient.refetchQueries({ queryKey: queueKey, exact: true });
    },
  });

  const busy = pending || queue.isFetching || action.isPending || undo.isPending;
  if (moving && !busy) {
    trace(`turn: ${loaded} → ${turnDeck}`);
    setLoaded(turnDeck);
  }

  const deckEmpty = !moving && snapshot !== null && ahead.length === 0 && !busy;
  if (deckEmpty && snapshot !== null && !finished.has(loaded)) {
    const nextFinished = new Set(finished).add(loaded);
    trace(`nothing due in ${loaded}`);
    setFinished(nextFinished);
    setFinishedCounts((current) => new Map(current).set(loaded, snapshot.counts));
    const turn = nextTurn(deckIds, rotation.turn, nextFinished);
    if (turn !== null) setRotation({ turn, inTurn: CardCountInTurnSchema.parse(0) });
  }
  const done = deckEmpty && deckIds.every((deckId) => finished.has(deckId));
  const doneCounts = sumCounts(
    deckIds.flatMap((deckId) => {
      const counts = finishedCounts.get(deckId);
      return counts === undefined ? [] : [counts];
    }),
  );

  const firstQueued = lineup[0];
  const firstError =
    firstQueued === undefined ? null : (preparedById.get(firstQueued.cardId)?.error ?? null);
  const error = queue.error ?? (card === null ? firstError : null);
  const currentDeck = card?.deckId ?? loaded;
  const currentBalance = balanceOf(currentDeck);

  const debug: ReviewDebugState = {
    queue: {
      status: queue.status,
      fetchStatus: queue.fetchStatus,
      cards: queue.data?.listed.cards.map(({ cardId }) => cardId) ?? null,
    },
    rotation: {
      turns,
      turn: rotation.turn,
      inTurn: rotation.inTurn,
      loaded,
      finished: [...finished],
    },
    category: currentBalance.category,
    ratio: ratioOf(currentDeck),
    tally: currentBalance.tally,
    buffers:
      queue.data === undefined
        ? null
        : {
            intraday: queue.data.intraday.cards.map(({ cardId }) => cardId),
            new: queue.data.new.cards.map(({ cardId }) => cardId),
            review: queue.data.review.cards.map(({ cardId }) => cardId),
          },
    upcoming: upcoming.map(({ cardId }, index) => {
      const result = prepared[index];
      return {
        cardId,
        status: result?.status ?? "missing",
        fetchStatus: result?.fetchStatus ?? "missing",
        error: result?.error?.message ?? null,
      };
    }),
    acted: [...acted].map(([cardId, finishedAt]) => ({ cardId, finishedAt })),
    shown,
    undoable: undoable.map((entry) => entry.card.cardId),
    restored: restored.map((entry) => ({ cardId: entry.card.cardId, undoneAt: entry.undoneAt })),
    actionPending: action.isPending,
    undoPending: undo.isPending,
  };

  return {
    debug,
    step: done ? { counts: doneCounts, card: null } : null,
    card,
    next,
    previous: undoable.at(-1)?.card ?? null,
    shownAt: shown.at,
    deckId: currentDeck,
    tally: currentBalance.tally,
    tallies: new Map(deckIds.map((deckId) => [deckId, balanceOf(deckId).tally])),
    ratios: new Map(deckIds.map((deckId) => [deckId, ratioOf(deckId)])),
    ratio: ratioOf(currentDeck),
    error,
    act: (reviewAction: ReviewAction): void => {
      if (card === null) return;
      trace(
        `act: ${reviewAction.kind === "answer" ? reviewAction.rating : "suspend"} ${card.cardId}`,
      );
      setActed((current) => withActed(current, card.cardId, null));
      setRestored((current) => current.filter((entry) => entry.card.cardId !== card.cardId));
      const saved = action
        .mutateAsync({ card, reviewAction, elapsedMs: elapsedSince(shown.at) })
        .then(
          () => true,
          () => false,
        );
      const counted = countedCategory(card, reviewAction);
      setUndoable((entries) => [...entries, { card, saved, counted }].slice(-UNDO_DEPTH));

      const inTurn = rotation.inTurn + 1;
      if (turnLength === null || inTurn >= turnLength) {
        setFinished(NO_DECKS);
        const turn = nextTurn(deckIds, rotation.turn, NO_DECKS) ?? rotation.turn;
        setRotation({ turn, inTurn: CardCountInTurnSchema.parse(0) });
      } else {
        setRotation({ ...rotation, inTurn: CardCountInTurnSchema.parse(inTurn) });
      }

      const now = epochNow();
      const idle = lastAnswerAt !== null && durationSince(lastAnswerAt) > SESSION_IDLE_TIMEOUT;
      const { deckId } = card;
      const balance = balanceOf(deckId);
      const base = idle ? EMPTY_TALLY : balance.tally;
      const tally = counted === null ? base : withAnswer(base, counted, now);
      const target = mixTargets.get(deckId) ?? null;
      const ratio = ratioOf(deckId);
      let steered: Partial<DeckBalance> = {};
      if (target !== null && ratio !== null) {
        const nextRatio = counted === null ? ratio : stepRatio(ratio, target.ratio);
        steered = {
          limited: { ratio: nextRatio, targets: target.targets },
          category: nextCategory(tally, nextRatio),
        };
      }
      setBalances((current) => {
        const updated = idle ? withoutTallies(current) : new Map(current);
        return updated.set(deckId, { ...(current.get(deckId) ?? NEW_BALANCE), tally, ...steered });
      });
    },
    canUndo: undoable.length > 0,
    undo: (): void => {
      const entry = undoable.at(-1);
      if (entry === undefined) return;
      const { cardId } = entry.card;
      trace(`undo ${cardId}`);
      setUndoable((entries) => entries.filter((other) => other !== entry));
      setActed((current) => withoutActed(current, cardId));
      if (entry.counted !== null) uncount(entry.card.deckId, entry.counted);
      setRestored((current) => [
        { card: entry.card, undoneAt: null },
        ...current.filter(
          (other) => other.card.cardId !== cardId && isShownAsRestored(other, snapshot),
        ),
      ]);
      undo.mutate(entry);
    },
    retry: (): void => {
      trace("reload");
      queryClient.removeQueries({ queryKey: cardsKey });
      setFinished(NO_DECKS);
      void queue.refetch();
    },
  };
}

export type ReviewSession = ReturnType<typeof useReviewSession>;
