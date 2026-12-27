import { useHotkeys } from "@tanstack/react-hotkeys";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { ShoppingListItemNameSchema, type ShoppingListItemName } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Kbd } from "@/shared/ui/kbd";
import { editedName } from "../model/shopping-list";

export function AddItemForm({
  disabled,
  hotkeysEnabled,
  onAdd,
}: {
  disabled: boolean;
  hotkeysEnabled: boolean;
  onAdd: (name: ShoppingListItemName) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(ShoppingListItemNameSchema.parse(""));
  const name = editedName(draft);

  useHotkeys(
    [
      {
        hotkey: "A",
        callback: () => {
          inputRef.current?.focus();
        },
      },
    ],
    { enabled: hotkeysEnabled && !disabled },
  );

  return (
    <form
      className="flex shrink-0 items-center gap-2 border-t px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (name === null) return;
        onAdd(name);
        setDraft(ShoppingListItemNameSchema.parse(""));
      }}
    >
      <div className="relative min-w-0 flex-1">
        <Input
          ref={inputRef}
          aria-label="New item"
          placeholder="Add an item"
          className="peer pr-9"
          enterKeyHint="done"
          autoComplete="off"
          disabled={disabled}
          value={draft}
          onKeyDown={(event) => {
            if (event.key === "Escape") event.currentTarget.blur();
          }}
          onChange={(event) => {
            setDraft(ShoppingListItemNameSchema.parse(event.currentTarget.value));
          }}
        />
        <Kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 peer-focus:hidden pointer-coarse:hidden">
          A
        </Kbd>
      </div>
      <Button
        type="submit"
        size="icon"
        className="shrink-0 rounded-lg"
        aria-label="Add"
        disabled={disabled || name === null}
      >
        <Plus aria-hidden />
      </Button>
    </form>
  );
}
