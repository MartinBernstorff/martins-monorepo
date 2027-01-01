import { BoardIdSchema } from "@martins-monorepo/modo-model";
import type { Board, BoardId } from "@martins-monorepo/modo-model";
import { HotkeyButton, PickerPopover } from "@martins-monorepo/ui-lib";
import { useHotkey } from "@tanstack/react-hotkeys";
import {
  ChevronsUpDownIcon,
  Columns3Icon,
  MoonIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  ZapIcon,
} from "lucide-react";
import { useState } from "react";

import type { BoardCollections } from "../api/collections.ts";
import { FreshnessNotice } from "./freshness-notice.tsx";

const NEW_BOARD = "new";

export type HeaderDialog = "task" | "column" | "settings" | "board";

export function BoardHeader({
  board,
  boards,
  snoozedCount,
  showsSnoozed,
  freshness,
  onToggleSnoozed,
  onOpen,
  onSearch,
  onOpenBoard,
  onQuickAdd,
}: {
  board: Board;
  boards: readonly Board[];
  snoozedCount: number;
  showsSnoozed: boolean;
  freshness: BoardCollections["freshness"];
  onToggleSnoozed: () => void;
  onOpen: (dialog: HeaderDialog) => void;
  onSearch: () => void;
  onOpenBoard: (id: BoardId) => void;
  onQuickAdd: () => void;
}) {
  const [switcher, setSwitcher] = useState<Element | null>(null);
  useHotkey("Shift+B", () => {
    onOpen("board");
  });
  const label = "max-lg:sr-only";
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-1 border-b p-2">
      <h1 className="me-auto min-w-0 font-heading">
        <HotkeyButton
          variant="ghost"
          hotkey="B"
          aria-label={`Board: ${board.title}`}
          className="max-w-full font-semibold text-base"
          onClick={(event) => {
            setSwitcher(event.currentTarget);
          }}
        >
          <span className="truncate">{board.title}</span>
          <ChevronsUpDownIcon />
        </HotkeyButton>
      </h1>
      <FreshnessNotice freshness={freshness} />
      <PickerPopover
        open={switcher !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setSwitcher(null);
          }
        }}
        anchor={switcher}
        placeholder="Switch board…"
        numberHotkeys
        options={[
          ...boards.map(({ id, title }) => ({ value: String(id), label: title })),
          { value: NEW_BOARD, label: "New board…", leading: <PlusIcon className="size-4" /> },
        ]}
        selected={[board.id]}
        onPick={(value) => {
          const id = BoardIdSchema.safeParse(value);
          if (id.success) {
            onOpenBoard(id.data);
          } else if (value === NEW_BOARD) {
            onOpen("board");
          }
        }}
      />
      <HotkeyButton variant="ghost" hotkey="/" onClick={onSearch}>
        <SearchIcon />
        <span className={label}>Search</span>
      </HotkeyButton>
      <HotkeyButton
        variant={showsSnoozed ? "secondary" : "ghost"}
        hotkey="S"
        aria-pressed={showsSnoozed}
        aria-label={`Show snoozed tasks (${snoozedCount})`}
        onClick={onToggleSnoozed}
      >
        <MoonIcon />
        <span className={label}>Snoozed</span>
        <span className="tabular-nums">{snoozedCount}</span>
      </HotkeyButton>
      <HotkeyButton
        variant="ghost"
        hotkey=","
        onClick={() => {
          onOpen("settings");
        }}
      >
        <SettingsIcon />
        <span className={label}>Settings</span>
      </HotkeyButton>
      <HotkeyButton
        variant="ghost"
        hotkey="Shift+C"
        onClick={() => {
          onOpen("column");
        }}
      >
        <Columns3Icon />
        <span className={label}>New column</span>
      </HotkeyButton>
      <HotkeyButton variant="ghost" hotkey="Q" onClick={onQuickAdd}>
        <ZapIcon />
        <span className={label}>Quick add</span>
      </HotkeyButton>
      <HotkeyButton
        hotkey="C"
        onClick={() => {
          onOpen("task");
        }}
      >
        <PlusIcon />
        <span className={label}>New task</span>
      </HotkeyButton>
    </header>
  );
}
