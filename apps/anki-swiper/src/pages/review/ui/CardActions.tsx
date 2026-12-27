import { Archive, FilePenLine, Undo2 } from "lucide-react";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import type { ObsidianUrl } from "../lib/obsidian-link";

const BUTTON_CLASS = "h-full min-w-0 gap-2 rounded-xl px-1 shadow-sm";

export function CardActions({
  hasCard,
  obsidianUrl,
  disabled,
  canUndo,
  onSuspend,
  onUndo,
}: {
  hasCard: boolean;
  obsidianUrl: ObsidianUrl | null;
  disabled: boolean;
  canUndo: boolean;
  onSuspend: () => void;
  onUndo: () => void;
}) {
  return (
    <div className="mt-2 grid h-26 grid-cols-3 gap-2">
      <HotkeyButton
        hotkey="Z"
        variant="outline"
        className={BUTTON_CLASS}
        disabled={!canUndo}
        onClick={onUndo}
      >
        <Undo2 aria-hidden className="size-6.5" />
        <span className="sr-only">Undo</span>
      </HotkeyButton>
      <HotkeyButton
        hotkey="E"
        variant="outline"
        className={BUTTON_CLASS}
        disabled={obsidianUrl === null}
        onClick={() => {
          if (obsidianUrl !== null) window.location.assign(obsidianUrl);
        }}
      >
        <FilePenLine aria-hidden className="size-6.5" />
        <span className="sr-only">Edit</span>
      </HotkeyButton>
      <HotkeyButton
        hotkey="S"
        variant="outline"
        className={BUTTON_CLASS}
        disabled={disabled || !hasCard}
        onClick={onSuspend}
      >
        <Archive aria-hidden className="size-6.5" />
        <span className="sr-only">Suspend</span>
      </HotkeyButton>
    </div>
  );
}
