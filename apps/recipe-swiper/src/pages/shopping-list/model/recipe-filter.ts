import { z } from "zod";
import { EntityIdSchema, type RecipeText, type SyncShoppingListItem } from "@/shared/api";
import { countOf, type Count } from "@/shared/lib/count";
import { DisplayTextSchema, type DisplayText } from "@/shared/lib/display-text";

export const RecipeFilterSchema = z.union([z.enum(["all", "by-hand"]), EntityIdSchema]);
export type RecipeFilter = z.infer<typeof RecipeFilterSchema>;

export type RecipeFilterOption = { value: RecipeFilter; label: DisplayText; count: Count };

function matches(item: SyncShoppingListItem, filter: RecipeFilter): boolean {
  if (filter === "all") return true;
  if (filter === "by-hand") return item.RecipeId === null;
  return item.RecipeId === filter;
}

export function filterItems(
  items: readonly SyncShoppingListItem[],
  filter: RecipeFilter,
): SyncShoppingListItem[] {
  return items.filter((item) => matches(item, filter));
}

export function recipeFilterOptions(
  items: readonly SyncShoppingListItem[],
  titleOf: (item: SyncShoppingListItem) => RecipeText | null,
): RecipeFilterOption[] {
  const unchecked = items.filter((item) => !item.IsChecked);
  const option = (value: RecipeFilter, label: RecipeText | DisplayText): RecipeFilterOption => ({
    value,
    label: DisplayTextSchema.parse(label),
    count: countOf(unchecked.filter((item) => matches(item, value))),
  });
  const gone = DisplayTextSchema.parse("Recipe no longer in Recipe Keeper");
  const recipes = new Map(
    items.flatMap((item) =>
      item.RecipeId === null ? [] : [[item.RecipeId, titleOf(item) ?? gone] as const],
    ),
  );
  const byRecipe = [...recipes]
    .map(([id, title]) => option(id, title))
    .toSorted((a, b) => a.label.localeCompare(b.label));
  const byHand = items.some((item) => item.RecipeId === null)
    ? [option("by-hand", DisplayTextSchema.parse("Added by hand"))]
    : [];
  return [option("all", DisplayTextSchema.parse("All items")), ...byRecipe, ...byHand];
}

export function effectiveRecipeFilter(
  chosen: RecipeFilter,
  options: readonly RecipeFilterOption[],
): RecipeFilter {
  return options.some((option) => option.value === chosen) ? chosen : "all";
}
