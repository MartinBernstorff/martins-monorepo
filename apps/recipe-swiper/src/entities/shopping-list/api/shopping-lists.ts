import {
  pullPages,
  SYNC_FROM_SCRATCH,
  SyncShoppingListSchema,
  type AccessToken,
  type EntityId,
  type SyncShoppingList,
} from "@/shared/api";

export async function pullShoppingLists(accessToken: AccessToken): Promise<SyncShoppingList[]> {
  const lists = new Map<EntityId, SyncShoppingList>();
  const pages = pullPages(accessToken, "ShoppingList", SyncShoppingListSchema, SYNC_FROM_SCRATCH);
  for await (const page of pages) {
    for (const list of page.items) lists.set(list.Id, list);
    for (const id of page.deletedIds) lists.delete(id);
  }
  return [...lists.values()];
}
