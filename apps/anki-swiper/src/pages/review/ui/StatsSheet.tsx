import { ArrowLeft, Minus, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  GoalDaysSchema,
  MAX_CARDS_PER_TURN,
  MIN_CARDS_PER_TURN,
  PercentSchema,
  stepCardsPerTurn,
  updateDeckTargets,
  type CardsPerTurn,
  type DeckId,
  type DeckTargets,
  type MixName,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { shortName } from "../lib/short-name";
import {
  againRate,
  againRateSample,
  againTrend,
  mixInputs,
  type DeckStats,
} from "../model/deck-stats";
import {
  againBand,
  projectedWait,
  WINDOW_DAYS,
  type AgainBand,
  type MixRatio,
  type WaitDays,
} from "../model/review-mix";
import { MixOverview, type SheetDeck } from "./MixOverview";

const AGAIN_SCALE_MAX = 50;
const MAX_GOAL_DAYS = 365;

const BAND_TEXT: Record<AgainBand, string> = {
  below: "text-sky-600",
  within: "text-emerald-600",
  above: "text-red-600",
};

const BAND_LABEL: Record<AgainBand, string> = {
  below: "below range",
  within: "in range",
  above: "above range",
};

function position(value: number, max: number): string {
  return `${Math.min(Math.max(value / max, 0), 0.99) * 100}%`;
}

function rounded(value: number): string {
  return String(Math.round(value * 10) / 10);
}

function formatRatio(ratio: MixRatio): string {
  if (ratio === 0) return "reviews only";
  return ratio >= 1 ? `${rounded(ratio)} : 1` : `1 : ${rounded(1 / ratio)}`;
}

export function StatsSheet({
  open,
  onOpenChange,
  decks,
  currentDeckId,
  detailDeckId,
  onDetailDeckChange,
  onTurnChange,
  savedTo,
  waitTrend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  decks: readonly SheetDeck[];
  currentDeckId: DeckId;
  detailDeckId: DeckId | null;
  onDetailDeckChange: (deckId: DeckId | null) => void;
  onTurnChange: ((deckId: DeckId, cardsPerTurn: CardsPerTurn) => void) | null;
  savedTo: MixName | null;
  waitTrend: readonly (WaitDays | null)[] | null;
}) {
  const [editing, setEditing] = useState(false);
  const detail = decks.find(({ deckId }) => deckId === detailDeckId) ?? null;
  const several = decks.length > 1;
  const detailName = detail?.name ?? null;

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) setEditing(false);
        onOpenChange(next);
      }}
    >
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[90dvh] max-w-2xl gap-0 overflow-y-auto rounded-t-3xl pb-6"
      >
        <SheetHeader className="flex-row items-center gap-2 pr-14">
          {several && detail !== null && (
            <HotkeyButton
              hotkey="Backspace"
              variant="ghost"
              size="sm"
              aria-label="Back to all decks"
              onClick={() => {
                setEditing(false);
                onDetailDeckChange(null);
              }}
            >
              <ArrowLeft aria-hidden />
            </HotkeyButton>
          )}
          <SheetTitle className="min-w-0 flex-1 truncate">
            {detail === null
              ? `Stats${savedTo === null ? "" : ` · ${savedTo}`}`
              : several && detailName !== null
                ? `Stats · ${shortName(detailName)}`
                : "Stats"}
          </SheetTitle>
          {detail !== null && (
            <HotkeyButton
              hotkey="E"
              variant={editing ? "default" : "ghost"}
              size="sm"
              className="w-32"
              onClick={() => {
                setEditing(!editing);
              }}
            >
              {editing ? "Done" : "Edit targets"}
            </HotkeyButton>
          )}
        </SheetHeader>
        <div className="px-5">
          {detail === null ? (
            onTurnChange !== null && (
              <MixOverview
                decks={decks}
                currentDeckId={currentDeckId}
                onOpen={onDetailDeckChange}
                onTurnChange={onTurnChange}
                savedTo={savedTo}
              />
            )
          ) : (
            <DeckDetail
              deck={detail}
              editing={editing}
              onTurnChange={onTurnChange}
              waitTrend={waitTrend}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DeckDetail({
  deck,
  editing,
  onTurnChange,
  waitTrend,
}: {
  deck: SheetDeck;
  editing: boolean;
  onTurnChange: ((deckId: DeckId, cardsPerTurn: CardsPerTurn) => void) | null;
  waitTrend: readonly (WaitDays | null)[] | null;
}) {
  const { deckId, targets, stats, statsError, tally, ratio, cardsPerTurn } = deck;
  const update = (patch: Partial<DeckTargets>): void => {
    updateDeckTargets(deckId, { ...targets, ...patch });
  };
  return (
    <div className="flex flex-col gap-5">
      {stats === null ? (
        <p className={cn("text-sm", statsError ? "text-destructive" : "text-muted-foreground")}>
          {statsError ? `Could not read the stats: ${statsError.message}` : "Reading stats…"}
        </p>
      ) : (
        <>
          <AgainRateSection stats={stats} targets={targets} />
          {editing && (
            <TargetRow label="Acceptable">
              <Stepper
                value={targets.againLow}
                unit="%"
                min={0}
                max={targets.againHigh - 1}
                onChange={(value) => {
                  update({ againLow: PercentSchema.parse(value) });
                }}
              />
              <span className="text-muted-foreground">to</span>
              <Stepper
                value={targets.againHigh}
                unit="%"
                min={targets.againLow + 1}
                max={100}
                onChange={(value) => {
                  update({ againHigh: PercentSchema.parse(value) });
                }}
              />
            </TargetRow>
          )}
          <WaitSection stats={stats} targets={targets} trend={waitTrend} />
          {editing && (
            <TargetRow label="Goal">
              <Stepper
                value={targets.goalDays}
                unit="d"
                min={1}
                max={MAX_GOAL_DAYS}
                onChange={(value) => {
                  update({ goalDays: GoalDaysSchema.parse(value) });
                }}
              />
            </TargetRow>
          )}
        </>
      )}
      <section className="flex flex-col gap-1 border-t pt-4 text-sm">
        {onTurnChange !== null && (
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Cards per turn</span>
            <span className="inline-flex items-center gap-1">
              <HotkeyButton
                hotkey="["
                showHotkeyHint={false}
                variant="outline"
                size="icon-xs"
                aria-label="Fewer cards per turn"
                disabled={cardsPerTurn <= MIN_CARDS_PER_TURN}
                onClick={() => {
                  onTurnChange(deckId, stepCardsPerTurn(cardsPerTurn, "fewer"));
                }}
              >
                <Minus aria-hidden />
              </HotkeyButton>
              <span className="w-8 text-center font-medium tabular-nums">{cardsPerTurn}</span>
              <HotkeyButton
                hotkey="]"
                showHotkeyHint={false}
                variant="outline"
                size="icon-xs"
                aria-label="More cards per turn"
                disabled={cardsPerTurn >= MAX_CARDS_PER_TURN}
                onClick={() => {
                  onTurnChange(deckId, stepCardsPerTurn(cardsPerTurn, "more"));
                }}
              >
                <Plus aria-hidden />
              </HotkeyButton>
            </span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-muted-foreground">Target new : review</span>
          <span className="tabular-nums">{ratio === null ? "–" : formatRatio(ratio)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">This session</span>
          <span className="tabular-nums">
            {tally?.new ?? 0} new · {tally?.review ?? 0} reviews
          </span>
        </div>
      </section>
    </div>
  );
}

function AgainRateSection({ stats, targets }: { stats: DeckStats; targets: DeckTargets }) {
  const rate = againRate(stats);
  const band = rate === null ? null : againBand(rate, targets);
  const percent = rate === null ? null : Math.round(rate * 100);
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-muted-foreground">Again rate</span>
        <span className="text-xs text-muted-foreground">
          last {againRateSample(stats)} review answers
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span
          className={cn("text-3xl font-semibold tabular-nums", band !== null && BAND_TEXT[band])}
        >
          {percent === null ? "–" : `${percent}%`}
        </span>
        <span className={cn("text-sm", band === null ? "text-muted-foreground" : BAND_TEXT[band])}>
          {band === null ? `no reviews in ${WINDOW_DAYS} days` : BAND_LABEL[band]}
        </span>
        <Sparkline
          values={againTrend(stats).map((share) => (share === null ? null : share * 100))}
          band={[targets.againLow, targets.againHigh]}
          label={`Again rate over the last ${WINDOW_DAYS} days`}
        />
      </div>
      <div className="relative mt-3 h-2 rounded-full bg-muted">
        <div
          className="absolute h-2 rounded-full bg-emerald-200"
          style={{
            left: position(targets.againLow, AGAIN_SCALE_MAX),
            width: `${((Math.min(targets.againHigh, AGAIN_SCALE_MAX) - targets.againLow) / AGAIN_SCALE_MAX) * 100}%`,
          }}
        />
        {percent !== null && <Marker left={position(percent, AGAIN_SCALE_MAX)} />}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-muted-foreground tabular-nums">
        <span>0%</span>
        <span>
          acceptable {targets.againLow}–{targets.againHigh}%
        </span>
        <span>{AGAIN_SCALE_MAX}%</span>
      </div>
    </section>
  );
}

function WaitSection({
  stats,
  targets,
  trend,
}: {
  stats: DeckStats;
  targets: DeckTargets;
  trend: readonly (WaitDays | null)[] | null;
}) {
  const wait = projectedWait(mixInputs(stats));
  const { goalDays } = targets;
  const scaleMax = Math.max(
    Math.ceil((goalDays * 2.5) / 7) * 7,
    wait === null ? 0 : Math.ceil((wait * 1.1) / 7) * 7,
  );
  const overGoal = wait === null || wait > goalDays;
  return (
    <section className="border-t pt-4">
      <div className="text-sm text-muted-foreground">New-card wait</div>
      <div className="mt-1 flex items-baseline gap-2">
        <span
          className={cn(
            "text-3xl font-semibold tabular-nums",
            overGoal ? "text-amber-600" : "text-foreground",
          )}
        >
          {wait === null ? "No end" : `~${Math.round(wait)} days`}
        </span>
        <span className="text-sm text-muted-foreground">goal {goalDays}</span>
        <Sparkline
          values={trend === null ? null : [...trend, wait]}
          band={[0, goalDays]}
          label={`New-card wait over the last ${WINDOW_DAYS} days`}
        />
      </div>
      {wait === null && (
        <p className="mt-1 text-xs text-muted-foreground">
          No new cards were introduced in the last {WINDOW_DAYS} days.
        </p>
      )}
      <div className="relative mt-3 h-2 rounded-full bg-amber-100">
        <div
          className="absolute left-0 h-2 rounded-l-full bg-emerald-200"
          style={{ width: position(goalDays, scaleMax) }}
        />
        <div
          className="absolute -top-0.5 h-3 w-px bg-muted-foreground"
          style={{ left: position(goalDays * 2, scaleMax) }}
        />
        <Marker left={wait === null ? "99%" : position(wait, scaleMax)} />
      </div>
      <div className="relative mt-1 h-3 text-[10px] text-muted-foreground tabular-nums">
        <span className="absolute left-0">0</span>
        <span className="absolute -translate-x-1/2" style={{ left: position(goalDays, scaleMax) }}>
          goal {goalDays}d
        </span>
        <span
          className="absolute -translate-x-1/2"
          style={{ left: position(goalDays * 2, scaleMax) }}
        >
          {goalDays * 2}d · max new
        </span>
        <span className="absolute right-0">{scaleMax}d</span>
      </div>
    </section>
  );
}

const SPARK_WIDTH = 96;
const SPARK_HEIGHT = 28;

function Sparkline({
  values,
  band: [low, high],
  label,
}: {
  values: readonly (number | null)[] | null;
  band: readonly [number, number];
  label: string;
}) {
  const known = (values ?? []).filter((value) => value !== null);
  const bottom = Math.min(...known);
  const span = Math.max(Math.max(...known) - bottom, 1e-9);
  const y = (value: number) =>
    SPARK_HEIGHT - 3 - Math.min(Math.max((value - bottom) / span, 0), 1) * (SPARK_HEIGHT - 6);
  const x = (index: number) =>
    values === null || values.length < 2
      ? 0
      : (index / (values.length - 1)) * (SPARK_WIDTH - 4) + 2;
  const runs: string[] = [];
  let run: string[] = [];
  for (const [index, value] of (values ?? []).entries()) {
    if (value === null) {
      if (run.length > 0) runs.push(run.join(" "));
      run = [];
    } else {
      run.push(`${x(index)},${y(value)}`);
    }
  }
  if (run.length > 0) runs.push(run.join(" "));
  const lastIndex = values === null ? -1 : values.length - 1;
  const last = values?.at(-1) ?? null;
  return (
    <svg
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      className="ml-auto shrink-0 self-center overflow-visible"
    >
      <title>{label}</title>
      {known.length > 0 && (
        <rect
          x={0}
          width={SPARK_WIDTH}
          y={y(high)}
          height={y(low) - y(high)}
          className="fill-emerald-100"
        />
      )}
      {runs.map((points) => (
        <polyline
          key={points}
          points={points}
          fill="none"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="stroke-muted-foreground"
        />
      ))}
      {last !== null && (
        <circle cx={x(lastIndex)} cy={y(last)} r={2.5} className="fill-foreground" />
      )}
    </svg>
  );
}

function Marker({ left }: { left: string }) {
  return <div className="absolute -top-1 h-4 w-1 rounded bg-foreground" style={{ left }} />;
}

function TargetRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="-mt-2 flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-2">{children}</span>
    </div>
  );
}

function Stepper({
  value,
  unit,
  min,
  max,
  onChange,
}: {
  value: number;
  unit: string;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <span className="inline-flex items-center gap-1">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Decrease"
        disabled={value <= min}
        onClick={() => {
          onChange(value - 1);
        }}
      >
        <Minus aria-hidden />
      </Button>
      <span className="w-12 text-center font-medium tabular-nums">
        {value}
        {unit}
      </span>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Increase"
        disabled={value >= max}
        onClick={() => {
          onChange(value + 1);
        }}
      >
        <Plus aria-hidden />
      </Button>
    </span>
  );
}
