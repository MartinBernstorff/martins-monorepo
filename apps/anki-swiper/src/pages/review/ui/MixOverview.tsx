import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import {
  MAX_CARDS_PER_TURN,
  MIN_CARDS_PER_TURN,
  stepCardsPerTurn,
  type CardsPerTurn,
  type DeckId,
  type DeckName,
  type DeckTargets,
  type MixName,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Kbd } from "@/shared/ui/kbd";
import { ShareBar, shareColor } from "@/shared/ui/share-bar";
import { againRate, mixInputs, type DeckStats } from "../model/deck-stats";
import {
  againBand,
  projectedWait,
  type AgainBand,
  type MixRatio,
  type SessionTally,
} from "../model/review-mix";

export type SheetDeck = {
  deckId: DeckId;
  name: DeckName | null;
  cardsPerTurn: CardsPerTurn;
  targets: DeckTargets;
  stats: DeckStats | null;
  statsError: Error | null;
  tally: SessionTally | null;
  ratio: MixRatio | null;
};

export function shortName(name: DeckName): string {
  return name.split("::").at(-1) ?? name;
}

const DECK_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const satisfies Hotkey[];

const AGAIN_SCALE_MAX = 0.4;
const WAIT_SCALE_GOALS = 2;

const BAND_DOT: Record<AgainBand, string> = {
  below: "bg-sky-500",
  within: "bg-foreground",
  above: "bg-red-500",
};

const BAND_NUMBER: Record<AgainBand, string> = {
  below: "text-sky-600",
  within: "text-muted-foreground",
  above: "text-red-600",
};

const BAND_TEXT: Record<AgainBand, string> = {
  below: "below range",
  within: "in range",
  above: "above range",
};

function along(value: number, max: number): string {
  return `${Math.min(Math.max(value / max, 0), 1) * 100}%`;
}

function answered(tally: SessionTally | null): number {
  return tally === null ? 0 : tally.new + tally.review;
}

export function MixOverview({
  decks,
  currentDeckId,
  onOpen,
  onTurnChange,
  savedTo,
}: {
  decks: readonly SheetDeck[];
  currentDeckId: DeckId;
  onOpen: (deckId: DeckId) => void;
  onTurnChange: (deckId: DeckId, cardsPerTurn: CardsPerTurn) => void;
  savedTo: MixName | null;
}) {
  const [activeId, setActiveId] = useState<DeckId | null>(null);
  const activeIndex = Math.max(
    0,
    decks.findIndex(({ deckId }) => deckId === (activeId ?? currentDeckId)),
  );
  const move = (offset: -1 | 1): void => {
    const next = decks[Math.min(Math.max(activeIndex + offset, 0), decks.length - 1)];
    if (next !== undefined) setActiveId(next.deckId);
  };
  useHotkeys([
    { hotkey: "ArrowDown", callback: () => move(1) },
    { hotkey: "J", callback: () => move(1) },
    { hotkey: "ArrowUp", callback: () => move(-1) },
    { hotkey: "K", callback: () => move(-1) },
  ]);
  const sessionTotal = decks.reduce((sum, { tally }) => sum + answered(tally), 0);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-1">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Planned share</span>
          <span className="tabular-nums">
            {decks.map(({ cardsPerTurn }) => cardsPerTurn).join(" : ")}
          </span>
        </div>
        <ShareBar weights={decks.map(({ cardsPerTurn }) => cardsPerTurn)} />
        <ShareBar weights={decks.map(({ tally }) => answered(tally))} className="h-1 opacity-60" />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>This session</span>
          <span className="tabular-nums">
            {sessionTotal} {sessionTotal === 1 ? "answer" : "answers"}
          </span>
        </div>
      </section>

      <ul className="-mx-2 flex flex-col gap-1">
        {decks.map((deck, index) => (
          <DeckRow
            key={deck.deckId}
            deck={deck}
            index={index}
            share={
              deck.cardsPerTurn / decks.reduce((sum, { cardsPerTurn }) => sum + cardsPerTurn, 0)
            }
            hotkey={DECK_HOTKEYS[index] ?? null}
            active={index === activeIndex}
            current={deck.deckId === currentDeckId}
            onOpen={() => {
              onOpen(deck.deckId);
            }}
            onStep={(direction) => {
              setActiveId(deck.deckId);
              onTurnChange(deck.deckId, stepCardsPerTurn(deck.cardsPerTurn, direction));
            }}
          />
        ))}
      </ul>

      <p className="text-xs text-muted-foreground">
        {savedTo === null
          ? "Share changes last for this session."
          : `Share changes are saved to “${savedTo}”.`}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground pointer-coarse:hidden">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          Deck
        </span>
        <span className="flex items-center gap-1">
          <Kbd>[</Kbd>
          <Kbd>]</Kbd>
          Share
        </span>
        <span className="flex items-center gap-1">
          <Kbd>1–9</Kbd>
          Details
        </span>
      </div>
    </div>
  );
}

function DeckRow({
  deck,
  index,
  share,
  hotkey,
  active,
  current,
  onOpen,
  onStep,
}: {
  deck: SheetDeck;
  index: number;
  share: number;
  hotkey: Hotkey | null;
  active: boolean;
  current: boolean;
  onOpen: () => void;
  onStep: (direction: "fewer" | "more") => void;
}) {
  const { name, cardsPerTurn, stats, targets } = deck;
  const label = name === null ? null : shortName(name);
  const openClassName = "h-9 min-w-0 flex-1 justify-start gap-2 px-1.5 font-normal";
  const openContent = (
    <>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-xs", shareColor(index))} />
      <span className={cn("truncate font-medium", label === null && "invisible")}>
        {label ?? "–"}
      </span>
      {current && (
        <span className="shrink-0 rounded-sm bg-foreground px-1 text-[10px] text-background uppercase">
          now
        </span>
      )}
      <span className="mr-auto shrink-0 text-xs text-muted-foreground tabular-nums">
        {Math.round(share * 100)}%
      </span>
    </>
  );
  const fewer = {
    variant: "outline",
    size: "icon-xs",
    "aria-label": `Fewer ${label ?? "deck"} cards per turn`,
    disabled: cardsPerTurn <= MIN_CARDS_PER_TURN,
    onClick: () => {
      onStep("fewer");
    },
  } as const;
  const more = {
    variant: "outline",
    size: "icon-xs",
    "aria-label": `More ${label ?? "deck"} cards per turn`,
    disabled: cardsPerTurn >= MAX_CARDS_PER_TURN,
    onClick: () => {
      onStep("more");
    },
  } as const;
  return (
    <li
      className={cn(
        "flex flex-col gap-1 rounded-lg border px-2 pt-1 pb-2",
        active ? "border-foreground" : "border-transparent",
      )}
    >
      <div className="flex items-center gap-1.5">
        {hotkey === null ? (
          <Button variant="ghost" className={openClassName} onClick={onOpen}>
            {openContent}
          </Button>
        ) : (
          <HotkeyButton hotkey={hotkey} variant="ghost" className={openClassName} onClick={onOpen}>
            {openContent}
          </HotkeyButton>
        )}
        {active ? (
          <HotkeyButton {...fewer} hotkey="[" showHotkeyHint={false}>
            <Minus aria-hidden />
          </HotkeyButton>
        ) : (
          <Button {...fewer}>
            <Minus aria-hidden />
          </Button>
        )}
        <span className="w-6 text-center text-sm font-medium tabular-nums">{cardsPerTurn}</span>
        {active ? (
          <HotkeyButton {...more} hotkey="]" showHotkeyHint={false}>
            <Plus aria-hidden />
          </HotkeyButton>
        ) : (
          <Button {...more}>
            <Plus aria-hidden />
          </Button>
        )}
      </div>
      <div className="grid grid-cols-[auto_1fr_2.25rem_auto_1fr_2.25rem] items-center gap-x-1.5 px-1.5">
        <span className="text-[10px] text-muted-foreground">again</span>
        <AgainGauge stats={stats} targets={targets} />
        <span className="text-[10px] text-muted-foreground">wait</span>
        <WaitGauge stats={stats} targets={targets} />
      </div>
    </li>
  );
}

function AgainGauge({ stats, targets }: { stats: DeckStats | null; targets: DeckTargets }) {
  const rate = stats === null ? null : againRate(stats);
  const band = rate === null ? null : againBand(rate, targets);
  const low = targets.againLow / 100;
  const high = targets.againHigh / 100;
  const description =
    rate === null || band === null
      ? "Again rate: no recent reviews"
      : `Again rate ${Math.round(rate * 100)}%, ${BAND_TEXT[band]} (${targets.againLow}–${targets.againHigh}%)`;
  return (
    <>
      <div className="relative h-1.5 rounded-full bg-muted" title={description}>
        <span className="sr-only">{description}</span>
        <div
          className="absolute inset-y-0 rounded-full bg-muted-foreground/25"
          style={{
            left: along(low, AGAIN_SCALE_MAX),
            right: `calc(100% - ${along(high, AGAIN_SCALE_MAX)})`,
          }}
        />
        {rate !== null && band !== null && (
          <div
            className={cn(
              "absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-background",
              BAND_DOT[band],
            )}
            style={{ left: along(rate, AGAIN_SCALE_MAX) }}
          />
        )}
      </div>
      <span
        aria-hidden
        className={cn(
          "text-[10px] tabular-nums",
          band === null ? "text-muted-foreground" : BAND_NUMBER[band],
        )}
      >
        {rate === null ? "–" : `${Math.round(rate * 100)}%`}
      </span>
    </>
  );
}

function WaitGauge({ stats, targets }: { stats: DeckStats | null; targets: DeckTargets }) {
  const { goalDays } = targets;
  const known = stats !== null;
  const wait = stats === null ? null : projectedWait(mixInputs(stats));
  const endless = known && wait === null;
  const overGoal = endless || (wait !== null && wait > goalDays);
  const description = known
    ? wait === null
      ? `New-card wait: no end, no new cards introduced lately (goal ${goalDays} days)`
      : `New-card wait ~${Math.round(wait)} days (goal ${goalDays})`
    : "New-card wait: reading";
  return (
    <>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted" title={description}>
        <span className="sr-only">{description}</span>
        {known && (
          <div
            className={cn(
              "absolute inset-y-0 left-0",
              endless
                ? "bg-[repeating-linear-gradient(45deg,var(--color-amber-400)_0_3px,var(--color-amber-200)_3px_6px)]"
                : overGoal
                  ? "bg-amber-400"
                  : "bg-muted-foreground/50",
            )}
            style={{ width: wait === null ? "100%" : along(wait, goalDays * WAIT_SCALE_GOALS) }}
          />
        )}
        <div
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-background"
          style={{ left: along(1, WAIT_SCALE_GOALS) }}
        />
      </div>
      <span
        aria-hidden
        className={cn(
          "text-[10px] tabular-nums",
          overGoal ? "text-amber-600" : "text-muted-foreground",
        )}
      >
        {known ? (wait === null ? "∞" : `${Math.round(wait)}d`) : "–"}
      </span>
    </>
  );
}
