import { Navigate, useNavigate } from "@tanstack/react-router";
import { Bug, ChartColumn, RefreshCw, RotateCw, Settings } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { toast } from "sonner";
import { requestSync, useSyncStatus, useSyncWhenSessionEnds } from "@/features/collection-sync";
import {
  connectionFrom,
  DEFAULT_CARDS_PER_TURN,
  deckTargetsIn,
  saveMix,
  useSettings,
  type AnkiConnection,
  type CardId,
  type CardsPerTurn,
  type DeckId,
  type DeckName,
  type Mix,
  type MixId,
  type Settings as AppSettings,
  type Turn,
} from "@/shared/api";
import type { EpochMs } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { shortName } from "../lib/short-name";
import { mixInputs, useDeckNames, useDecksStats, useWaitTrend } from "../model/deck-stats";
import { targetRatio } from "../model/review-mix";
import {
  useReviewSession,
  type FailureNotice,
  type MixTarget,
  type ReviewCard,
  type ReviewSession,
  type ReviewStep,
  type SessionPlan,
} from "../model/review-session";
import { AnswerBar } from "./AnswerBar";
import { CardActions } from "./CardActions";
import { CardView } from "./CardView";
import type { SheetDeck } from "./MixOverview";
import { SwipeCard } from "./SwipeCard";

const DebugPane = lazy(async () => ({ default: (await import("./DebugPane")).DebugPane }));
const StatsSheet = lazy(async () => ({ default: (await import("./StatsSheet")).StatsSheet }));

export type ReviewRequest = {
  deck?: DeckId | undefined;
  mix?: MixId | undefined;
  decks?: DeckId[] | undefined;
  turns?: CardsPerTurn[] | undefined;
};

type PagePlan = SessionPlan & {
  source: { kind: "deck" } | { kind: "mix"; mix: Mix } | { kind: "decks" };
};

function singleDeck(deckId: DeckId): PagePlan {
  return { turns: [{ deckId, cardsPerTurn: DEFAULT_CARDS_PER_TURN }], source: { kind: "deck" } };
}

function mixPlan(settings: AppSettings, mixId: MixId): PagePlan | null {
  const mix = settings.mixes.find(({ id }) => id === mixId);
  return mix === undefined ? null : { turns: mix.turns, source: { kind: "mix", mix } };
}

function planFor(request: ReviewRequest, settings: AppSettings): PagePlan | null {
  if (request.decks !== undefined) {
    const { turns } = request;
    return {
      turns: request.decks.map((deckId, index) => ({
        deckId,
        cardsPerTurn: turns?.[index] ?? DEFAULT_CARDS_PER_TURN,
      })),
      source: { kind: "decks" },
    };
  }
  if (request.mix !== undefined) return mixPlan(settings, request.mix);
  if (request.deck !== undefined) return singleDeck(request.deck);
  if (settings.defaultMixId !== null) {
    const plan = mixPlan(settings, settings.defaultMixId);
    if (plan !== null) return plan;
  }
  return settings.defaultDeckId === null ? null : singleDeck(settings.defaultDeckId);
}

function activeLabel(
  { source, turns }: PagePlan,
  names: ReadonlyMap<DeckId, DeckName> | undefined,
) {
  if (source.kind === "mix") return source.mix.name;
  if (names === undefined) return null;
  return turns
    .map(({ deckId }) => {
      const name = names.get(deckId);
      return name === undefined ? "Missing deck" : shortName(name);
    })
    .join(" + ");
}

export function ReviewPage({ request }: { request: ReviewRequest }) {
  const settings = useSettings();
  const connection = connectionFrom(settings);
  const plan = planFor(request, settings);
  if (connection === null) return <Navigate to="/settings" replace />;
  if (plan === null) return <Navigate to="/decks" replace />;
  return (
    <Review
      key={`${connection.address} ${plan.turns.map(({ deckId }) => deckId).join(",")}`}
      connection={connection}
      plan={plan}
    />
  );
}

function Review({ connection, plan }: { connection: AnkiConnection; plan: PagePlan }) {
  const [debugOpen, setDebugOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const debugMounted = useOpenedOnce(debugOpen);
  const statsMounted = useOpenedOnce(statsOpen);
  const [startupDone, setStartupDone] = useState(false);
  const statsWanted = startupDone || statsOpen;
  const [statsDeckId, setStatsDeckId] = useState<DeckId | null>(null);
  const settings = useSettings();
  const navigate = useNavigate();
  const deckIds = plan.turns.map(({ deckId }) => deckId);
  const stats = useDecksStats(connection, deckIds, statsWanted);
  const names = useDeckNames(connection, statsWanted);
  const decks = plan.turns.map((turn, index) => ({
    ...turn,
    targets: deckTargetsIn(settings, turn.deckId),
    stats: stats[index],
  }));
  const mixTargets = new Map<DeckId, MixTarget | null>(
    decks.map(({ deckId, targets, stats: deckStats }) => [
      deckId,
      deckStats?.data === undefined
        ? null
        : { ratio: targetRatio(mixInputs(deckStats.data), targets), targets },
    ]),
  );
  const session = useReviewSession({
    connection,
    plan,
    mixTargets,
    onFailure: (failure) => {
      showFailure(failure, () => {
        setDebugOpen(true);
      });
    },
  });
  const several = decks.length > 1;
  const detailDeckId = several ? statsDeckId : (deckIds[0] ?? null);
  const waitTrend = useWaitTrend(
    connection,
    detailDeckId ?? session.deckId,
    statsOpen && detailDeckId !== null,
  );
  useSyncWhenSessionEnds(connection, session.step === null ? "reviewing" : "finished");
  const syncing = useSyncStatus().state === "syncing";
  const syncThenReload = async (): Promise<void> => {
    const result = await requestSync(connection, "userRequested");
    if (result === "synced") session.retry();
  };
  const { card } = session;
  if (!startupDone && (card !== null || session.step !== null)) setStartupDone(true);

  const { source } = plan;
  const label = activeLabel(plan, names.data);
  const changeTurn = (deckId: DeckId, cardsPerTurn: CardsPerTurn): void => {
    const turns: Turn[] = plan.turns.map((turn) =>
      turn.deckId === deckId ? { ...turn, cardsPerTurn } : turn,
    );
    if (source.kind === "mix") saveMix({ ...source.mix, turns });
    else {
      void navigate({
        to: "/",
        search: { decks: deckIds, turns: turns.map((turn) => turn.cardsPerTurn) },
        replace: true,
      });
    }
  };

  const sheetDecks: SheetDeck[] = decks.map(
    ({ deckId, cardsPerTurn, targets, stats: deckStats }) => ({
      deckId,
      name: names.data?.get(deckId) ?? null,
      cardsPerTurn,
      targets,
      stats: deckStats?.data ?? null,
      statsError: deckStats?.error ?? null,
      tally: session.tallies.get(deckId) ?? null,
      ratio: session.ratios.get(deckId) ?? null,
    }),
  );

  return (
    <div className="fixed inset-0 overflow-hidden overscroll-none">
      <main className="mx-auto flex h-full max-w-2xl flex-col gap-4 px-4 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <header className="flex h-12 shrink-0 touch-none items-center gap-2">
          <h1
            className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight font-medium wrap-anywhere"
            title={label ?? undefined}
          >
            {label}
          </h1>
          <HotkeyButton
            hotkey="T"
            variant="ghost"
            size="sm"
            aria-label="Stats"
            onClick={() => {
              setStatsDeckId(null);
              setStatsOpen(true);
            }}
          >
            <ChartColumn aria-hidden />
          </HotkeyButton>
          <HotkeyButton
            hotkey="I"
            variant="ghost"
            size="sm"
            aria-label="Debug"
            onClick={() => {
              setDebugOpen(true);
            }}
          >
            <Bug aria-hidden />
          </HotkeyButton>
          <HotkeyButton
            hotkey="Shift+R"
            variant="ghost"
            size="sm"
            aria-label={syncing ? "Syncing with AnkiWeb" : "Sync with AnkiWeb"}
            aria-busy={syncing}
            disabled={syncing}
            onClick={() => {
              void syncThenReload();
            }}
          >
            <RefreshCw aria-hidden className={cn(syncing && "animate-spin")} />
          </HotkeyButton>
          <HotkeyButton
            hotkey="Shift+D"
            variant="ghost"
            size="sm"
            onClick={() => void navigate({ to: "/decks" })}
          >
            Decks
          </HotkeyButton>
          <HotkeyButton
            hotkey=","
            variant="ghost"
            size="sm"
            aria-label="Settings"
            onClick={() => void navigate({ to: "/settings" })}
          >
            <Settings aria-hidden />
          </HotkeyButton>
        </header>

        {card === null ? (
          <>
            <section className="relative min-h-0 flex-1 touch-none" aria-label="Card">
              <Placeholder session={session} plan={plan} />
            </section>
            <Footer card={null} revealed={false} disabled onReveal={noop} session={session} />
          </>
        ) : (
          <CardSession card={card} session={session} />
        )}
      </main>
      <Suspense fallback={null}>
        {debugMounted && (
          <DebugPane open={debugOpen} onOpenChange={setDebugOpen} session={session} />
        )}
      </Suspense>
      <Suspense fallback={null}>
        {statsMounted && (
          <StatsSheet
            open={statsOpen}
            onOpenChange={setStatsOpen}
            decks={sheetDecks}
            currentDeckId={session.deckId}
            detailDeckId={detailDeckId}
            onDetailDeckChange={setStatsDeckId}
            onTurnChange={several ? changeTurn : null}
            savedTo={source.kind === "mix" ? source.mix.name : null}
            waitTrend={waitTrend.data ?? null}
          />
        )}
      </Suspense>
    </div>
  );
}

function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened;
}

function showFailure(failure: FailureNotice, openLog: () => void): void {
  const id = toast.error(
    <button
      type="button"
      className="text-left after:absolute after:inset-0 after:content-['']"
      onClick={() => {
        toast.dismiss(id);
        openLog();
      }}
    >
      {failure}
    </button>,
    { description: "Tap to open the log." },
  );
}

function noop(): void {}

function CardSession({ card, session }: { card: ReviewCard; session: ReviewSession }) {
  const [revealedAt, setRevealedAt] = useState<EpochMs | null>(null);
  const revealed = revealedAt === session.shownAt;
  const reveal = (): void => {
    setRevealedAt(session.shownAt);
  };
  const stacked = new Map<CardId, ReviewCard>();
  for (const kept of [session.previous, session.next, card]) {
    if (kept !== null) stacked.set(kept.cardId, kept);
  }
  const stack = [...stacked.values()].toSorted((a, b) => (a.cardId < b.cardId ? -1 : 1));
  return (
    <>
      <section className="relative min-h-0 flex-1 touch-none" aria-label="Card">
        {stack.map((kept) => {
          const current = kept.cardId === card.cardId;
          return (
            <div
              key={kept.cardId}
              className={cn("absolute inset-0", !current && "invisible")}
              inert={!current}
            >
              <SwipeCard
                predictions={kept.predictions}
                shownAt={current ? session.shownAt : null}
                enabled={current && revealed}
                onAct={session.act}
              >
                <CardView card={kept} revealed={current && revealed} onReveal={reveal} />
              </SwipeCard>
            </div>
          );
        })}
      </section>
      <Footer
        card={card}
        revealed={revealed}
        disabled={false}
        onReveal={reveal}
        session={session}
      />
    </>
  );
}

function Footer({
  card,
  revealed,
  disabled,
  onReveal,
  session,
}: {
  card: ReviewCard | null;
  revealed: boolean;
  disabled: boolean;
  onReveal: () => void;
  session: ReviewSession;
}) {
  return (
    <footer className="shrink-0 touch-none">
      <AnswerBar
        predictions={card?.predictions ?? null}
        revealed={revealed}
        disabled={disabled}
        onReveal={onReveal}
        onAnswer={(rating) => {
          session.act({ kind: "answer", rating });
        }}
      />
      <CardActions
        hasCard={card !== null}
        obsidianUrl={card?.obsidianUrl ?? null}
        disabled={disabled}
        canUndo={session.canUndo}
        onSuspend={() => {
          session.act({ kind: "suspend" });
        }}
        onUndo={session.undo}
      />
    </footer>
  );
}

function Placeholder({ session, plan }: { session: ReviewSession; plan: SessionPlan }) {
  if (session.error) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed p-8 text-center">
        <p className="text-sm text-destructive">{session.error.message}</p>
        <HotkeyButton hotkey="R" variant="outline" onClick={session.retry}>
          <RotateCw aria-hidden />
          Try again
        </HotkeyButton>
      </div>
    );
  }
  if (session.step === null) {
    return <div className="absolute inset-0 animate-pulse rounded-3xl bg-muted" />;
  }
  return <DoneForToday step={session.step} plan={plan} onCheck={session.retry} />;
}

function DoneForToday({
  step,
  plan,
  onCheck,
}: {
  step: ReviewStep;
  plan: SessionPlan;
  onCheck: () => void;
}) {
  const dueLater = step.counts.new + step.counts.learning + step.counts.review > 0;
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed p-8 text-center">
      <p className="text-lg font-medium">Done for today</p>
      <p className="text-sm text-muted-foreground">
        {dueLater
          ? "More cards are due later today."
          : `Nothing else is due in ${plan.turns.length > 1 ? "these decks" : "this deck"}.`}
      </p>
      <HotkeyButton hotkey="R" variant="outline" className="mt-2" onClick={onCheck}>
        <RotateCw aria-hidden />
        Check again
      </HotkeyButton>
    </div>
  );
}
