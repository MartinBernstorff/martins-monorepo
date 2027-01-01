// oxlint-disable jsx-a11y/prefer-tag-over-role -- the combobox pattern; <select> and <datalist> can't show groups with actions
import { isSnoozed } from "@martins-monorepo/modo-model";
import type { Board, BoardId, Column, Task } from "@martins-monorepo/modo-model";
import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
  cn,
} from "@martins-monorepo/ui-lib";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { ClockIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import type { RefObject } from "react";

import { searchTasks } from "../model/search.ts";
import { FocusAtOnce } from "./focus-at-once.tsx";

type SearchProps = {
  boards: readonly Board[];
  columns: readonly Column[];
  tasks: readonly Task[];
  currentId: BoardId;
  now: Date;
  onEdit: (task: Task) => void;
  onFocus: (task: Task) => void;
  onDelete: (task: Task) => void;
  onClose: () => void;
};

const scrollIntoView = (element: HTMLElement | null) => {
  element?.scrollIntoView({ block: "nearest" });
};

function Search({
  boards,
  columns,
  tasks,
  currentId,
  now,
  onEdit,
  onFocus,
  onDelete,
  onClose,
  inputRef,
}: SearchProps & { inputRef: RefObject<HTMLInputElement | null> }) {
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<Task["id"] | null>(null);
  const listId = useId();
  const groups = searchTasks(query, currentId, { boards, columns, tasks });
  const results = groups.flatMap((group) => group.tasks);
  const selected = results.find(({ id }) => id === selectedId) ?? results[0];
  const optionId = (task: Task) => `${listId}-${task.id}`;

  const select = (offset: 1 | -1) => {
    const index = selected === undefined ? 0 : results.indexOf(selected) + offset;
    setSelectedId(results.at(index % results.length)?.id ?? null);
  };
  const act = (action: (task: Task) => void) => () => {
    if (selected !== undefined) {
      action(selected);
    }
  };
  useHotkey("ArrowDown", () => select(1), { capture: true });
  useHotkey("ArrowUp", () => select(-1), { capture: true });

  return (
    <>
      <DialogHeader>
        <DialogTitle>Search</DialogTitle>
      </DialogHeader>
      <div className="px-6 pb-3">
        <Input
          ref={inputRef}
          role="combobox"
          aria-label="Search titles and notes"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={selected === undefined ? undefined : optionId(selected)}
          autoComplete="off"
          placeholder="Search titles and notes"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setSelectedId(null);
          }}
        />
      </div>
      <div
        id={listId}
        role="listbox"
        aria-label="Tasks"
        className="h-80 overflow-y-auto border-t px-3 py-2"
      >
        {results.length === 0 ? (
          <p className="p-3 text-muted-foreground text-sm">No tasks match</p>
        ) : undefined}
        {groups.map(({ column, label, tasks: found }) => (
          <div key={column.id} role="group" aria-label={label} className="pb-2">
            <p aria-hidden="true" className="px-3 py-1 font-medium text-muted-foreground text-xs">
              {label}
            </p>
            {found.map((task) => (
              <button
                key={task.id}
                ref={task === selected ? scrollIntoView : undefined}
                type="button"
                id={optionId(task)}
                role="option"
                aria-selected={task === selected}
                tabIndex={-1}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-1.5 text-left text-sm hover:bg-accent",
                  task === selected && "bg-accent ring-1 ring-ring/40",
                )}
                onClick={() => {
                  onEdit(task);
                }}
              >
                <span className="truncate">{task.title}</span>
                {isSnoozed(task, now) ? (
                  <ClockIcon aria-label="Snoozed" className="size-3.5 shrink-0 opacity-60" />
                ) : undefined}
              </button>
            ))}
          </div>
        ))}
      </div>
      <DialogFooter>
        <HotkeyButton className="sm:me-auto" variant="outline" hotkey="Escape" onClick={onClose}>
          Close
        </HotkeyButton>
        <HotkeyButton
          variant="destructive-ghost"
          hotkey="Shift+D"
          disabled={selected === undefined}
          onClick={act(onDelete)}
        >
          Delete
        </HotkeyButton>
        <HotkeyButton
          variant="outline"
          hotkey="Shift+W"
          disabled={selected === undefined}
          onClick={act(onFocus)}
        >
          Focus
        </HotkeyButton>
        <HotkeyButton hotkey="Enter" disabled={selected === undefined} onClick={act(onEdit)}>
          Edit
        </HotkeyButton>
      </DialogFooter>
    </>
  );
}

const isComposerClosed = () => document.querySelector("[data-docked-bottom]") === null;

export function SearchDialog(props: SearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          props.onClose();
        }
      }}
    >
      <DialogPopup
        initialFocus={inputRef}
        finalFocus={isComposerClosed}
        showCloseButton={false}
        className="sm:max-w-xl"
      >
        <HotkeysProvider
          scope="search"
          exclusive
          defaultOptions={{ hotkey: { ignoreInputs: false } }}
        >
          <Search {...props} inputRef={inputRef} />
          <FocusAtOnce target={inputRef} />
        </HotkeysProvider>
      </DialogPopup>
    </Dialog>
  );
}
