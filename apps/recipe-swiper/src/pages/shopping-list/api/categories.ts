import { z } from "zod";
import {
  pullPages,
  sync,
  SYNC_FROM_SCRATCH,
  syncEntityResponseSchema,
  SyncShoppingListCategoryItemSchema,
  SyncShoppingListCategorySchema,
  type AccessToken,
  type EntityId,
  type RkTimestamp,
  type SyncShoppingListCategory,
  type SyncShoppingListCategoryItem,
} from "@/shared/api";

export async function pullCategories(
  accessToken: AccessToken,
): Promise<SyncShoppingListCategory[]> {
  const categories = new Map<EntityId, SyncShoppingListCategory>();
  const pages = pullPages(
    accessToken,
    "ShoppingListCategory",
    SyncShoppingListCategorySchema,
    SYNC_FROM_SCRATCH,
  );
  for await (const page of pages) {
    for (const category of page.items) categories.set(category.Id, category);
    for (const id of page.deletedIds) categories.delete(id);
  }
  return [...categories.values()];
}

export async function pullCategoryItems(
  accessToken: AccessToken,
): Promise<SyncShoppingListCategoryItem[]> {
  const items = new Map<EntityId, SyncShoppingListCategoryItem>();
  const pages = pullPages(
    accessToken,
    "ShoppingListCategoryItem",
    SyncShoppingListCategoryItemSchema,
    SYNC_FROM_SCRATCH,
  );
  for await (const page of pages) {
    for (const item of page.items) items.set(item.Id, item);
    for (const id of page.deletedIds) items.delete(id);
  }
  return [...items.values()];
}

const PushResponseSchema = z.object({
  ShoppingListCategoryItemSyncEntityResponse: syncEntityResponseSchema(z.unknown()),
});

export async function pushCategoryItem(
  accessToken: AccessToken,
  item: SyncShoppingListCategoryItem,
): Promise<RkTimestamp> {
  const response = await sync(
    accessToken,
    {
      ShoppingListCategoryItemSyncEntityRequest: {
        MaxLastModified: item.LastModified ?? SYNC_FROM_SCRATCH,
        SyncEntities: [item],
        LocalChangesIds: [item.Id],
      },
    },
    PushResponseSchema,
  );
  const accepted = response.ShoppingListCategoryItemSyncEntityResponse.UpdatedLocalItems.find(
    ({ Id }) => Id === item.Id,
  );
  if (accepted === undefined)
    throw new Error(`Recipe Keeper did not accept the category for "${item.Name}".`);
  return accepted.LastModified;
}
