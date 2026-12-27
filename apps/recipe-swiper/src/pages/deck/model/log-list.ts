import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { useSyncExternalStore } from "react";
import {
  EpochMsSchema,
  queryClient,
  RkTimestampSchema,
  ShoppingListItemNameSchema,
  SyncShoppingListItemSchema,
  type AccessToken,
  type EntityId,
  type EpochMs,
  type RkTimestamp,
  type Session,
  type SyncShoppingListItem,
} from "@/shared/api";
import {
  addShoppingListItems,
  removeShoppingListItems,
  shoppingListItemsIn,
  type PushedShoppingListItem,
} from "@/entities/shopping-list";
import { lastPulled, type LastPulledName } from "@/shared/lib/last-pulled";
import type { Count } from "@/shared/lib/count";
import type { Recipe } from "@/entities/recipe";

const MAX_ITEM_NAME_LENGTH = 100;

function toRkTimestamp(epochMs: EpochMs): RkTimestamp {
  return RkTimestampSchema.parse(new Date(epochMs).toISOString());
}

export function latestEntries(items: readonly SyncShoppingListItem[]): Map<EntityId, EpochMs> {
  const latest = new Map<EntityId, EpochMs>();
  for (const item of items) {
    if (item.RecipeId === null || item.CheckedDate === null) continue;
    const at = EpochMsSchema.parse(Date.parse(item.CheckedDate));
    const previous = latest.get(item.RecipeId);
    if (previous === undefined || previous < at) latest.set(item.RecipeId, at);
  }
  return latest;
}

export function logList(id: EntityId, storageName: LastPulledName) {
  function pullEntries(accessToken: AccessToken): Promise<SyncShoppingListItem[]> {
    return shoppingListItemsIn(accessToken, new Set([id]));
  }

  function queryKey(session: Session) {
    return [storageName, session.userName];
  }

  function createLogCollection(session: Session) {
    const stored = lastPulled(storageName, session.userName, SyncShoppingListItemSchema);
    return createCollection(
      queryCollectionOptions({
        queryKey: queryKey(session),
        queryClient,
        getKey: (item: SyncShoppingListItem) => item.Id,
        retry: 3,
        queryFn: async () => stored.write(await pullEntries(session.accessToken)),
        initialData: stored.read,
        initialDataUpdatedAt: 0,
      }),
    );
  }

  type LogCollection = ReturnType<typeof createLogCollection>;

  let current: { session: Session; collection: LogCollection } | null = null;

  function collection(session: Session): LogCollection {
    if (current?.session.accessToken === session.accessToken) return current.collection;
    if (current) void current.collection.cleanup();
    current = { session, collection: createLogCollection(session) };
    return current.collection;
  }

  function refresh(session: Session): void {
    void collection(session).utils.refetch();
  }

  function useLoad(session: Session) {
    const state = useSyncExternalStore(
      (listener) => queryClient.getQueryCache().subscribe(listener),
      () => queryClient.getQueryState(queryKey(session)),
    );
    return {
      failed: state?.status === "error" && state.fetchStatus === "idle",
      retry: () => {
        refresh(session);
      },
    };
  }

  async function record(
    session: Session,
    recipe: Recipe,
    at: EpochMs,
  ): Promise<PushedShoppingListItem[]> {
    const items = await addShoppingListItems({
      accessToken: session.accessToken,
      listId: id,
      recipeId: recipe.id,
      names: [ShoppingListItemNameSchema.parse(recipe.title.slice(0, MAX_ITEM_NAME_LENGTH))],
      checkedDate: toRkTimestamp(at),
    });
    refresh(session);
    return items;
  }

  async function remove(
    session: Session,
    items: readonly PushedShoppingListItem[],
    unconfirmedIds: readonly EntityId[],
  ): Promise<{ removed: Count; remaining: EntityId[] }> {
    const result = await removeShoppingListItems({
      accessToken: session.accessToken,
      items,
      unconfirmedIds,
    });
    refresh(session);
    return result;
  }

  async function clear(session: Session): Promise<{ remaining: EntityId[] }> {
    const items = await pullEntries(session.accessToken);
    const { remaining } = await removeShoppingListItems({
      accessToken: session.accessToken,
      items: [],
      unconfirmedIds: items.map((item) => item.Id),
    });
    refresh(session);
    return { remaining };
  }

  return { collection, useLoad, record, remove, clear };
}
