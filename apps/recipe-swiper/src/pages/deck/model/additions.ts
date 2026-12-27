import type { EntityId, EpochMs, SyncMeal, SyncShoppingListItem } from "@/shared/api";
import { ADDED_LOG_ID } from "@/entities/shopping-list";
import type { Recipe } from "@/entities/recipe";
import { fromMealDate, nextDay, startOfDay } from "../lib/calendar-date";
import { weeksAfter, type Weeks } from "./cooldowns";
import { latestEntries, logList } from "./log-list";

const additions = logList(ADDED_LOG_ID, "additions");

export const additionsCollection = additions.collection;
export const recordAddition = additions.record;
export const removeAdditionEntries = additions.remove;

export function recipesWithAddedIngredients({
  entries,
  meals,
  recipes,
  yesWeeks,
  now,
}: {
  entries: readonly SyncShoppingListItem[];
  meals: readonly SyncMeal[];
  recipes: readonly Recipe[];
  yesWeeks: Weeks;
  now: EpochMs;
}): Set<EntityId> {
  const mealsByTitle = Map.groupBy(meals, (meal) => meal.Title);
  const titles = new Map(recipes.map((recipe) => [recipe.id, recipe.title]));
  return new Set(
    [...latestEntries(entries)].flatMap(([recipeId, addedAt]) => {
      const title = titles.get(recipeId);
      const plannedSince = (title === undefined ? [] : (mealsByTitle.get(title) ?? []))
        .map((meal) => fromMealDate(meal.MealDate))
        .filter((day) => startOfDay(nextDay(day)) > addedAt)
        .toSorted();
      const first = plannedSince[0];
      const start = first === undefined ? addedAt : startOfDay(first);
      return now < weeksAfter(start, yesWeeks) ? [recipeId] : [];
    }),
  );
}
