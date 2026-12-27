import { z } from "zod";
import {
  EntityIdSchema,
  PositionSchema,
  maxRkTimestamp,
  pullPages,
  sync,
  SYNC_FROM_SCRATCH,
  syncEntityResponseSchema,
  SyncShoppingListItemSchema,
  type AccessToken,
  type EntityId,
  type Position,
  type RkTimestamp,
  type ShoppingListItemName,
  type SyncShoppingListItem,
} from "@/shared/api";
import { CountSchema, type Count } from "@/shared/lib/count";

export type PushedShoppingListItem = SyncShoppingListItem & { LastModified: RkTimestamp };

const PushResponseSchema = z.object({
  ShoppingListItemSyncEntityResponse: syncEntityResponseSchema(z.unknown()),
});

let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => null);
  return result;
}

type ItemCache = {
  accessToken: AccessToken;
  items: Map<EntityId, SyncShoppingListItem>;
  watermark: RkTimestamp;
};

let cache: ItemCache | null = null;

async function pullItems(accessToken: AccessToken): Promise<ItemCache> {
  if (cache?.accessToken !== accessToken)
    cache = { accessToken, items: new Map(), watermark: SYNC_FROM_SCRATCH };
  const current = cache;
  const pages = pullPages(
    accessToken,
    "ShoppingListItem",
    SyncShoppingListItemSchema,
    current.watermark,
  );
  for await (const page of pages) {
    for (const item of page.items) current.items.set(item.Id, item);
    for (const id of page.deletedIds) current.items.delete(id);
    current.watermark = page.watermark;
  }
  return current;
}

async function maxPosition(
  accessToken: AccessToken,
  listId: EntityId,
): Promise<{ max: Position | null; watermark: RkTimestamp }> {
  const { items, watermark } = await pullItems(accessToken);
  const positions = [...items.values()]
    .filter((item) => item.ShoppingListId === listId)
    .map((item) => item.Position);
  return {
    max: positions.length === 0 ? null : PositionSchema.parse(Math.max(...positions)),
    watermark,
  };
}

async function push(
  accessToken: AccessToken,
  watermark: RkTimestamp,
  items: SyncShoppingListItem[],
): Promise<{ accepted: PushedShoppingListItem[]; missing: EntityId[] }> {
  const response = await sync(
    accessToken,
    {
      ShoppingListItemSyncEntityRequest: {
        MaxLastModified: watermark,
        SyncEntities: items,
        LocalChangesIds: items.map((item) => item.Id),
      },
    },
    PushResponseSchema,
  );
  const lastModified = new Map(
    response.ShoppingListItemSyncEntityResponse.UpdatedLocalItems.map((local) => [
      local.Id,
      local.LastModified,
    ]),
  );
  const accepted: PushedShoppingListItem[] = [];
  const missing: EntityId[] = [];
  for (const item of items) {
    const serverLastModified = lastModified.get(item.Id);
    if (serverLastModified === undefined) missing.push(item.Id);
    else accepted.push({ ...item, LastModified: serverLastModified });
  }
  return { accepted, missing };
}

export class ShoppingListPushError extends Error {
  readonly accepted: PushedShoppingListItem[];
  readonly unconfirmedIds: EntityId[];

  constructor(message: string, accepted: PushedShoppingListItem[], unconfirmedIds: EntityId[]) {
    super(message);
    this.name = "ShoppingListPushError";
    this.accepted = accepted;
    this.unconfirmedIds = unconfirmedIds;
  }
}

export function addShoppingListItems({
  accessToken,
  listId,
  recipeId,
  names,
  checkedDate = null,
}: {
  accessToken: AccessToken;
  listId: EntityId;
  recipeId: EntityId;
  names: readonly ShoppingListItemName[];
  checkedDate?: RkTimestamp | null;
}): Promise<PushedShoppingListItem[]> {
  return enqueue(async () => {
    if (names.length === 0) return [];
    const { max, watermark } = await maxPosition(accessToken, listId);
    const base = max ?? -1;
    const items: SyncShoppingListItem[] = names.map((name, index) => ({
      Id: EntityIdSchema.parse(crypto.randomUUID()),
      LastModified: null,
      IsDeleted: false,
      Name: name,
      ShoppingListId: listId,
      IsChecked: false,
      Position: PositionSchema.parse(base + names.length - index),
      RecipeId: recipeId,
      CheckedDate: checkedDate,
      IsSyncedToExternalList: null,
    }));
    const { accepted, missing } = await push(accessToken, watermark, items).catch(
      (error: unknown) => {
        throw new ShoppingListPushError(
          error instanceof Error ? error.message : "Could not add the items.",
          [],
          items.map((item) => item.Id),
        );
      },
    );
    if (missing.length > 0)
      throw new ShoppingListPushError(
        `Recipe Keeper did not accept ${missing.length} of ${items.length} items.`,
        accepted,
        missing,
      );
    return accepted;
  });
}

export function addShoppingListItem(
  accessToken: AccessToken,
  item: SyncShoppingListItem,
): Promise<void> {
  return enqueue(async () => {
    const { max, watermark } = await maxPosition(accessToken, item.ShoppingListId);
    const position = PositionSchema.parse((max ?? -1) + 1);
    const { missing } = await push(accessToken, watermark, [{ ...item, Position: position }]);
    if (missing.length > 0) throw new Error("Recipe Keeper did not accept the item.");
  });
}

export function shoppingListItemsIn(
  accessToken: AccessToken,
  listIds: ReadonlySet<EntityId>,
): Promise<SyncShoppingListItem[]> {
  return enqueue(async () => {
    const { items } = await pullItems(accessToken);
    return [...items.values()].filter((item) => listIds.has(item.ShoppingListId));
  });
}

export type ShoppingListItemChanges = Pick<
  SyncShoppingListItem,
  "Name" | "IsChecked" | "CheckedDate"
>;

export function updateShoppingListItems(
  accessToken: AccessToken,
  changes: ReadonlyMap<EntityId, ShoppingListItemChanges>,
): Promise<void> {
  return enqueue(async () => {
    const { items, watermark } = await liveItems(accessToken, new Set(changes.keys()));
    const updated = items.flatMap((item) => {
      const change = changes.get(item.Id);
      return change === undefined ? [] : [{ ...item, ...change }];
    });
    if (updated.length === 0) return;
    const { missing } = await push(accessToken, watermark, updated);
    if (missing.length > 0)
      throw new Error(
        `Recipe Keeper did not accept ${missing.length} of ${updated.length} changes.`,
      );
  });
}

export function deleteShoppingListItems(
  accessToken: AccessToken,
  ids: ReadonlySet<EntityId>,
): Promise<void> {
  return enqueue(async () => {
    const { items, watermark } = await liveItems(accessToken, ids);
    if (items.length === 0) return;
    const { missing } = await softDelete(accessToken, watermark, items);
    if (missing.length > 0)
      throw new Error(`Recipe Keeper did not accept ${missing.length} of ${items.length} deletes.`);
  });
}

async function liveItems(
  accessToken: AccessToken,
  ids: ReadonlySet<EntityId>,
): Promise<{ items: PushedShoppingListItem[]; watermark: RkTimestamp }> {
  const { items, watermark } = await pullItems(accessToken);
  const live = [...ids].flatMap((id) => {
    const item = items.get(id);
    return item?.LastModified ? [{ ...item, LastModified: item.LastModified }] : [];
  });
  return { items: live, watermark };
}

function softDelete(
  accessToken: AccessToken,
  watermark: RkTimestamp,
  items: readonly PushedShoppingListItem[],
) {
  return push(
    accessToken,
    watermark,
    items.map((item) => ({ ...item, IsDeleted: true })),
  );
}

export function removeShoppingListItems({
  accessToken,
  items,
  unconfirmedIds,
}: {
  accessToken: AccessToken;
  items: readonly PushedShoppingListItem[];
  unconfirmedIds: readonly EntityId[];
}): Promise<{ removed: Count; remaining: EntityId[] }> {
  return enqueue(async () => {
    let removed = CountSchema.parse(0);
    const retry = new Set(unconfirmedIds);
    if (items.length > 0) {
      const { accepted, missing } = await softDelete(
        accessToken,
        items.map((item) => item.LastModified).reduce((a, b) => maxRkTimestamp(a, b)),
        items,
      );
      removed = CountSchema.parse(removed + accepted.length);
      for (const id of missing) retry.add(id);
    }
    if (retry.size === 0) return { removed, remaining: [] };

    const { items: live, watermark } = await liveItems(accessToken, retry);
    if (live.length === 0) return { removed, remaining: [] };
    const { accepted, missing } = await softDelete(accessToken, watermark, live);
    return { removed: CountSchema.parse(removed + accepted.length), remaining: missing };
  });
}
