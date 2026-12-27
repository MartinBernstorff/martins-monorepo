import type { Hotkey } from "@tanstack/react-hotkeys";
import { CalendarHeart, GripVertical, Trash2 } from "lucide-react";
import { Reorder, useDragControls } from "motion/react";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import type { EntityId } from "@/shared/api";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { formatDay, type CalendarDate } from "../lib/calendar-date";
import { ROW_HOTKEYS } from "../lib/row-hotkeys";
import type { PlannedMeal } from "../model/meal-plan";
import type { Recipe } from "@/entities/recipe";
import { ConfirmRemovePick } from "./ConfirmRemovePick";
import { RecipeThumbnail } from "./RecipeThumbnail";

export type PickedRecipe = PlannedMeal & { recipe: Recipe | null };

export function PicksSheet({
  picks,
  open,
  onOpenChange,
  onOpenRecipe,
  onRemove,
  onReorder,
  disabled,
}: {
  picks: readonly PickedRecipe[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenRecipe: (pick: PickedRecipe) => void;
  onRemove: (pick: PickedRecipe) => void;
  onReorder: (order: readonly EntityId[]) => Promise<void>;
  disabled: boolean;
}) {
  const [dragOrder, setDragOrder] = useState<readonly EntityId[] | null>(null);
  const byId = new Map(picks.map((pick) => [pick.meal.Id, pick]));
  const rows = (dragOrder ?? picks.map((pick) => pick.meal.Id)).flatMap((id) => {
    const pick = byId.get(id);
    return pick === undefined ? [] : [pick];
  });

  function commit(order: readonly EntityId[]): void {
    setDragOrder(order);
    void onReorder(order).finally(() => {
      setDragOrder((current) => (current === order ? null : current));
    });
  }

  function moveByKey(index: number, event: KeyboardEvent): void {
    const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    const target = index + offset;
    const row = rows[index];
    const other = rows[target];
    if (offset === 0 || row === undefined || other === undefined) return;
    event.preventDefault();
    const order = rows.map((pick) => pick.meal.Id);
    order[index] = other.meal.Id;
    order[target] = row.meal.Id;
    commit(order);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <HotkeyButton
        hotkey="H"
        variant="outline"
        className="relative size-12 rounded-full shadow-md"
        showHotkeyHint={false}
        aria-label={`${picks.length} meals planned`}
        disabled={disabled}
        onClick={() => {
          onOpenChange(true);
        }}
      >
        <CalendarHeart className="size-6 text-sky-500" strokeWidth={2.5} aria-hidden />
        <span
          className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-muted-foreground px-1 text-xs font-semibold text-background tabular-nums"
          aria-hidden
        >
          {picks.length}
        </span>
      </HotkeyButton>
      <SheetContent side="bottom" className="mx-auto max-h-[85dvh] max-w-md rounded-t-3xl">
        <SheetHeader className="pb-0">
          <SheetTitle>Picked recipes</SheetTitle>
          <SheetDescription>
            Your Recipe Keeper meal plan, past days included. Saying yes plans a recipe on the first
            day from today on without a meal.
          </SheetDescription>
        </SheetHeader>
        <Reorder.Group
          axis="y"
          values={rows.map((pick) => pick.meal.Id)}
          onReorder={setDragOrder}
          className="flex min-h-0 flex-col gap-1 overflow-y-auto px-2 pb-6"
        >
          {rows.map((pick, index) => (
            <PickItem
              key={pick.meal.Id}
              id={pick.meal.Id}
              title={pick.meal.Title}
              onDrop={() => {
                if (dragOrder !== null) commit(dragOrder);
              }}
              onHandleKeyDown={(event) => {
                moveByKey(index, event);
              }}
            >
              <PickRow
                pick={pick}
                day={picks[index]?.day ?? pick.day}
                hotkey={ROW_HOTKEYS[index]}
                onClick={
                  pick.recipe === null
                    ? null
                    : () => {
                        onOpenRecipe(pick);
                      }
                }
              />
              <ConfirmRemovePick
                title={pick.meal.Title}
                day={pick.day}
                side="bottom"
                trigger={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 text-muted-foreground"
                    aria-label={`Remove ${pick.meal.Title} from the meal plan`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                }
                onConfirm={() => {
                  onRemove(pick);
                }}
              />
            </PickItem>
          ))}
          {picks.length === 0 && (
            <li className="py-6 text-center text-muted-foreground">
              No meals planned. Swipe right to plan one.
            </li>
          )}
        </Reorder.Group>
      </SheetContent>
    </Sheet>
  );
}

function PickItem({
  id,
  title,
  onDrop,
  onHandleKeyDown,
  children,
}: {
  id: EntityId;
  title: PickedRecipe["meal"]["Title"];
  onDrop: () => void;
  onHandleKeyDown: (event: KeyboardEvent) => void;
  children: ReactNode;
}) {
  const controls = useDragControls();
  return (
    <Reorder.Item
      value={id}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative flex items-center gap-1 bg-popover"
    >
      <Button
        variant="ghost"
        size="icon"
        className="shrink-0 cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
        aria-label={`Move ${title}. Arrow up and down move it.`}
        onPointerDown={(event) => {
          controls.start(event);
        }}
        onKeyDown={onHandleKeyDown}
      >
        <GripVertical aria-hidden />
      </Button>
      {children}
    </Reorder.Item>
  );
}

function PickRow({
  pick: { meal, recipe },
  day,
  hotkey,
  onClick,
}: {
  pick: PickedRecipe;
  day: CalendarDate;
  hotkey: Hotkey | undefined;
  onClick: (() => void) | null;
}) {
  const className = "h-auto min-w-0 flex-1 justify-start gap-3 rounded-xl p-2 text-left";
  const content = (
    <>
      <RecipeThumbnail recipe={recipe} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{meal.Title}</span>
        <span className="text-xs font-normal text-muted-foreground">{formatDay(day)}</span>
      </span>
    </>
  );

  if (hotkey === undefined || onClick === null) {
    return (
      <Button
        variant="ghost"
        className={className}
        disabled={onClick === null}
        onClick={onClick ?? undefined}
      >
        {content}
      </Button>
    );
  }
  return (
    <HotkeyButton hotkey={hotkey} variant="ghost" className={className} onClick={onClick}>
      {content}
    </HotkeyButton>
  );
}
