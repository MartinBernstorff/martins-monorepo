import type { CourseName, EntityId, EpochMs } from "@/shared/api";
import { stars, type Recipe } from "@/entities/recipe";
import type { CalendarDate } from "../lib/calendar-date";
import type { ShuffleRandomness } from "./shuffle-setting";

export type CourseFilter = {
  include: ReadonlySet<CourseName>;
  exclude: ReadonlySet<CourseName>;
};

export const ALL_COURSES: CourseFilter = { include: new Set(), exclude: new Set() };

export type Cooldowns = ReadonlyMap<EntityId, EpochMs>;

export const NO_COOLDOWNS: Cooldowns = new Map();

export function passesCourseFilter(recipe: Recipe, filter: CourseFilter): boolean {
  if (recipe.courses.length === 0) return true;
  if (recipe.courses.some((course) => filter.exclude.has(course))) return false;
  return filter.include.size === 0 || recipe.courses.some((course) => filter.include.has(course));
}

function shuffleRank(day: CalendarDate, id: EntityId): number {
  let hash = 0x811c9dc5;
  for (const char of `${day}:${id}`) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

const WEIGHT_BASE = { low: 4, medium: 2, high: 1.1 } as const satisfies Record<
  Exclude<ShuffleRandomness, "none">,
  number
>;

function weightedKey(day: CalendarDate, recipe: Recipe, base: number): number {
  const u = (shuffleRank(day, recipe.id) + 0.5) / 2 ** 32;
  return Math.log(u) / base ** stars(recipe.rating);
}

function comesBefore(
  day: CalendarDate,
  randomness: ShuffleRandomness,
  a: Recipe,
  b: Recipe,
): boolean {
  if (randomness === "none") {
    if (stars(a.rating) !== stars(b.rating)) return stars(a.rating) > stars(b.rating);
    return shuffleRank(day, a.id) < shuffleRank(day, b.id);
  }
  const base = WEIGHT_BASE[randomness];
  return weightedKey(day, a, base) > weightedKey(day, b, base);
}

export function keptOrder(
  order: readonly EntityId[],
  visible: readonly EntityId[],
): readonly EntityId[] {
  return order.slice(0, Math.max(-1, ...visible.map((id) => order.indexOf(id))) + 1);
}

export function extendOrder({
  order,
  recipes,
  visible,
  day,
  randomness,
}: {
  order: readonly EntityId[];
  recipes: readonly Recipe[];
  visible: readonly EntityId[];
  day: CalendarDate;
  randomness: ShuffleRandomness;
}): readonly EntityId[] {
  const known = new Set(order);
  const added = recipes.filter((recipe) => !known.has(recipe.id));
  if (added.length === 0) return order;

  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const result = [...order];
  const firstFree = Math.max(-1, ...visible.map((id) => result.indexOf(id))) + 1;
  for (const recipe of added) {
    const after = result.findIndex((id, index) => {
      const other = byId.get(id);
      return (
        index >= firstFree && other !== undefined && comesBefore(day, randomness, recipe, other)
      );
    });
    result.splice(after === -1 ? result.length : after, 0, recipe.id);
  }
  return result;
}

export function buildDeck({
  recipes,
  order,
  courseFilter,
  cooldowns,
  sessionStart,
  swiped,
}: {
  recipes: readonly Recipe[];
  order: readonly EntityId[];
  courseFilter: CourseFilter;
  cooldowns: Cooldowns;
  sessionStart: EpochMs;
  swiped: ReadonlySet<EntityId>;
}): Recipe[] {
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  return order
    .map((id) => byId.get(id))
    .filter((recipe) => recipe !== undefined)
    .filter((recipe) => {
      const cooldownEnd = cooldowns.get(recipe.id);
      return (
        !swiped.has(recipe.id) &&
        (cooldownEnd === undefined || cooldownEnd < sessionStart) &&
        passesCourseFilter(recipe, courseFilter)
      );
    });
}
