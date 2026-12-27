import { Trash2 } from "lucide-react";
import { useState } from "react";
import type { Count } from "@/shared/lib/count";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/shared/ui/popover";

export function ClearChecked({
  count,
  disabled,
  onConfirm,
}: {
  count: Count;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  const items = `${count} checked ${count === 1 ? "item" : "items"}`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <HotkeyButton
            hotkey="X"
            variant="ghost"
            className="text-muted-foreground"
            disabled={disabled}
          />
        }
      >
        <Trash2 aria-hidden />
        Clear
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-64">
        <PopoverHeader>
          <PopoverTitle>Clear {items}?</PopoverTitle>
          <PopoverDescription>They are deleted from the list in Recipe Keeper.</PopoverDescription>
        </PopoverHeader>
        <HotkeyButton
          hotkey="X"
          variant="destructive"
          size="sm"
          className="self-end"
          onClick={() => {
            setOpen(false);
            onConfirm();
          }}
        >
          <Trash2 aria-hidden />
          Clear
        </HotkeyButton>
      </PopoverContent>
    </Popover>
  );
}
