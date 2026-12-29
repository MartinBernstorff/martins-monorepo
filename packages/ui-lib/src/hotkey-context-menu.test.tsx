import { useHotkey } from "@tanstack/react-hotkeys";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import {
  ContextMenu,
  ContextMenuTrigger,
  HotkeyContextMenuItem,
  HotkeyContextMenuPopup,
} from "./index.ts";

function Page({ onRename, onPageKey }: { onRename: () => void; onPageKey: () => void }) {
  useHotkey("R", onPageKey);
  useHotkey("Escape", onPageKey);
  return (
    <ContextMenu>
      <ContextMenuTrigger>Topic</ContextMenuTrigger>
      <HotkeyContextMenuPopup>
        <HotkeyContextMenuItem hotkey="R" onClick={onRename}>
          Rename
        </HotkeyContextMenuItem>
      </HotkeyContextMenuPopup>
    </ContextMenu>
  );
}

async function openMenu() {
  const user = userEvent.setup();
  const onRename = vi.fn<() => void>();
  const onPageKey = vi.fn<() => void>();
  render(<Page onRename={onRename} onPageKey={onPageKey} />);
  await user.pointer({ keys: "[MouseRight]", target: screen.getByText("Topic") });
  await screen.findByRole("menu");
  return { user, onRename, onPageKey };
}

async function menuToClose() {
  await waitFor(() => {
    expect(screen.queryByRole("menu")).toBeNull();
  });
}

test("a hotkey picks the item, closes the menu and leaves the page's hotkeys alone", async () => {
  const { user, onRename, onPageKey } = await openMenu();
  await user.keyboard("r");
  await menuToClose();
  expect(onRename).toHaveBeenCalledOnce();
  expect(onPageKey).not.toHaveBeenCalled();
});

test("Escape only closes the menu", async () => {
  const { user, onRename, onPageKey } = await openMenu();
  await user.keyboard("{Escape}");
  await menuToClose();
  expect(onRename).not.toHaveBeenCalled();
  expect(onPageKey).not.toHaveBeenCalled();
});
