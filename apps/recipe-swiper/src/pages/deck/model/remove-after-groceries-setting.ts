import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

const STORAGE_KEY = "swiper.removeAfterGroceries";

export const RemoveAfterGroceriesSchema = z.enum(["ask", "always", "never"]);
export type RemoveAfterGroceries = z.infer<typeof RemoveAfterGroceriesSchema>;

const store = storedValue<RemoveAfterGroceries>(
  StorageKeySchema.parse(STORAGE_KEY),
  RemoveAfterGroceriesSchema,
  "ask",
);

export const saveRemoveAfterGroceries = store.write;

export function useRemoveAfterGroceries(): RemoveAfterGroceries {
  return useSyncExternalStore(store.subscribe, store.read);
}
