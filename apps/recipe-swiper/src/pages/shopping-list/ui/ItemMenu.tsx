import type { Hotkey } from "@tanstack/react-hotkeys";
import { BookOpen, Check, Ellipsis, Pencil, Tag } from "lucide-react";
import { useState } from "react";
import {
  ShoppingListItemNameSchema,
  type EntityId,
  type ShoppingListItemName,
  type SyncShoppingListCategory,
  type SyncShoppingListItem,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/shared/ui/popover";
import { editedName } from "../model/shopping-list";

const CATEGORY_HOTKEYS = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "0",
  "Q",
  "W",
  "E",
  "R",
  "T",
  "Y",
  "U",
  "I",
  "O",
  "P",
  "A",
  "S",
  "D",
  "F",
  "G",
  "H",
  "J",
  "K",
  "L",
  "Z",
  "X",
  "C",
  "V",
  "B",
  "N",
  "M",
] as const satisfies readonly Hotkey[];

type View = "menu" | "category" | "edit";

export function ItemMenu({
  item,
  category,
  categories,
  open,
  onOpenChange,
  selected,
  onMove,
  onRename,
  onShowRecipe,
}: {
  item: SyncShoppingListItem;
  category: SyncShoppingListCategory;
  categories: readonly SyncShoppingListCategory[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: boolean;
  onMove: (categoryId: EntityId) => void;
  onRename: (name: ShoppingListItemName) => void;
  onShowRecipe: (() => void) | null;
}) {
  const [view, setView] = useState<View>("menu");

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setView("menu");
        onOpenChange(next);
      }}
    >
      <PopoverTrigger
        aria-label={`More for ${item.Name}`}
        render={
          selected ? (
            <HotkeyButton
              hotkey="Enter"
              variant="ghost"
              size="icon"
              showHotkeyHint={false}
              className="shrink-0 text-muted-foreground"
            />
          ) : (
            <Button variant="ghost" size="icon" className="shrink-0 text-muted-foreground" />
          )
        }
      >
        <Ellipsis aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-[70dvh] w-72 overflow-y-auto">
        <PopoverTitle className="truncate">{item.Name}</PopoverTitle>
        {view === "menu" && (
          <div className="flex flex-col gap-1">
            <HotkeyButton
              hotkey="C"
              variant="ghost"
              className="justify-start"
              // oxlint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              onClick={() => {
                setView("category");
              }}
            >
              <Tag aria-hidden />
              Category
              <span className="ml-auto truncate text-muted-foreground">{category.Name}</span>
            </HotkeyButton>
            <HotkeyButton
              hotkey="E"
              variant="ghost"
              className="justify-start"
              onClick={() => {
                setView("edit");
              }}
            >
              <Pencil aria-hidden />
              Edit
              <span className="ml-auto" />
            </HotkeyButton>
            {onShowRecipe && (
              <HotkeyButton
                hotkey="R"
                variant="ghost"
                className="justify-start"
                onClick={() => {
                  onOpenChange(false);
                  onShowRecipe();
                }}
              >
                <BookOpen aria-hidden />
                Recipe
                <span className="ml-auto" />
              </HotkeyButton>
            )}
          </div>
        )}
        {view === "category" && (
          <div className="flex flex-col gap-0.5">
            {categories.map((option, index) => {
              const current = option.Id === category.Id;
              const hotkey = CATEGORY_HOTKEYS[index];
              const content = (
                <>
                  <Check className={cn(!current && "invisible")} aria-hidden />
                  <span className="truncate">{option.Name}</span>
                  <span className="ml-auto" />
                </>
              );
              const onClick = () => {
                onOpenChange(false);
                if (!current) onMove(option.Id);
              };
              return hotkey === undefined ? (
                <Button key={option.Id} variant="ghost" className="justify-start" onClick={onClick}>
                  {content}
                </Button>
              ) : (
                <HotkeyButton
                  key={option.Id}
                  hotkey={hotkey}
                  variant="ghost"
                  className="justify-start"
                  // oxlint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus={current}
                  aria-pressed={current}
                  onClick={onClick}
                >
                  {content}
                </HotkeyButton>
              );
            })}
          </div>
        )}
        {view === "edit" && (
          <EditForm
            name={item.Name}
            onSave={(name) => {
              onOpenChange(false);
              if (name !== item.Name) onRename(name);
            }}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}

function EditForm({
  name,
  onSave,
}: {
  name: ShoppingListItemName;
  onSave: (name: ShoppingListItemName) => void;
}) {
  const [draft, setDraft] = useState(name);
  const saved = editedName(draft);
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (saved !== null) onSave(saved);
      }}
    >
      <Input
        aria-label="Item"
        value={draft}
        // oxlint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        onFocus={(event) => {
          event.currentTarget.select();
        }}
        onChange={(event) => {
          setDraft(ShoppingListItemNameSchema.parse(event.target.value));
        }}
      />
      <HotkeyButton
        type="submit"
        hotkey="Enter"
        size="sm"
        className="self-end"
        disabled={saved === null}
      >
        Save
      </HotkeyButton>
    </form>
  );
}
