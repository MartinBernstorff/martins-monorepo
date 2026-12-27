import { CalendarCheck, Heart, ShoppingCart, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Recipe } from "@/entities/recipe";
import type { SyncShoppingList } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { MenuItem, useCloseRecipeMenu } from "@/widgets/recipe-detail";
import { formatDay, type CalendarDate } from "../lib/calendar-date";
import type { RemoveAfterGroceries } from "../model/remove-after-groceries-setting";
import type { Decision } from "../model/swipe-session";
import { ConfirmRemovePick } from "./ConfirmRemovePick";

export function DetailActions({
  recipe,
  onDecide,
  removePick,
  onAddIngredients,
  shoppingList,
  removeAfterGroceries,
}: {
  recipe: Recipe;
  onDecide: ((recipe: Recipe, decision: Decision) => void) | null;
  removePick: { day: CalendarDate; onRemove: () => void } | null;
  onAddIngredients: (() => void) | null;
  shoppingList: SyncShoppingList | null;
  removeAfterGroceries: RemoveAfterGroceries;
}) {
  const closeMenu = useCloseRecipeMenu();
  const [askingRemove, setAskingRemove] = useState(false);

  if (removePick && askingRemove) {
    return (
      <div className="flex flex-col gap-2 p-1">
        <p className="px-2 text-sm">
          Groceries added. Remove {recipe.title} from {formatDay(removePick.day)} in the meal plan?
        </p>
        <div className="grid grid-cols-2 gap-2">
          <HotkeyButton
            hotkey="K"
            variant="outline"
            className="h-12 rounded-xl text-base"
            onClick={() => {
              setAskingRemove(false);
              closeMenu();
            }}
          >
            <CalendarCheck className="size-5" aria-hidden />
            Keep
          </HotkeyButton>
          <HotkeyButton
            hotkey="D"
            variant="destructive"
            className="h-12 rounded-xl text-base"
            onClick={removePick.onRemove}
          >
            <Trash2 className="size-5" aria-hidden />
            Remove
          </HotkeyButton>
        </div>
      </div>
    );
  }

  return (
    <>
      {onDecide && (
        <div className="grid grid-cols-2 gap-2 p-1">
          <HotkeyButton
            hotkey="N"
            variant="outline"
            className="h-12 rounded-xl text-base"
            onClick={() => {
              onDecide(recipe, "no");
            }}
          >
            <X className="size-5 text-rose-500" strokeWidth={3} aria-hidden />
            No
          </HotkeyButton>
          <HotkeyButton
            hotkey="Y"
            variant="outline"
            className="h-12 rounded-xl text-base"
            onClick={() => {
              onDecide(recipe, "yes");
            }}
          >
            <Heart className="size-5 fill-current text-emerald-500" aria-hidden />
            Yes
          </HotkeyButton>
        </div>
      )}
      {removePick && (
        <>
          {onAddIngredients && (
            <MenuItem
              hotkey="A"
              aria-label={
                shoppingList ? `Add to groceries (${shoppingList.Name})` : "Add to groceries"
              }
              disabled={shoppingList === null}
              onClick={() => {
                onAddIngredients();
                if (removeAfterGroceries === "always") removePick.onRemove();
                else if (removeAfterGroceries === "ask") setAskingRemove(true);
                else closeMenu();
              }}
            >
              <ShoppingCart aria-hidden />
              Add to groceries
            </MenuItem>
          )}
          <ConfirmRemovePick
            title={recipe.title}
            day={removePick.day}
            side="top"
            trigger={
              <MenuItem hotkey="D" className="text-destructive hover:text-destructive">
                <Trash2 aria-hidden />
                Remove from meal plan
              </MenuItem>
            }
            onConfirm={removePick.onRemove}
          />
        </>
      )}
    </>
  );
}
