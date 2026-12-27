import { Minus, Plus } from "lucide-react";
import { useState } from "react";
import {
  MAX_CARDS_PER_TURN,
  MIN_CARDS_PER_TURN,
  MixNameSchema,
  stepCardsPerTurn,
  type DeckId,
  type Mix,
  type MixName,
  type Turn,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";
import { Kbd } from "@/shared/ui/kbd";
import { ShareBar, shareColor } from "@/shared/ui/share-bar";
import type { DeckLabel } from "../model/deck-tree";

export type Draft = {
  turns: readonly Turn[];
  editing: Mix | null;
  naming: boolean;
};

const MAX_ROUND_DRAWN = 40;

export function SelectionBar({
  draft,
  activeDeckId,
  labelOf,
  onChange,
  onCancel,
  onStudy,
  onSave,
  onDelete,
}: {
  draft: Draft;
  activeDeckId: DeckId | null;
  labelOf: (deckId: DeckId) => DeckLabel | null;
  onChange: (draft: Draft) => void;
  onCancel: () => void;
  onStudy: () => void;
  onSave: (name: MixName) => void;
  onDelete: (mix: Mix) => void;
}) {
  const { turns, editing, naming } = draft;
  const [name, setName] = useState<string>(editing?.name ?? "");
  const [invalid, setInvalid] = useState(false);
  const hasDecks = turns.length > 0;
  const round = turns.reduce((sum, { cardsPerTurn }) => sum + cardsPerTurn, 0);

  function save(): void {
    const parsed = MixNameSchema.safeParse(name);
    if (!parsed.success) {
      setInvalid(true);
      return;
    }
    if (hasDecks) onSave(parsed.data);
  }

  function step(deckId: DeckId, direction: "fewer" | "more"): void {
    onChange({
      ...draft,
      turns: turns.map((turn) =>
        turn.deckId === deckId
          ? { ...turn, cardsPerTurn: stepCardsPerTurn(turn.cardsPerTurn, direction) }
          : turn,
      ),
    });
  }

  return (
    <form
      className="flex shrink-0 flex-col gap-2 border-t px-3 pt-2.5 pb-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {editing !== null && (
        <p className="text-xs font-medium text-muted-foreground">Editing “{editing.name}”</p>
      )}
      {(naming || editing !== null) && (
        <Input
          // oxlint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={naming && editing === null}
          aria-label="Mix name"
          aria-invalid={invalid}
          placeholder="Mix name, e.g. Personal time"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setInvalid(false);
          }}
        />
      )}
      {hasDecks ? (
        <>
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Share of cards</span>
              <span>cards per turn</span>
            </div>
            <ShareBar weights={turns.map(({ cardsPerTurn }) => cardsPerTurn)} />
          </div>
          <ul className="flex flex-col" aria-label="Selected decks">
            {turns.map((turn, index) => (
              <TurnRow
                key={turn.deckId}
                turn={turn}
                index={index}
                label={labelOf(turn.deckId)}
                share={turn.cardsPerTurn / round}
                active={turn.deckId === activeDeckId}
                onStep={(direction) => {
                  step(turn.deckId, direction);
                }}
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-0.5" aria-hidden>
            {round <= MAX_ROUND_DRAWN &&
              turns.flatMap(({ deckId, cardsPerTurn }, index) =>
                Array.from({ length: cardsPerTurn }, (_, card) => (
                  <span
                    key={`${deckId} ${card}`}
                    className={cn("h-3 w-2 rounded-xs", shareColor(index))}
                  />
                )),
              )}
            <span className="ml-1 text-xs text-muted-foreground">↻ {round} cards per round</span>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">No decks selected</p>
      )}
      <div className="flex items-center gap-2">
        {editing !== null && (
          <HotkeyButton
            type="button"
            hotkey="Mod+Backspace"
            variant="ghost"
            className="text-destructive"
            onClick={() => {
              onDelete(editing);
            }}
          >
            Delete
          </HotkeyButton>
        )}
        <HotkeyButton
          type="button"
          hotkey="Escape"
          variant="ghost"
          className="ml-auto"
          onClick={onCancel}
        >
          {naming || editing !== null ? "Cancel" : "Clear"}
        </HotkeyButton>
        {naming || editing !== null ? (
          <HotkeyButton
            type="submit"
            hotkey="Mod+Enter"
            disabled={!hasDecks}
            className={cn(invalid && "ring-2 ring-destructive/40")}
          >
            Save
          </HotkeyButton>
        ) : (
          <>
            <HotkeyButton
              type="button"
              hotkey="N"
              variant="outline"
              onClick={() => {
                onChange({ ...draft, naming: true });
              }}
            >
              Save as mix
            </HotkeyButton>
            <HotkeyButton type="button" hotkey="S" onClick={onStudy}>
              Study
            </HotkeyButton>
          </>
        )}
      </div>
      {invalid && <p className="text-xs text-destructive">Give the mix a name.</p>}
    </form>
  );
}

function TurnRow({
  turn,
  index,
  label,
  share,
  active,
  onStep,
}: {
  turn: Turn;
  index: number;
  label: DeckLabel | null;
  share: number;
  active: boolean;
  onStep: (direction: "fewer" | "more") => void;
}) {
  const { cardsPerTurn } = turn;
  const name = label ?? "Missing deck";
  const fewer = {
    type: "button",
    variant: "outline",
    size: "icon-xs",
    "aria-label": `Fewer ${name} cards per turn`,
    disabled: cardsPerTurn <= MIN_CARDS_PER_TURN,
    onClick: () => {
      onStep("fewer");
    },
  } as const;
  const more = {
    type: "button",
    variant: "outline",
    size: "icon-xs",
    "aria-label": `More ${name} cards per turn`,
    disabled: cardsPerTurn >= MAX_CARDS_PER_TURN,
    onClick: () => {
      onStep("more");
    },
  } as const;
  return (
    <li className={cn("flex items-center gap-2 rounded-md px-1.5 text-sm", active && "bg-muted")}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-xs", shareColor(index))} />
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {active ? (
        <HotkeyButton {...fewer} hotkey="[" showHotkeyHint={false}>
          <Minus aria-hidden />
        </HotkeyButton>
      ) : (
        <Button {...fewer}>
          <Minus aria-hidden />
        </Button>
      )}
      <span className="w-6 text-center font-medium tabular-nums">{cardsPerTurn}</span>
      {active ? (
        <HotkeyButton {...more} hotkey="]" showHotkeyHint={false}>
          <Plus aria-hidden />
        </HotkeyButton>
      ) : (
        <Button {...more}>
          <Plus aria-hidden />
        </Button>
      )}
      <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">
        {Math.round(share * 100)}%
      </span>
      <span className={cn("flex gap-0.5", !active && "invisible")} aria-hidden={!active}>
        <Kbd>[</Kbd>
        <Kbd>]</Kbd>
      </span>
    </li>
  );
}
