import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

const STORAGE_KEY = "swiper.groceriesOnPick";

export const GroceriesOnPickSchema = z.enum(["ask", "always", "never"]);
export type GroceriesOnPick = z.infer<typeof GroceriesOnPickSchema>;

const store = storedValue<GroceriesOnPick>(
  StorageKeySchema.parse(STORAGE_KEY),
  GroceriesOnPickSchema,
  "ask",
);

export const saveGroceriesOnPick = store.write;

export function useGroceriesOnPick(): GroceriesOnPick {
  return useSyncExternalStore(store.subscribe, store.read);
}
