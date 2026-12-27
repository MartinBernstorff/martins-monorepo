import { Trash2 } from "lucide-react";
import { useState, type ReactElement } from "react";
import type { RecipeText } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/shared/ui/popover";
import { formatDay, type CalendarDate } from "../lib/calendar-date";

export function ConfirmRemovePick({
  title,
  day,
  trigger,
  side,
  onConfirm,
}: {
  title: RecipeText;
  day: CalendarDate;
  trigger: ReactElement;
  side: "top" | "bottom";
  onConfirm: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent side={side} align="end" className="w-64">
        <PopoverHeader>
          <PopoverTitle>Remove from the meal plan?</PopoverTitle>
          <PopoverDescription>
            {title} is removed from {formatDay(day)} in Recipe Keeper, and no longer keeps the
            recipe out of the deck.
          </PopoverDescription>
        </PopoverHeader>
        <HotkeyButton
          hotkey="D"
          variant="destructive"
          size="sm"
          className="self-end"
          onClick={() => {
            setOpen(false);
            onConfirm();
          }}
        >
          <Trash2 aria-hidden />
          Remove
        </HotkeyButton>
      </PopoverContent>
    </Popover>
  );
}
