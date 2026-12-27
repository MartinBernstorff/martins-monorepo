import { useSyncExternalStore } from "react";
import { z } from "zod";
import { EpochMsSchema, type EntityId, type EpochMs } from "@/shared/api";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";
import type { Cooldowns } from "./deck";

const SETTINGS_KEY = "swiper.cooldownSettings";

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const MIN_WEEKS = 0;
export const MAX_WEEKS = 52;

export const WeeksSchema = z.number().int().min(MIN_WEEKS).max(MAX_WEEKS).brand<"Weeks">();
export type Weeks = z.infer<typeof WeeksSchema>;

export const CooldownSettingsSchema = z.object({
  yesWeeks: WeeksSchema,
  noWeeks: WeeksSchema,
});
export type CooldownSettings = z.infer<typeof CooldownSettingsSchema>;

const DEFAULT_SETTINGS: CooldownSettings = {
  yesWeeks: WeeksSchema.parse(4),
  noWeeks: WeeksSchema.parse(4),
};

const settingsStore = storedValue(
  StorageKeySchema.parse(SETTINGS_KEY),
  CooldownSettingsSchema,
  DEFAULT_SETTINGS,
);

export const saveCooldownSettings = settingsStore.write;

export function weeksAfter(start: EpochMs, weeks: Weeks): EpochMs {
  return EpochMsSchema.parse(start + weeks * WEEK_MS);
}

function cooldownEnds(
  skippedAt: ReadonlyMap<EntityId, EpochMs>,
  plannedUntil: ReadonlyMap<EntityId, EpochMs>,
  settings: CooldownSettings,
): Cooldowns {
  const ends = new Map(
    [...skippedAt].map(([recipeId, at]) => [recipeId, weeksAfter(at, settings.noWeeks)] as const),
  );
  for (const [recipeId, day] of plannedUntil) {
    const end = weeksAfter(day, settings.yesWeeks);
    const noEnd = ends.get(recipeId);
    ends.set(recipeId, noEnd === undefined || noEnd < end ? end : noEnd);
  }
  return ends;
}

export function useCooldowns({
  skippedAt,
  plannedUntil,
}: {
  skippedAt: ReadonlyMap<EntityId, EpochMs>;
  plannedUntil: ReadonlyMap<EntityId, EpochMs>;
}) {
  const settings = useSyncExternalStore(settingsStore.subscribe, settingsStore.read);
  return { settings, cooldowns: cooldownEnds(skippedAt, plannedUntil, settings) };
}
