import {
  NO_COLOR,
  TaskNotesSchema,
  TaskTitleSchema,
  chooseInGroup,
  tagsOf,
} from "@martins-monorepo/modo-model";
import type { Board, BoardId, TagGroup, TagId } from "@martins-monorepo/modo-model";
import { Button, HotkeyButton, Input, cn } from "@martins-monorepo/ui-lib";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { PlusIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ComponentProps } from "react";

import type { BoardCollections } from "../api/collections.ts";
import { rememberBoard } from "../lib/last-board.ts";
import { useVisibleArea } from "../lib/use-visible-area.ts";
import type { BoardActions, TaskFields } from "../model/actions.ts";
import { FocusAtOnce } from "./focus-at-once.tsx";
import { TAG_BUTTON_TINTS } from "./tag-colors.tsx";
import { WithBoard } from "./with-board.tsx";

const TAG_HOTKEYS = [
  "Alt+1",
  "Alt+2",
  "Alt+3",
  "Alt+4",
  "Alt+5",
  "Alt+6",
  "Alt+7",
  "Alt+8",
  "Alt+9",
] as const;
const BOARD_HOTKEYS = [
  "Alt+Shift+1",
  "Alt+Shift+2",
  "Alt+Shift+3",
  "Alt+Shift+4",
  "Alt+Shift+5",
  "Alt+Shift+6",
  "Alt+Shift+7",
  "Alt+Shift+8",
  "Alt+Shift+9",
] as const;

type NumberedButtonProps = Omit<ComponentProps<typeof Button>, "ref" | "onMouseDown" | "type"> & {
  hotkey: (typeof TAG_HOTKEYS | typeof BOARD_HOTKEYS)[number] | undefined;
};

function NumberedButton({ hotkey, ...props }: NumberedButtonProps) {
  const shared = {
    ...props,
    type: "button",
    onMouseDown: (event: { preventDefault: () => void }) => {
      event.preventDefault();
    },
  } as const;
  return hotkey === undefined ? (
    <Button {...shared} />
  ) : (
    <HotkeysProvider scope="quick-add" defaultOptions={{ hotkey: { ignoreInputs: false } }}>
      <HotkeyButton hotkey={hotkey} {...shared} />
    </HotkeysProvider>
  );
}

function ChoiceGroup({
  group,
  firstHotkey,
  chosen,
  onChoose,
}: {
  group: TagGroup;
  firstHotkey: number;
  chosen: readonly TagId[];
  onChoose: (chosen: readonly TagId[]) => void;
}) {
  const labelId = useId();
  return (
    <fieldset aria-labelledby={labelId} className="flex min-w-0 flex-wrap items-center gap-1.5">
      <span id={labelId} className="px-1 text-muted-foreground text-xs">
        {group.title}
      </span>
      {group.tags.map(({ id, title, color }, index) => {
        const isChosen = chosen.includes(id);
        return (
          <NumberedButton
            key={id}
            hotkey={TAG_HOTKEYS[firstHotkey + index]}
            size="sm"
            variant={isChosen && color === NO_COLOR ? "secondary" : "outline"}
            aria-pressed={isChosen}
            className={cn("max-w-full", TAG_BUTTON_TINTS[color], isChosen && "ring-2 ring-ring")}
            onClick={() => {
              onChoose(chooseInGroup(group, chosen, isChosen ? null : id));
            }}
          >
            <span className="truncate">{title}</span>
          </NumberedButton>
        );
      })}
    </fieldset>
  );
}

function SubmitButton({ isOnly }: { isOnly: boolean }) {
  return (
    <HotkeyButton
      type="submit"
      variant={isOnly ? "default" : "outline"}
      hotkey="Enter"
      onMouseDown={(event) => {
        event.preventDefault();
      }}
    >
      {isOnly ? "Add" : "Just add"}
    </HotkeyButton>
  );
}

function QuickAdd({
  board,
  boards,
  actions,
  onChooseBoard,
  onOpenBoard,
}: {
  board: Board;
  boards: readonly Board[];
  actions: BoardActions;
  onChooseBoard: (id: BoardId) => void;
  onOpenBoard: () => void;
}) {
  const [title, setTitle] = useState("");
  const [isTitleMissing, setIsTitleMissing] = useState(false);
  const [unsaved, setUnsaved] = useState<readonly TaskFields[]>([]);
  const [chosen, setChosen] = useState<readonly TagId[]>([]);
  const addingGroup = board.tagGroups.at(-1);
  const uncoloredVariant =
    addingGroup?.tags.every(({ color }) => color === NO_COLOR) === true ? "default" : "secondary";
  const choosingGroups = board.tagGroups.slice(0, -1);
  const hotkeysBefore = (group: TagGroup) =>
    board.tagGroups.slice(0, board.tagGroups.indexOf(group)).flatMap(({ tags }) => tags).length;
  const titleRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const addingId = useId();
  useVisibleArea(pageRef);

  const send = (fields: TaskFields) => {
    actions.addTask(fields, () => {
      setUnsaved((current) => [...current, fields]);
    });
  };
  const add = (tagId: TagId | null) => {
    const parsed = TaskTitleSchema.safeParse(title);
    setIsTitleMissing(!parsed.success);
    titleRef.current?.focus();
    if (parsed.success) {
      send({
        title: parsed.data,
        notes: TaskNotesSchema.parse(""),
        link: null,
        snoozedUntil: null,
        columnId: board.defaultColumnId,
        tagIds: [
          ...tagsOf(choosingGroups, chosen).map(({ id }) => id),
          ...(tagId === null ? [] : [tagId]),
        ],
      });
      setTitle("");
      setChosen([]);
    }
  };
  const retry = () => {
    setUnsaved([]);
    for (const fields of unsaved) {
      send(fields);
    }
  };

  return (
    <main
      ref={pageRef}
      data-docked-bottom
      data-unsaved={title.trim() !== "" || unsaved.length > 0 ? "" : undefined}
      className="mx-auto w-full max-w-lg max-md:fixed max-md:inset-x-0 max-md:top-(--visible-top) max-md:h-(--visible-height)"
    >
      <title>{`Add to ${board.title} · Modo`}</title>
      <form
        noValidate
        className="flex h-full flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          add(null);
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3">
          <div className="flex h-14 shrink-0 items-center gap-2">
            <h1 className="me-auto truncate font-heading font-semibold">Add to {board.title}</h1>
            <HotkeyButton
              type="button"
              size="sm"
              variant="ghost"
              hotkey="Escape"
              onClick={onOpenBoard}
            >
              Open board
            </HotkeyButton>
          </div>
          {boards.length > 1 ? (
            <fieldset aria-label="Board" className="flex min-w-0 flex-wrap gap-1.5">
              {boards.map(({ id, title: name }, index) => (
                <NumberedButton
                  key={id}
                  hotkey={BOARD_HOTKEYS[index]}
                  size="sm"
                  variant={id === board.id ? "secondary" : "ghost"}
                  aria-pressed={id === board.id}
                  className="max-w-full"
                  onClick={() => {
                    onChooseBoard(id);
                  }}
                >
                  <span className="truncate">{name}</span>
                </NumberedButton>
              ))}
            </fieldset>
          ) : undefined}
          <div className="flex flex-col gap-1">
            <Input
              ref={titleRef}
              aria-label="Title"
              aria-describedby="quick-add-problem"
              aria-invalid={isTitleMissing ? true : undefined}
              size="lg"
              autoComplete="off"
              enterKeyHint="done"
              placeholder="What needs doing?"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                setIsTitleMissing(false);
              }}
            />
            <p
              id="quick-add-problem"
              aria-live="polite"
              className="min-h-4 px-1 text-destructive-foreground text-xs"
            >
              {isTitleMissing ? "Type a title first" : undefined}
            </p>
          </div>
          {choosingGroups.map((group) => (
            <ChoiceGroup
              key={group.id}
              group={group}
              firstHotkey={hotkeysBefore(group)}
              chosen={chosen}
              onChoose={setChosen}
            />
          ))}
          {addingGroup === undefined ? (
            <p className="text-muted-foreground text-sm">
              Add tags in the board’s settings to get a button for each.
            </p>
          ) : undefined}
          {unsaved.length === 0 ? undefined : (
            <section aria-label="Not saved" className="flex flex-col gap-2 rounded-lg border p-3">
              <p className="font-medium text-sm">Not saved yet</p>
              <ul className="list-inside list-disc text-sm wrap-anywhere">
                {unsaved.map((fields, index) => (
                  // oxlint-disable-next-line react/no-array-index-key -- two can have the same title
                  <li key={index}>{fields.title}</li>
                ))}
              </ul>
              <HotkeyButton type="button" variant="outline" hotkey="Mod+Enter" onClick={retry}>
                Try again
              </HotkeyButton>
            </section>
          )}
        </div>
        <fieldset
          aria-labelledby={addingGroup === undefined ? undefined : addingId}
          className="flex max-h-1/2 min-w-0 shrink-0 flex-wrap items-center gap-1.5 overflow-y-auto border-t p-3 md:border-t-0 md:pt-0"
        >
          {addingGroup === undefined ? undefined : (
            <>
              <span id={addingId} className="w-full px-1 text-muted-foreground text-xs">
                {addingGroup.title}
              </span>
              {addingGroup.tags.map((tag, index) => (
                <NumberedButton
                  key={tag.id}
                  hotkey={TAG_HOTKEYS[hotkeysBefore(addingGroup) + index]}
                  variant={tag.color === NO_COLOR ? uncoloredVariant : "outline"}
                  className={cn("max-w-full", TAG_BUTTON_TINTS[tag.color])}
                  onClick={() => {
                    add(tag.id);
                  }}
                >
                  <PlusIcon />
                  <span className="truncate">{tag.title}</span>
                </NumberedButton>
              ))}
            </>
          )}
          <SubmitButton isOnly={addingGroup === undefined} />
        </fieldset>
      </form>
      <FocusAtOnce target={titleRef} />
    </main>
  );
}

export function QuickAddPage({
  collections,
  actions,
  boardId,
  onChooseBoard,
  onOpenBoard,
}: {
  collections: BoardCollections;
  actions: BoardActions;
  boardId: BoardId | undefined;
  onChooseBoard: (id: BoardId) => void;
  onOpenBoard: (id: BoardId) => void;
}) {
  return (
    <WithBoard collections={collections} boardId={boardId}>
      {({ board, boards }) => (
        <QuickAdd
          board={board}
          boards={boards}
          actions={actions}
          onChooseBoard={(id) => {
            rememberBoard(id);
            onChooseBoard(id);
          }}
          onOpenBoard={() => {
            onOpenBoard(board.id);
          }}
        />
      )}
    </WithBoard>
  );
}
