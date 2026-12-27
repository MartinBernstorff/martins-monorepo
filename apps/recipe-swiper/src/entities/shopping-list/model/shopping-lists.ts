import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { useState, useSyncExternalStore } from "react";
import {
  EntityIdSchema,
  queryClient,
  SyncShoppingListSchema,
  type EntityId,
  type Session,
  type SyncShoppingList,
} from "@/shared/api";
import { lastPulled } from "@/shared/lib/last-pulled";
import { pullShoppingLists } from "../api/shopping-lists";

const CHOICE_KEY = "swiper.shoppingListId";
const DEFAULT_LIST_NAME = "Groceries";

export function shoppingListsQueryKey(session: Session) {
  return ["shopping-lists", session.userName];
}

function createShoppingListsCollection(session: Session) {
  const stored = lastPulled("shopping-lists", session.userName, SyncShoppingListSchema);
  return createCollection(
    queryCollectionOptions({
      queryKey: shoppingListsQueryKey(session),
      queryClient,
      getKey: (list: SyncShoppingList) => list.Id,
      retry: 3,
      queryFn: async () => stored.write(await pullShoppingLists(session.accessToken)),
      initialData: stored.read,
      initialDataUpdatedAt: 0,
    }),
  );
}

type ShoppingListsCollection = ReturnType<typeof createShoppingListsCollection>;

let current: { session: Session; collection: ShoppingListsCollection } | null = null;

export function shoppingListsCollection(session: Session): ShoppingListsCollection {
  if (current?.session.accessToken === session.accessToken) return current.collection;
  if (current) void current.collection.cleanup();
  current = { session, collection: createShoppingListsCollection(session) };
  return current.collection;
}

export function useShoppingListsLoad(session: Session) {
  const state = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(listener),
    () => queryClient.getQueryState(shoppingListsQueryKey(session)),
  );
  return {
    failed: state?.status === "error" && state.fetchStatus === "idle",
    retry: () => {
      void shoppingListsCollection(session).utils.refetch();
    },
  };
}

function storedChoice(): EntityId | null {
  const parsed = EntityIdSchema.safeParse(localStorage.getItem(CHOICE_KEY));
  return parsed.success ? parsed.data : null;
}

export function useShoppingListChoice(lists: readonly SyncShoppingList[]) {
  const [chosenId, setChosenId] = useState(storedChoice);
  const chosen =
    lists.find((list) => list.Id === chosenId) ??
    lists.find((list) => list.Name === DEFAULT_LIST_NAME) ??
    lists[0] ??
    null;

  function choose(id: EntityId): void {
    localStorage.setItem(CHOICE_KEY, id);
    setChosenId(id);
  }

  return { chosen, choose };
}
