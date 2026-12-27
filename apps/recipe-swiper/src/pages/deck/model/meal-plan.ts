import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import {
  EntityIdSchema,
  MealColourSchema,
  MealNotesSchema,
  MealScaleSchema,
  MealTimeSchema,
  MealTypeCodeSchema,
  MealTypeNameSchema,
  PositionSchema,
  queryClient,
  SyncMealSchema,
  type EntityId,
  type EpochMs,
  type RecipeText,
  type Session,
  type SyncMeal,
} from "@/shared/api";
import { lastPulled } from "@/shared/lib/last-pulled";
import { pullMeals, pushMeals, type PushedMeal } from "../api/meals";
import type { Recipe } from "@/entities/recipe";
import {
  formatDay,
  fromMealDate,
  nextDay,
  startOfDay,
  toMealDate,
  today,
  type CalendarDate,
} from "../lib/calendar-date";

function queryKey(session: Session) {
  return ["meals", session.userName];
}

function createMealPlanCollection(session: Session) {
  const stored = lastPulled("meals", session.userName, SyncMealSchema);
  return createCollection(
    queryCollectionOptions({
      queryKey: queryKey(session),
      queryClient,
      getKey: (meal: SyncMeal) => meal.Id,
      retry: 3,
      queryFn: async (): Promise<SyncMeal[]> =>
        stored.write((await pullMeals(session.accessToken)).meals),
      initialData: stored.read,
      initialDataUpdatedAt: 0,
      onUpdate: ({ transaction }) =>
        enqueue(async () => {
          const { meals, watermark } = await pullMeals(session.accessToken);
          const byId = new Map(meals.map((meal) => [meal.Id, meal]));
          const moved = transaction.mutations.flatMap(({ modified }) => {
            const meal = byId.get(modified.Id);
            return meal === undefined
              ? []
              : [{ ...meal, MealDate: modified.MealDate, Position: modified.Position }];
          });
          const { missing } = await pushMeals(session.accessToken, watermark, moved);
          if (missing.length > 0) throw new Error("Recipe Keeper did not accept the move.");
        }),
    }),
  );
}

type MealPlanCollection = ReturnType<typeof createMealPlanCollection>;

let current: { session: Session; collection: MealPlanCollection } | null = null;

export function mealPlanCollection(session: Session): MealPlanCollection {
  if (current?.session.accessToken === session.accessToken) return current.collection;
  if (current) void current.collection.cleanup();
  current = { session, collection: createMealPlanCollection(session) };
  return current.collection;
}

export function useMealPlanLoad(session: Session) {
  const state = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(listener),
    () => queryClient.getQueryState(queryKey(session)),
  );
  return {
    failed: state?.status === "error" && state.fetchStatus === "idle",
    retry: () => {
      void mealPlanCollection(session).utils.refetch();
    },
  };
}

export function latestPlannedDays(
  meals: readonly SyncMeal[],
  recipes: readonly Recipe[],
): Map<EntityId, EpochMs> {
  const latestByTitle = new Map<RecipeText, CalendarDate>();
  for (const meal of meals) {
    const day = fromMealDate(meal.MealDate);
    const latest = latestByTitle.get(meal.Title);
    if (latest === undefined || latest < day) latestByTitle.set(meal.Title, day);
  }
  return new Map(
    recipes.flatMap((recipe) => {
      const day = latestByTitle.get(recipe.title);
      return day === undefined ? [] : [[recipe.id, startOfDay(day)] as const];
    }),
  );
}

export type PlannedMeal = { meal: SyncMeal; day: CalendarDate };

export function plannedMeals(meals: readonly SyncMeal[]): PlannedMeal[] {
  return meals
    .map((meal) => ({ meal, day: fromMealDate(meal.MealDate) }))
    .toSorted(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        a.meal.MealTime - b.meal.MealTime ||
        a.meal.Position - b.meal.Position,
    );
}

function nextOpenDay(meals: readonly SyncMeal[], from: CalendarDate): CalendarDate {
  const taken = new Set(meals.map((meal) => fromMealDate(meal.MealDate)));
  let day = from;
  while (taken.has(day)) day = nextDay(day);
  return day;
}

type MealType = Pick<SyncMeal, "MealType" | "MealTypeName" | "MealTime" | "Colour">;

const DINNER = MealTypeCodeSchema.parse(2);

const DEFAULT_DINNER: MealType = {
  MealType: DINNER,
  MealTypeName: MealTypeNameSchema.parse("Dinner"),
  MealTime: MealTimeSchema.parse(1080),
  Colour: MealColourSchema.parse(0),
};

function dinnerType(meals: readonly SyncMeal[]): MealType {
  const latest = meals
    .filter((meal) => meal.MealType === DINNER && meal.MealTypeName !== null)
    .toSorted((a, b) => b.MealDate.localeCompare(a.MealDate))[0];
  if (latest === undefined) return DEFAULT_DINNER;
  return {
    MealType: latest.MealType,
    MealTypeName: latest.MealTypeName,
    MealTime: latest.MealTime,
    Colour: latest.Colour,
  };
}

export class MealPlanError extends Error {
  readonly mealId: EntityId;

  constructor(message: string, mealId: EntityId) {
    super(message);
    this.name = "MealPlanError";
    this.mealId = mealId;
  }
}

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => null);
  return result;
}

function refresh(session: Session): void {
  void mealPlanCollection(session).utils.refetch();
}

export function planMeal(
  session: Session,
  title: RecipeText,
): Promise<{ meal: PushedMeal; day: CalendarDate }> {
  return enqueue(async () => {
    const { meals, watermark } = await pullMeals(session.accessToken);
    const day = nextOpenDay(meals, today());
    const meal: SyncMeal = {
      Id: EntityIdSchema.parse(crypto.randomUUID()),
      LastModified: null,
      IsDeleted: false,
      MealDate: toMealDate(day),
      ...dinnerType(meals),
      Title: title,
      Position: PositionSchema.parse(0),
      Scale: MealScaleSchema.parse("1"),
      Notes: MealNotesSchema.parse(""),
    };
    const { accepted } = await pushMeals(session.accessToken, watermark, [meal]).catch(
      (error: unknown) => {
        throw new MealPlanError(
          error instanceof Error ? error.message : "Could not plan the meal.",
          meal.Id,
        );
      },
    );
    const pushed = accepted[0];
    if (pushed === undefined)
      throw new MealPlanError("Recipe Keeper did not accept the meal.", meal.Id);
    refresh(session);
    return { meal: pushed, day };
  });
}

export function removeMeal(session: Session, id: EntityId): Promise<CalendarDate | null> {
  return enqueue(async () => {
    const { meals, watermark } = await pullMeals(session.accessToken);
    const meal = meals.find((candidate) => candidate.Id === id);
    if (meal === undefined) return null;
    const { missing } = await pushMeals(session.accessToken, watermark, [
      { ...meal, IsDeleted: true },
    ]);
    if (missing.length > 0) throw new Error("Recipe Keeper did not accept the delete.");
    refresh(session);
    return fromMealDate(meal.MealDate);
  });
}

export async function removePlannedMeal(session: Session, planned: PlannedMeal): Promise<void> {
  const { meal, day } = planned;
  const toastId = toast.loading(`Removing ${meal.Title} from ${formatDay(day)}…`);
  try {
    await removeMeal(session, meal.Id);
    toast.success(`Removed ${meal.Title} from the meal plan`, { id: toastId });
  } catch (error) {
    toast.error(`${meal.Title}: not removed from the meal plan`, {
      id: toastId,
      description: error instanceof Error ? error.message : "Could not remove the meal.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
}

export async function reorderPicks(
  session: Session,
  picks: readonly PlannedMeal[],
  order: readonly EntityId[],
): Promise<void> {
  const moves = new Map(
    order.flatMap((id, index) => {
      const slot = picks[index]?.meal;
      return slot === undefined || slot.Id === id
        ? []
        : [[id, { MealDate: slot.MealDate, Position: slot.Position }] as const];
    }),
  );
  if (moves.size === 0) return;
  const transaction = mealPlanCollection(session).update([...moves.keys()], (drafts) => {
    for (const draft of drafts) {
      const move = moves.get(draft.Id);
      if (move === undefined) continue;
      draft.MealDate = move.MealDate;
      draft.Position = move.Position;
    }
  });
  try {
    await transaction.isPersisted.promise;
  } catch (error) {
    toast.error("The picked recipes were not reordered", {
      description: error instanceof Error ? error.message : "Could not move the meals.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
}
