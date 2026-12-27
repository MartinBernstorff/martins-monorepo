import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

const STORAGE_KEY = "swiper.shuffleRandomness";

export const ShuffleRandomnessSchema = z.enum(["none", "low", "medium", "high"]);
export type ShuffleRandomness = z.infer<typeof ShuffleRandomnessSchema>;

const store = storedValue<ShuffleRandomness>(
  StorageKeySchema.parse(STORAGE_KEY),
  ShuffleRandomnessSchema,
  "medium",
);

export const saveShuffleRandomness = store.write;

export function useShuffleRandomness(): ShuffleRandomness {
  return useSyncExternalStore(store.subscribe, store.read);
}
