import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  MAX_RATING,
  MIN_RATING,
  nowEpochMs,
  RatingSchema,
  type EpochMs,
  type EntityId,
  type Rating,
  type RecipeText,
  type Session,
  type SyncShoppingList,
} from "@/shared/api";
import {
  addShoppingListItems,
  refreshGroceries,
  removeShoppingListItems,
  ShoppingListPushError,
  type PushedShoppingListItem,
} from "@/entities/shopping-list";
import { formatDay, type CalendarDate } from "../lib/calendar-date";
import { countOf, type Count } from "@/shared/lib/count";
import { DisplayTextSchema, type DisplayText } from "@/shared/lib/display-text";
import { shoppingListNames } from "../lib/shopping-list-names";
import { RecipeChangedElsewhereError, recipesStore, stars, type Recipe } from "@/entities/recipe";
import type { Decision } from "./decision";
import type { GroceriesOnPick } from "./groceries-setting";
import { MealPlanError, planMeal, removeMeal } from "./meal-plan";
import { recordAddition, removeAdditionEntries } from "./additions";
import { clearSkips, recordSkip, removeSkip } from "./skips";

export { DecisionSchema, type Decision } from "./decision";

const SwipeIdSchema = z.uuid().brand<"SwipeId">();
type SwipeId = z.infer<typeof SwipeIdSchema>;

type SettledLogEntry = { items: PushedShoppingListItem[]; unconfirmedIds: EntityId[] };

type SettledAddition =
  | { status: "added"; listId: EntityId; items: PushedShoppingListItem[]; log: SettledLogEntry }
  | {
      status: "failed";
      listId: EntityId;
      items: PushedShoppingListItem[];
      unconfirmedIds: EntityId[];
      error: Error;
      log: SettledLogEntry;
    };
export type ShoppingListAddition =
  | { status: "adding"; listId: EntityId; settled: Promise<SettledAddition> }
  | SettledAddition;

type SettledPlanning =
  | { status: "planned"; mealId: EntityId; day: CalendarDate }
  | { status: "failed"; mealId: EntityId | null; error: Error };
export type MealPlanning =
  | { status: "planning"; settled: Promise<SettledPlanning> }
  | SettledPlanning;

export type SkipRecording =
  | { status: "recording"; settled: Promise<SettledLogEntry> }
  | SettledLogEntry;

const NO_LOG_ENTRY: SettledLogEntry = { items: [], unconfirmedIds: [] };

type RatingChange = Promise<{ before: Rating; after: Rating } | null>;

export type Swipe = {
  id: SwipeId;
  recipeId: EntityId;
  title: RecipeText;
  decision: Decision;
  swipedAt: EpochMs;
  shoppingList: ShoppingListAddition | null;
  mealPlan: MealPlanning | null;
  skip: SkipRecording | null;
  rating: RatingChange;
};

export type IngredientsOffer = { swipeId: SwipeId; recipe: Recipe; itemCount: Count };

const STICKY_ERROR = { duration: Number.POSITIVE_INFINITY, closeButton: true } as const;

const NounSchema = z.enum(["item", "more item", "ingredient"]);
type Noun = z.infer<typeof NounSchema>;

function plural(count: Count, noun: Noun): DisplayText {
  return DisplayTextSchema.parse(`${count} ${noun}${count === 1 ? "" : "s"}`);
}

function errorMessage(error: unknown, fallback: string): Error {
  return error instanceof Error ? error : new Error(fallback);
}

function failureDescription(error: Error, items: Count, unconfirmed: Count): DisplayText {
  const parts: string[] = [error.message];
  if (items > 0) parts.push(`${plural(items, "item")} did get added.`);
  if (unconfirmed > 0)
    parts.push(
      `Recipe Keeper may have saved ${plural(unconfirmed, items > 0 ? "more item" : "item")} anyway.`,
    );
  if (items > 0 || unconfirmed > 0) parts.push("Undo (Z) removes them.");
  return DisplayTextSchema.parse(parts.join(" "));
}

async function removeAddition(
  session: Session,
  title: RecipeText,
  addition: ShoppingListAddition,
): Promise<void> {
  const { accessToken } = session;
  const toastId = toast.loading(`Removing the ingredients of ${title}…`);
  try {
    const settled = addition.status === "adding" ? await addition.settled : addition;
    const unconfirmedIds = settled.status === "failed" ? settled.unconfirmedIds : [];
    await removeLogEntry(session, title, settled.log);
    if (settled.items.length === 0 && unconfirmedIds.length === 0) {
      toast.dismiss(toastId);
      return;
    }
    const { removed, remaining } = await removeShoppingListItems({
      accessToken,
      items: settled.items,
      unconfirmedIds,
    });
    if (remaining.length > 0) {
      toast.error(`${title}: ${plural(countOf(remaining), "ingredient")} not removed`, {
        id: toastId,
        description: "Recipe Keeper did not accept the delete. Remove them in Recipe Keeper.",
        ...STICKY_ERROR,
      });
      return;
    }
    toast.success(`Removed ${plural(removed, "ingredient")} of ${title}`, { id: toastId });
  } catch (error) {
    toast.error(`${title}: ingredients not removed`, {
      id: toastId,
      description: `${errorMessage(error, "Could not remove the ingredients.").message} Remove them in Recipe Keeper.`,
      ...STICKY_ERROR,
    });
  } finally {
    refreshGroceries(session);
  }
}

async function removeLogEntry(
  session: Session,
  title: RecipeText,
  entry: SettledLogEntry,
): Promise<void> {
  if (entry.items.length === 0 && entry.unconfirmedIds.length === 0) return;
  try {
    const { remaining } = await removeAdditionEntries(session, entry.items, entry.unconfirmedIds);
    if (remaining.length > 0) throw new Error("Recipe Keeper did not accept the delete.");
  } catch (error) {
    toast.error(`${title}: still marked as added`, {
      description: errorMessage(error, "Could not undo the addition.").message,
      ...STICKY_ERROR,
    });
  }
}

async function removePlanning(
  session: Session,
  title: RecipeText,
  planning: MealPlanning,
): Promise<void> {
  const toastId = toast.loading(`Removing ${title} from the meal plan…`);
  try {
    const settled = planning.status === "planning" ? await planning.settled : planning;
    const removedFrom = settled.mealId === null ? null : await removeMeal(session, settled.mealId);
    if (removedFrom === null) {
      toast.dismiss(toastId);
      return;
    }
    toast.success(`Removed ${title} from ${formatDay(removedFrom)}`, { id: toastId });
  } catch (error) {
    toast.error(`${title}: not removed from the meal plan`, {
      id: toastId,
      description: `${errorMessage(error, "Could not remove the meal.").message} Remove it in Recipe Keeper.`,
      ...STICKY_ERROR,
    });
  }
}

async function removeSkipRecording(
  session: Session,
  title: RecipeText,
  recording: SkipRecording,
): Promise<void> {
  try {
    const settled = "status" in recording ? await recording.settled : recording;
    if (settled.items.length === 0 && settled.unconfirmedIds.length === 0) return;
    const { remaining } = await removeSkip(session, settled.items, settled.unconfirmedIds);
    if (remaining.length > 0) throw new Error("Recipe Keeper did not accept the delete.");
  } catch (error) {
    toast.error(`${title}: still marked as skipped`, {
      description: `${errorMessage(error, "Could not undo the skip.").message} "Show skipped recipes again", at the end of the deck, clears all skips.`,
      ...STICKY_ERROR,
    });
  }
}

function ratingAfter(rating: Rating, decision: Decision): Rating {
  const step = decision === "yes" ? 1 : -1;
  return RatingSchema.parse(Math.min(Math.max(stars(rating) + step, MIN_RATING), MAX_RATING));
}

function ratingErrorDescription(error: unknown, fallback: string): DisplayText {
  return DisplayTextSchema.parse(
    error instanceof RecipeChangedElsewhereError
      ? "The rating changed elsewhere."
      : errorMessage(error, fallback).message,
  );
}

let ratingQueue: Promise<unknown> = Promise.resolve();

function enqueueRating<T>(save: () => Promise<T>): Promise<T> {
  const saved = ratingQueue.then(save);
  ratingQueue = saved;
  return saved;
}

function changeRating(session: Session, recipe: Recipe, decision: Decision): RatingChange {
  return enqueueRating(async () => {
    const store = recipesStore(session);
    const before = store.collection.get(recipe.id)?.rating ?? recipe.rating;
    const after = ratingAfter(before, decision);
    if (after === before) return null;
    try {
      await store.updateRecipe(recipe.id, { Rating: after }, { Rating: before });
      return { before, after };
    } catch (error) {
      toast.error(`${recipe.title}: rating not saved`, {
        description: ratingErrorDescription(error, "Could not save the rating."),
        ...STICKY_ERROR,
      });
      return null;
    }
  });
}

function revertRating(
  session: Session,
  swipe: Pick<Swipe, "recipeId" | "title" | "rating">,
): Promise<void> {
  return enqueueRating(async () => {
    const change = await swipe.rating;
    if (change === null) return;
    try {
      await recipesStore(session).updateRecipe(
        swipe.recipeId,
        { Rating: change.before },
        { Rating: change.after },
      );
    } catch (error) {
      toast.error(`${swipe.title}: rating not restored`, {
        description: `${ratingErrorDescription(error, "Could not restore the rating.")} Set it in Recipe Keeper.`,
        ...STICKY_ERROR,
      });
    }
  });
}

export function useSwipeSession({
  session,
  shoppingList,
  groceriesOnPick,
}: {
  session: Session;
  shoppingList: SyncShoppingList | null;
  groceriesOnPick: GroceriesOnPick;
}) {
  const [history, setHistory] = useState<readonly Swipe[]>([]);
  const [restored, setRestored] = useState<Swipe | null>(null);
  const [offer, setOffer] = useState<IngredientsOffer | null>(null);
  const [ownMealIds, setOwnMealIds] = useState<ReadonlySet<EntityId>>(new Set());
  const [ownSkipIds, setOwnSkipIds] = useState<ReadonlySet<EntityId>>(new Set());
  const [skipsClearedAt, setSkipsClearedAt] = useState<EpochMs | null>(null);
  const [ownAdditionIds, setOwnAdditionIds] = useState<ReadonlySet<EntityId>>(new Set());
  const [ingredientsAdded, setIngredientsAdded] = useState<ReadonlySet<EntityId>>(new Set());
  const { accessToken } = session;

  function markIngredientsAdded(recipeId: EntityId, added: boolean): void {
    setIngredientsAdded((previous) => {
      const next = new Set(previous);
      if (added) next.add(recipeId);
      else next.delete(recipeId);
      return next;
    });
  }

  function settle(id: SwipeId | null, addition: SettledAddition): SettledAddition {
    if (id !== null)
      setHistory((previous) =>
        previous.map((entry) => (entry.id === id ? { ...entry, shoppingList: addition } : entry)),
      );
    return addition;
  }

  async function logAddition(recipe: Recipe): Promise<SettledLogEntry> {
    let entry: SettledLogEntry;
    try {
      entry = { items: await recordAddition(session, recipe, nowEpochMs()), unconfirmedIds: [] };
    } catch (error) {
      const pushError = error instanceof ShoppingListPushError ? error : null;
      toast.error(`${recipe.title}: addition not logged`, {
        description: `${errorMessage(error, "Could not log the addition.").message} Other devices may offer to add the ingredients again.`,
        ...STICKY_ERROR,
      });
      entry = {
        items: pushError?.accepted ?? [],
        unconfirmedIds: pushError?.unconfirmedIds ?? [],
      };
    }
    const ids = [...entry.items.map((item) => item.Id), ...entry.unconfirmedIds];
    setOwnAdditionIds((previous) => new Set([...previous, ...ids]));
    return entry;
  }

  function addToShoppingList(
    id: SwipeId | null,
    recipe: Recipe,
    list: SyncShoppingList,
  ): ShoppingListAddition {
    const names = shoppingListNames(recipe.ingredients);
    markIngredientsAdded(recipe.id, true);
    const settled = (async (): Promise<SettledAddition> => {
      try {
        const items = await addShoppingListItems({
          accessToken,
          listId: list.Id,
          recipeId: recipe.id,
          names,
        });
        if (items.length === 0) toast.info(`${recipe.title} has no ingredients to add.`);
        else toast.success(`Added ${plural(countOf(items), "ingredient")} to ${list.Name}`);
        refreshGroceries(session);
        const log = items.length === 0 ? NO_LOG_ENTRY : await logAddition(recipe);
        return settle(id, { status: "added", listId: list.Id, items, log });
      } catch (error) {
        const failure = errorMessage(error, "Could not add the ingredients.");
        const pushError = error instanceof ShoppingListPushError ? error : null;
        const items = pushError?.accepted ?? [];
        const unconfirmedIds = pushError?.unconfirmedIds ?? [];
        toast.error(`${recipe.title}: ingredients not added to ${list.Name}`, {
          description: failureDescription(failure, countOf(items), countOf(unconfirmedIds)),
          ...STICKY_ERROR,
        });
        const reachedList = items.length > 0 || unconfirmedIds.length > 0;
        if (!reachedList) markIngredientsAdded(recipe.id, false);
        refreshGroceries(session);
        const log = reachedList ? await logAddition(recipe) : NO_LOG_ENTRY;
        return settle(id, {
          status: "failed",
          listId: list.Id,
          items,
          unconfirmedIds,
          error: failure,
          log,
        });
      }
    })();
    return { status: "adding", listId: list.Id, settled };
  }

  function addToMealPlan(id: SwipeId, recipe: Recipe): MealPlanning {
    const settled = (async (): Promise<SettledPlanning> => {
      let planning: SettledPlanning;
      try {
        const { meal, day } = await planMeal(session, recipe.title);
        toast.success(`Planned ${recipe.title} for ${formatDay(day)}`);
        planning = { status: "planned", mealId: meal.Id, day };
      } catch (error) {
        const failure = errorMessage(error, "Could not plan the meal.");
        toast.error(`${recipe.title}: not added to the meal plan`, {
          description: failure.message,
          ...STICKY_ERROR,
        });
        planning = {
          status: "failed",
          mealId: error instanceof MealPlanError ? error.mealId : null,
          error: failure,
        };
      }
      const { mealId } = planning;
      if (mealId !== null) setOwnMealIds((previous) => new Set(previous).add(mealId));
      setHistory((previous) =>
        previous.map((entry) => (entry.id === id ? { ...entry, mealPlan: planning } : entry)),
      );
      return planning;
    })();
    return { status: "planning", settled };
  }

  function addSkip(id: SwipeId, recipe: Recipe, swipedAt: EpochMs): SkipRecording {
    const settled = (async (): Promise<SettledLogEntry> => {
      let skip: SettledLogEntry;
      try {
        skip = { items: await recordSkip(session, recipe, swipedAt), unconfirmedIds: [] };
      } catch (error) {
        const pushError = error instanceof ShoppingListPushError ? error : null;
        toast.error(`${recipe.title}: skip not saved`, {
          description: `${errorMessage(error, "Could not save the skip.").message} The recipe can show up again after a reload.`,
          ...STICKY_ERROR,
        });
        skip = {
          items: pushError?.accepted ?? [],
          unconfirmedIds: pushError?.unconfirmedIds ?? [],
        };
      }
      const ids = [...skip.items.map((item) => item.Id), ...skip.unconfirmedIds];
      setOwnSkipIds((previous) => new Set([...previous, ...ids]));
      setHistory((previous) =>
        previous.map((entry) => (entry.id === id ? { ...entry, skip } : entry)),
      );
      return skip;
    })();
    return { status: "recording", settled };
  }

  function swipe(recipe: Recipe, decision: Decision): void {
    const id = SwipeIdSchema.parse(crypto.randomUUID());
    const swipedAt = nowEpochMs();
    const itemCount = countOf(shoppingListNames(recipe.ingredients));
    const mealPlan = decision === "yes" ? addToMealPlan(id, recipe) : null;
    const skip = decision === "no" ? addSkip(id, recipe, swipedAt) : null;
    const rating = changeRating(session, recipe, decision);
    const hasIngredients = decision === "yes" && itemCount > 0;
    const autoAdd = hasIngredients && groceriesOnPick === "always" && shoppingList !== null;
    const addition = autoAdd ? addToShoppingList(id, recipe, shoppingList) : null;
    setHistory((previous) => [
      ...previous,
      {
        id,
        recipeId: recipe.id,
        title: recipe.title,
        decision,
        swipedAt,
        shoppingList: addition,
        mealPlan,
        skip,
        rating,
      },
    ]);
    setRestored(null);
    setOffer(
      hasIngredients && !autoAdd && groceriesOnPick !== "never"
        ? { swipeId: id, recipe, itemCount }
        : null,
    );
  }

  function addOfferedIngredients(): void {
    if (offer === null || shoppingList === null) return;
    const addition = addToShoppingList(offer.swipeId, offer.recipe, shoppingList);
    setHistory((previous) =>
      previous.map((entry) =>
        entry.id === offer.swipeId ? { ...entry, shoppingList: addition } : entry,
      ),
    );
    setOffer(null);
  }

  function addPickIngredients(recipe: Recipe): void {
    if (shoppingList === null) return;
    const pickSwipe = history.findLast(
      (entry) =>
        entry.recipeId === recipe.id && entry.decision === "yes" && entry.shoppingList === null,
    );
    const id = pickSwipe?.id ?? null;
    const addition = addToShoppingList(id, recipe, shoppingList);
    if (id !== null)
      setHistory((previous) =>
        previous.map((entry) => (entry.id === id ? { ...entry, shoppingList: addition } : entry)),
      );
  }

  function dismissOffer(): void {
    setOffer(null);
  }

  function undo(): void {
    const last = history.at(-1);
    if (!last) return;
    setHistory((previous) => previous.filter((entry) => entry.id !== last.id));
    setRestored(last);
    setOffer(null);
    if (last.skip) void removeSkipRecording(session, last.title, last.skip);
    void revertRating(session, last);
    if (last.mealPlan) void removePlanning(session, last.title, last.mealPlan);
    if (last.shoppingList) {
      markIngredientsAdded(last.recipeId, false);
      void removeAddition(session, last.title, last.shoppingList);
    }
  }

  function clearSkipped(): void {
    setSkipsClearedAt(nowEpochMs());
    void (async () => {
      const toastId = toast.loading("Showing skipped recipes again…");
      try {
        const { remaining } = await clearSkips(session);
        if (remaining.length > 0) throw new Error("Recipe Keeper did not accept the delete.");
        toast.success("Skipped recipes are back in the deck", { id: toastId });
      } catch (error) {
        toast.error("Skipped recipes not cleared", {
          id: toastId,
          description: errorMessage(error, "Could not clear the skips.").message,
          ...STICKY_ERROR,
        });
      }
    })();
  }

  return {
    swiped: new Set(
      history
        .filter(
          (entry) =>
            entry.decision === "yes" || skipsClearedAt === null || entry.swipedAt > skipsClearedAt,
        )
        .map((entry) => entry.recipeId),
    ),
    ownMealIds,
    ownSkipIds,
    ownAdditionIds,
    ingredientsAdded,
    clearSkipped,
    exitDecision: restored === null ? (history.at(-1)?.decision ?? null) : null,
    restored,
    canUndo: history.length > 0,
    offer,
    swipe,
    addOfferedIngredients,
    addPickIngredients,
    dismissOffer,
    undo,
  };
}
