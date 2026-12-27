import { useLiveQuery } from "@tanstack/react-db";
import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Check, Layers, Pencil, RotateCcw, Settings, Star } from "lucide-react";
import { useEffect, useReducer, useState, type ReactNode } from "react";
import { z } from "zod";
import { requestSync } from "@/features/collection-sync";
import {
  CardCountSchema,
  connectionFrom,
  DEFAULT_CARDS_PER_TURN,
  deleteMix,
  makeDefaultDeck,
  makeDefaultMix,
  newMixId,
  saveMix,
  useSettings,
  type AnkiConnection,
  type DeckCounts,
  type DeckId,
  type Mix,
  type MixId,
  type MixName,
  type Settings as AppSettings,
  type Turn,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Kbd } from "@/shared/ui/kbd";
import { overlapIn, type Overlap } from "../model/deck-overlap";
import { deckTreeRows, type DeckLabel, type DeckRow } from "../model/deck-tree";
import { decksCollection, discardDecksCollection } from "../model/decks-collection";
import { SelectionBar, type Draft } from "./SelectionBar";

const RowOffsetSchema = z.number().int().brand<"RowOffset">();
type RowOffset = z.infer<typeof RowOffsetSchema>;
const ROW_UP = RowOffsetSchema.parse(-1);
const ROW_DOWN = RowOffsetSchema.parse(1);

type RowRef = { kind: "mix"; id: MixId } | { kind: "deck"; id: DeckId };

const MIX_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const satisfies Hotkey[];

type Counts = Pick<DeckCounts, "new" | "learning" | "review">;

function sameRow(a: RowRef | null | undefined, b: RowRef | null | undefined): boolean {
  return (
    a !== null &&
    a !== undefined &&
    b !== null &&
    b !== undefined &&
    a.kind === b.kind &&
    a.id === b.id
  );
}

function rowKey(ref: RowRef): string {
  return `${ref.kind}:${ref.id}`;
}

function sumCounts(counts: readonly Counts[]): Counts {
  const total = (kind: keyof Counts) =>
    CardCountSchema.parse(counts.reduce((sum, item) => sum + item[kind], 0));
  return { new: total("new"), learning: total("learning"), review: total("review") };
}

export function DecksPage() {
  const settings = useSettings();
  const connection = connectionFrom(settings);
  if (connection === null) throw new Error("No AnkiConnect address is set.");
  return <DeckSwitcher connection={connection} settings={settings} />;
}

function DeckSwitcher({
  connection,
  settings,
}: {
  connection: AnkiConnection;
  settings: AppSettings;
}) {
  const { defaultDeckId, defaultMixId, mixes } = settings;
  const navigate = useNavigate();
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const [, reload] = useReducer((attempt: number) => attempt + 1, 0);
  const decks = decksCollection(connection);
  const { data, isLoading, isError } = useLiveQuery((q) => q.from({ deck: decks }), [decks]);
  const rows = deckTreeRows(data);
  const rowById = new Map(rows.map((row) => [row.item.deck.id, row]));
  const labelOf = (deckId: DeckId): DeckLabel | null => rowById.get(deckId)?.label ?? null;

  const [draft, setDraft] = useState<Draft | null>(null);
  const draftDeckIds = (draft?.turns ?? []).map(({ deckId }) => deckId);
  const selectedDecks = draftDeckIds.flatMap((deckId) => {
    const row = rowById.get(deckId);
    return row === undefined ? [] : [row.item.deck];
  });

  const refs: RowRef[] = [
    ...mixes.map(({ id }): RowRef => ({ kind: "mix", id })),
    ...rows.map((row): RowRef => ({ kind: "deck", id: row.item.deck.id })),
  ];
  const defaultRef: RowRef | null =
    defaultMixId === null
      ? defaultDeckId === null
        ? null
        : { kind: "deck", id: defaultDeckId }
      : { kind: "mix", id: defaultMixId };
  const [activeRef, setActiveRef] = useState<RowRef | null>(null);
  const activeIndex = Math.max(
    0,
    [activeRef, defaultRef]
      .map((ref) => refs.findIndex((row) => sameRow(row, ref)))
      .reduce((found, index) => (found === -1 ? index : found), -1),
  );
  const active = refs[activeIndex];

  useEffect(() => {
    if (decks.utils.isError) {
      discardDecksCollection();
      reload();
    } else if (decks.isReady()) {
      void decks.utils.refetch();
    }
  }, [decks]);

  const { address, apiKey } = connection;
  useEffect(() => {
    const syncThenRefetch = async (): Promise<void> => {
      const result = await requestSync({ address, apiKey }, "deckListOpened");
      if (result === "synced" && decks.isReady()) await decks.utils.refetch();
    };
    void syncThenRefetch();
  }, [address, apiKey, decks]);

  function move(offset: RowOffset): void {
    const index = Math.min(refs.length - 1, Math.max(0, activeIndex + offset));
    const ref = refs[index];
    if (ref === undefined) return;
    setActiveRef(ref);
    document.querySelector(`[data-row-key="${rowKey(ref)}"]`)?.scrollIntoView({ block: "nearest" });
  }

  useHotkeys(
    [
      { hotkey: "ArrowDown", callback: () => move(ROW_DOWN) },
      { hotkey: "J", callback: () => move(ROW_DOWN) },
      { hotkey: "ArrowUp", callback: () => move(ROW_UP) },
      { hotkey: "K", callback: () => move(ROW_UP) },
    ],
    { enabled: refs.length > 0 },
  );

  function openDeck(deckId: DeckId): void {
    if (defaultDeckId === null && defaultMixId === null) makeDefaultDeck(deckId);
    void navigate({ to: "/", search: { deck: deckId } });
  }

  function openMix(mixId: MixId): void {
    void navigate({ to: "/", search: { mix: mixId } });
  }

  function toggle(deckId: DeckId): void {
    setActiveRef({ kind: "deck", id: deckId });
    setDraft((current) => {
      const base = current ?? { turns: [], editing: null, naming: false };
      const turns = base.turns.some((turn) => turn.deckId === deckId)
        ? base.turns.filter((turn) => turn.deckId !== deckId)
        : [...base.turns, { deckId, cardsPerTurn: DEFAULT_CARDS_PER_TURN }];
      if (turns.length === 0 && base.editing === null && !base.naming) return null;
      return { ...base, turns };
    });
  }

  function edit(mix: Mix): void {
    setActiveRef({ kind: "mix", id: mix.id });
    const turns =
      rows.length === 0 ? mix.turns : mix.turns.filter(({ deckId }) => rowById.has(deckId));
    setDraft({ turns, editing: mix, naming: false });
  }

  function save(current: Draft, name: MixName): void {
    const id = current.editing?.id ?? newMixId();
    saveMix({ id, name, turns: [...current.turns] });
    setDraft(null);
    setActiveRef({ kind: "mix", id });
  }

  function study(current: Draft): void {
    void navigate({
      to: "/",
      search: {
        decks: current.turns.map(({ deckId }) => deckId),
        turns: current.turns.map(({ cardsPerTurn }) => cardsPerTurn),
      },
    });
  }

  return (
    <main className="mx-auto flex h-dvh w-full max-w-xl flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        {canGoBack &&
          (draft === null ? (
            <HotkeyButton
              hotkey="Escape"
              variant="ghost"
              size="sm"
              onClick={() => {
                router.history.back();
              }}
            >
              <ArrowLeft aria-hidden />
              Back
            </HotkeyButton>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                router.history.back();
              }}
            >
              <ArrowLeft aria-hidden />
              Back
            </Button>
          ))}
        <h1 className="text-lg font-medium">Decks</h1>
        <div className="ml-auto flex gap-3 pr-11 text-xs font-medium tabular-nums">
          <span className="text-blue-600 dark:text-blue-400">New</span>
          <span className="text-red-600 dark:text-red-400">Learn</span>
          <span className="text-green-600 dark:text-green-400">Due</span>
        </div>
        <HotkeyButton
          hotkey=","
          variant="ghost"
          size="sm"
          aria-label="Settings"
          onClick={() => {
            void navigate({ to: "/settings" });
          }}
        >
          <Settings aria-hidden />
        </HotkeyButton>
      </header>

      {isError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="text-muted-foreground">Couldn&apos;t load the decks.</p>
          <HotkeyButton
            hotkey="R"
            onClick={() => {
              discardDecksCollection();
              reload();
            }}
          >
            <RotateCcw aria-hidden />
            Retry
          </HotkeyButton>
        </div>
      ) : isLoading ? (
        <p className="flex flex-1 items-center justify-center text-muted-foreground">
          Loading decks…
        </p>
      ) : rows.length === 0 ? (
        <p className="flex flex-1 items-center justify-center text-muted-foreground">
          No decks in Anki.
        </p>
      ) : (
        <div className="flex-1 overflow-y-auto p-2">
          <SectionHeading>
            <Layers aria-hidden className="size-3.5" />
            Mixes
          </SectionHeading>
          {mixes.length === 0 ? (
            <p className="px-3 py-2 text-sm text-muted-foreground">
              Check decks below to study them together, or save them as a mix.
            </p>
          ) : (
            <ul>
              {mixes.map((mix, index) => {
                const ref: RowRef = { kind: "mix", id: mix.id };
                const counts = mix.turns.flatMap(({ deckId }) => {
                  const deckCounts = rowById.get(deckId)?.item.counts ?? null;
                  return deckCounts === null ? [] : [deckCounts];
                });
                return (
                  <li key={mix.id} data-row-key={rowKey(ref)} className="flex items-center gap-1">
                    <EditButton
                      active={sameRow(active, ref)}
                      editing={draft?.editing?.id === mix.id}
                      onClick={() => {
                        edit(mix);
                      }}
                    />
                    <MixRowButton
                      mix={mix}
                      hotkey={MIX_HOTKEYS[index] ?? null}
                      active={sameRow(active, ref)}
                      current={mix.id === defaultMixId}
                      turnLabels={mix.turns.map((turn) => ({
                        ...turn,
                        label: labelOf(turn.deckId),
                      }))}
                      counts={counts.length === 0 ? null : sumCounts(counts)}
                      onPick={() => {
                        openMix(mix.id);
                      }}
                    />
                    <DefaultButton
                      active={sameRow(active, ref)}
                      isDefault={mix.id === defaultMixId}
                      onClick={() => {
                        setActiveRef(ref);
                        makeDefaultMix(mix.id);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
          <SectionHeading>Decks</SectionHeading>
          <ul>
            {rows.map((row) => {
              const ref: RowRef = { kind: "deck", id: row.item.deck.id };
              const overlap = draft === null ? null : overlapIn(row.item.deck, selectedDecks);
              const selected = draftDeckIds.includes(row.item.deck.id);
              return (
                <li
                  key={row.item.deck.id}
                  data-row-key={rowKey(ref)}
                  className="flex items-center gap-1"
                >
                  <SelectButton
                    active={sameRow(active, ref)}
                    selected={selected}
                    locked={overlap !== null}
                    onClick={() => {
                      toggle(row.item.deck.id);
                    }}
                  />
                  <DeckRowButton
                    row={row}
                    active={sameRow(active, ref)}
                    current={row.item.deck.id === defaultDeckId}
                    overlap={overlap}
                    overlapLabel={overlap === null ? null : labelOf(overlap.other.id)}
                    selecting={draft !== null}
                    onPick={() => {
                      if (draft === null) openDeck(row.item.deck.id);
                      else toggle(row.item.deck.id);
                    }}
                  />
                  <DefaultButton
                    active={sameRow(active, ref)}
                    isDefault={row.item.deck.id === defaultDeckId}
                    onClick={() => {
                      setActiveRef(ref);
                      makeDefaultDeck(row.item.deck.id);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {draft !== null && (
        <SelectionBar
          key={draft.editing?.id ?? "new"}
          draft={draft}
          activeDeckId={active?.kind === "deck" ? active.id : null}
          labelOf={labelOf}
          onChange={setDraft}
          onCancel={() => {
            setDraft(null);
          }}
          onStudy={() => {
            study(draft);
          }}
          onSave={(name) => {
            save(draft, name);
          }}
          onDelete={(mix) => {
            deleteMix(mix.id);
            setDraft(null);
            setActiveRef(null);
          }}
        />
      )}

      <footer className="flex shrink-0 flex-wrap justify-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground pointer-coarse:hidden">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          Move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd>
          {draft !== null && active?.kind === "deck" ? "Check" : "Open"}
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Space</Kbd>
          Check
        </span>
        <span className="flex items-center gap-1">
          <Kbd>F</Kbd>
          Default
        </span>
        <span
          className={cn("flex items-center gap-1", active?.kind !== "mix" && "invisible")}
          aria-hidden={active?.kind !== "mix"}
        >
          <Kbd>E</Kbd>
          Edit
        </span>
      </footer>
    </main>
  );
}

function SectionHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="flex items-center gap-1.5 px-3 pt-2 pb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

const ROW_CLASS =
  "h-auto min-h-12 min-w-0 flex-1 justify-start gap-3 py-2 text-left text-base font-normal whitespace-normal hover:bg-muted data-active:bg-muted";

function MixRowButton({
  mix,
  hotkey,
  active,
  current,
  turnLabels,
  counts,
  onPick,
}: {
  mix: Mix;
  hotkey: Hotkey | null;
  active: boolean;
  current: boolean;
  turnLabels: readonly (Turn & { label: DeckLabel | null })[];
  counts: Counts | null;
  onPick: () => void;
}) {
  const className = cn(ROW_CLASS, current && "font-semibold");
  const content = (
    <>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{mix.name}</span>
        <span className="truncate text-xs font-normal text-muted-foreground">
          {turnLabels
            .map(({ label, cardsPerTurn }) => `${cardsPerTurn} ${label ?? "Missing deck"}`)
            .join(" · ")}
        </span>
      </span>
      <CountCells counts={counts} />
    </>
  );
  const shown = hotkey ?? (active ? "Enter" : null);
  return shown === null ? (
    <Button variant="ghost" className={className} onClick={onPick}>
      {content}
      <Kbd className="invisible" aria-hidden>
        ↵
      </Kbd>
    </Button>
  ) : (
    <HotkeyButton
      hotkey={shown}
      alternativeHotkeys={active && hotkey !== null ? ["Enter"] : []}
      variant="ghost"
      data-active={active ? "" : undefined}
      className={className}
      onClick={onPick}
    >
      {content}
    </HotkeyButton>
  );
}

function DeckRowButton({
  row,
  active,
  current,
  overlap,
  overlapLabel,
  selecting,
  onPick,
}: {
  row: DeckRow;
  active: boolean;
  current: boolean;
  overlap: Overlap | null;
  overlapLabel: DeckLabel | null;
  selecting: boolean;
  onPick: () => void;
}) {
  const locked = selecting && overlap !== null;
  const className = cn(ROW_CLASS, current && "font-semibold");
  const content = (
    <>
      <span
        className={cn("min-w-0 flex-1 truncate", locked && "text-muted-foreground")}
        style={{ paddingLeft: `${row.depth * 1.25}rem` }}
      >
        {row.label}
        {overlap !== null && (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            {overlap.relation === "inside" ? "in" : "contains"} {overlapLabel ?? "a checked deck"}
          </span>
        )}
      </span>
      <CountCells counts={row.item.counts} />
    </>
  );
  return active ? (
    <HotkeyButton
      hotkey="Enter"
      variant="ghost"
      data-active=""
      disabled={locked}
      className={className}
      onClick={onPick}
    >
      {content}
    </HotkeyButton>
  ) : (
    <Button variant="ghost" disabled={locked} className={className} onClick={onPick}>
      {content}
      <Kbd className="invisible" aria-hidden>
        ↵
      </Kbd>
    </Button>
  );
}

function SelectButton({
  active,
  selected,
  locked,
  onClick,
}: {
  active: boolean;
  selected: boolean;
  locked: boolean;
  onClick: () => void;
}) {
  const label = selected ? "Uncheck deck" : "Check deck";
  const box = (
    <span
      aria-hidden
      className={cn(
        "flex size-5 items-center justify-center rounded border",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : locked
            ? "border-border bg-muted"
            : "border-muted-foreground/40",
      )}
    >
      {selected && <Check className="size-3.5" strokeWidth={3} />}
    </span>
  );
  return active ? (
    <HotkeyButton
      hotkey="Space"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={selected}
      disabled={locked}
      kbdClassName="sr-only"
      className="size-10 shrink-0"
      onClick={onClick}
    >
      {box}
    </HotkeyButton>
  ) : (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={selected}
      disabled={locked}
      className="size-10 shrink-0"
      onClick={onClick}
    >
      {box}
    </Button>
  );
}

function EditButton({
  active,
  editing,
  onClick,
}: {
  active: boolean;
  editing: boolean;
  onClick: () => void;
}) {
  const icon = <Pencil aria-hidden className="text-muted-foreground" />;
  const className = cn("size-10 shrink-0", editing && "bg-muted");
  return active ? (
    <HotkeyButton
      hotkey="E"
      variant="ghost"
      size="icon"
      aria-label="Edit mix"
      aria-pressed={editing}
      kbdClassName="sr-only"
      className={className}
      onClick={onClick}
    >
      {icon}
    </HotkeyButton>
  ) : (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Edit mix"
      aria-pressed={editing}
      className={className}
      onClick={onClick}
    >
      {icon}
    </Button>
  );
}

function DefaultButton({
  active,
  isDefault,
  onClick,
}: {
  active: boolean;
  isDefault: boolean;
  onClick: () => void;
}) {
  const label = isDefault ? "Opens on launch" : "Open on launch";
  const star = (
    <Star
      aria-hidden
      className={cn(isDefault ? "fill-amber-400 text-amber-500" : "text-muted-foreground")}
    />
  );
  return active ? (
    <HotkeyButton
      hotkey="F"
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={isDefault}
      kbdClassName="sr-only"
      className="size-10 shrink-0"
      onClick={onClick}
    >
      {star}
    </HotkeyButton>
  ) : (
    <Button
      variant="ghost"
      size="icon"
      aria-label={label}
      aria-pressed={isDefault}
      className="size-10 shrink-0"
      onClick={onClick}
    >
      {star}
    </Button>
  );
}

function CountCells({ counts }: { counts: Counts | null }) {
  return (
    <span className="flex shrink-0 gap-3 text-sm tabular-nums">
      <Count value={counts?.new} className="text-blue-600 dark:text-blue-400" />
      <Count value={counts?.learning} className="text-red-600 dark:text-red-400" />
      <Count value={counts?.review} className="text-green-600 dark:text-green-400" />
    </span>
  );
}

function Count({ value, className }: { value: DeckCounts["new"] | undefined; className: string }) {
  return (
    <span
      className={cn("w-8 text-right", (value ?? 0) === 0 ? "text-muted-foreground/50" : className)}
    >
      {value ?? "–"}
    </span>
  );
}
