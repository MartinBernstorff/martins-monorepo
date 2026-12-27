import { useSyncExternalStore } from "react";
import { queryClient, type Session } from "@/shared/api";
import { CountSchema, type Count } from "@/shared/lib/count";
import { groceriesQueryKey, shoppingListsQueryKey } from "@/entities/shopping-list";
import { categoriesKey, categoryItemsKey } from "./categories";

let pushing: Count = CountSchema.parse(0);
const listeners = new Set<() => void>();

function setPushing(next: Count): void {
  pushing = next;
  for (const listener of listeners) listener();
}

export async function trackPush<T>(persisted: Promise<T>): Promise<T> {
  setPushing(CountSchema.parse(pushing + 1));
  try {
    return await persisted;
  } finally {
    setPushing(CountSchema.parse(pushing - 1));
  }
}

export function useSyncing(session: Session): boolean {
  const pulling = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(listener),
    () =>
      [
        shoppingListsQueryKey(session),
        groceriesQueryKey(session),
        categoriesKey(session),
        categoryItemsKey(session),
      ].some((queryKey) => queryClient.isFetching({ queryKey, exact: true }) > 0),
  );
  const pushingNow = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => pushing > 0,
  );
  return pulling || pushingNow;
}
