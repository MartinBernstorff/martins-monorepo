import { useSyncExternalStore } from "react";
import { z } from "zod";
import { CourseNameSchema, type CourseName } from "@/shared/api";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";
import { CountSchema, type Count } from "@/shared/lib/count";
import type { CourseFilter } from "./deck";
import type { Recipe } from "@/entities/recipe";

const STORAGE_KEY = "swiper.course-filter";

export const CourseModeSchema = z.enum(["include", "exclude"]);
export type CourseMode = z.infer<typeof CourseModeSchema>;

const StoredCourseFilterSchema = z.record(CourseNameSchema, CourseModeSchema);
export type StoredCourseFilter = Readonly<Partial<Record<CourseName, CourseMode>>>;

const storedFilter = storedValue<StoredCourseFilter>(
  StorageKeySchema.parse(STORAGE_KEY),
  StoredCourseFilterSchema,
  {},
);

export function useStoredCourseFilter() {
  return [
    useSyncExternalStore(storedFilter.subscribe, storedFilter.read),
    storedFilter.write,
  ] as const;
}

export function storedEntries(stored: StoredCourseFilter): [CourseName, CourseMode][] {
  return Object.entries(stored).flatMap(([name, mode]) => {
    const parsedName = CourseNameSchema.safeParse(name);
    const parsedMode = CourseModeSchema.safeParse(mode);
    return parsedName.success && parsedMode.success ? [[parsedName.data, parsedMode.data]] : [];
  });
}

export function courseMode(stored: StoredCourseFilter, name: CourseName): CourseMode | null {
  return stored[name] ?? null;
}

export function withCourseMode(
  stored: StoredCourseFilter,
  name: CourseName,
  mode: CourseMode | null,
): StoredCourseFilter {
  const rest = Object.fromEntries(storedEntries(stored).filter(([other]) => other !== name));
  return mode === null ? rest : { ...rest, [name]: mode };
}

export function nextCourseMode(mode: CourseMode | null): CourseMode | null {
  if (mode === null) return "include";
  if (mode === "include") return "exclude";
  return null;
}

export function missingCourses(
  stored: StoredCourseFilter,
  known: ReadonlySet<CourseName> | null,
): CourseName[] {
  if (known === null) return [];
  return storedEntries(stored)
    .map(([name]) => name)
    .filter((name) => !known.has(name));
}

export function effectiveCourseFilter(
  stored: StoredCourseFilter,
  known: ReadonlySet<CourseName> | null,
): CourseFilter {
  const entries = storedEntries(stored).filter(([name]) => known === null || known.has(name));
  return {
    include: new Set(entries.filter(([, mode]) => mode === "include").map(([name]) => name)),
    exclude: new Set(entries.filter(([, mode]) => mode === "exclude").map(([name]) => name)),
  };
}

export function isFilterActive(filter: CourseFilter): boolean {
  return filter.include.size > 0 || filter.exclude.size > 0;
}

export type CourseOption = {
  name: CourseName;
  recipeCount: Count;
};

export function courseOptions(
  courseNames: readonly CourseName[],
  recipes: readonly Recipe[],
): CourseOption[] {
  const counts = new Map<CourseName, Count>(
    courseNames.map((name) => [name, CountSchema.parse(0)]),
  );
  for (const recipe of recipes) {
    for (const name of new Set(recipe.courses))
      counts.set(name, CountSchema.parse((counts.get(name) ?? 0) + 1));
  }
  return [...counts]
    .map(([name, recipeCount]) => ({ name, recipeCount }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}
