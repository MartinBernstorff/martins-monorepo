import type { Task } from "@martins-monorepo/modo-model";
import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { useState } from "react";
import type { RefObject } from "react";

import { FocusAtOnce } from "./focus-at-once.tsx";

export type Search = { query: string; selectedId: Task["id"] | null };

type SearchBarProps = {
  search: Search;
  isFiltering: boolean;
  results: readonly Task[];
  selected: Task | undefined;
  otherBoardsCount: number;
  inputRef: RefObject<HTMLInputElement | null>;
  onSearch: (search: Search) => void;
  onEdit: (task: Task) => void;
  onFocus: (task: Task) => void;
  onDelete: (task: Task) => void;
  onClose: () => void;
};

const countTasks = (count: number) => `${count} ${count === 1 ? "task" : "tasks"}`;

function SearchControls({
  search,
  isFiltering,
  results,
  selected,
  otherBoardsCount,
  inputRef,
  onSearch,
  onEdit,
  onFocus,
  onDelete,
  onClose,
}: SearchBarProps) {
  const select = (offset: 1 | -1) => {
    const start = offset === 1 ? -1 : 0;
    const index = (selected === undefined ? start : results.indexOf(selected)) + offset;
    onSearch({ ...search, selectedId: results.at(index % results.length)?.id ?? null });
  };
  const act = (action: (task: Task) => void) => () => {
    if (selected !== undefined) {
      action(selected);
    }
  };
  useHotkey("ArrowDown", () => select(1), { capture: true });
  useHotkey("ArrowUp", () => select(-1), { capture: true });
  const elsewhere =
    isFiltering && otherBoardsCount > 0 ? ` · ${otherBoardsCount} on other boards` : "";

  return (
    <>
      <div className="flex items-center gap-3">
        <Input
          ref={inputRef}
          type="search"
          aria-label="Search titles and notes"
          autoComplete="off"
          placeholder="Search titles and notes"
          value={search.query}
          onChange={(event) => {
            onSearch({ query: event.target.value, selectedId: null });
          }}
        />
        <output className="shrink-0 text-muted-foreground text-xs tabular-nums">
          {`${countTasks(results.length)}${elsewhere}`}
        </output>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <HotkeyButton
          className="me-auto"
          size="sm"
          variant="outline"
          hotkey="Escape"
          onClick={onClose}
        >
          Close
        </HotkeyButton>
        <HotkeyButton
          size="sm"
          variant="destructive-ghost"
          hotkey="Shift+D"
          disabled={selected === undefined}
          onClick={act(onDelete)}
        >
          Delete
        </HotkeyButton>
        <HotkeyButton
          size="sm"
          variant="outline"
          hotkey="Shift+W"
          disabled={selected === undefined}
          onClick={act(onFocus)}
        >
          Focus
        </HotkeyButton>
        <HotkeyButton
          size="sm"
          hotkey="Enter"
          disabled={selected === undefined}
          onClick={act(onEdit)}
        >
          Edit
        </HotkeyButton>
      </div>
    </>
  );
}

export function SearchBar(props: SearchBarProps) {
  const [hasFocus, setHasFocus] = useState(true);
  useHotkey("Escape", props.onClose, { enabled: !hasFocus, conflictBehavior: "allow" });
  return (
    <search
      aria-label="Tasks"
      data-docked-bottom
      className="fixed inset-x-0 bottom-0 z-40 flex flex-col gap-3 border-t bg-popover p-3 text-popover-foreground shadow-lg sm:inset-x-auto sm:bottom-5 sm:left-1/2 sm:w-lg sm:-translate-x-1/2 sm:rounded-xl sm:border"
      onFocus={() => {
        setHasFocus(true);
      }}
      onBlur={(event) => {
        setHasFocus(event.currentTarget.contains(event.relatedTarget));
      }}
    >
      <HotkeysProvider
        scope="search"
        exclusive
        enabled={hasFocus}
        defaultOptions={{ hotkey: { ignoreInputs: false } }}
      >
        <SearchControls {...props} />
        <FocusAtOnce target={props.inputRef} />
      </HotkeysProvider>
    </search>
  );
}
