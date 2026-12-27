import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { useSyncExternalStore } from "react";
import {
  EntityIdSchema,
  queryClient,
  SyncShoppingListCategoryItemSchema,
  SyncShoppingListCategorySchema,
  UsedCountSchema,
  type EntityId,
  type Session,
  type ShoppingListItemName,
  type SyncShoppingListCategory,
  type SyncShoppingListCategoryItem,
} from "@/shared/api";
import { lastPulled } from "@/shared/lib/last-pulled";
import { pullCategories, pullCategoryItems, pushCategoryItem } from "../api/categories";
import {
  ALL_CATEGORY_ID,
  CHECKED_CATEGORY_ID,
  DEFAULT_CATEGORIES,
  DEFAULT_CATEGORY_ITEMS,
  OTHER_CATEGORY_ID,
} from "../config/default-categories";
import {
  exactCategoryItem,
  nearestCategoryItem,
  withoutLeadingQuantity,
} from "../lib/category-match";

export function categoriesKey(session: Session) {
  return ["shopping-list-categories", session.userName];
}

export function categoryItemsKey(session: Session) {
  return ["shopping-list-category-items", session.userName];
}

function createCategoriesCollection(session: Session) {
  const stored = lastPulled(
    "shopping-list-categories",
    session.userName,
    SyncShoppingListCategorySchema,
  );
  return createCollection(
    queryCollectionOptions({
      queryKey: categoriesKey(session),
      queryClient,
      getKey: (category: SyncShoppingListCategory) => category.Id,
      retry: 3,
      queryFn: async () => stored.write(await pullCategories(session.accessToken)),
      initialData: stored.read,
      initialDataUpdatedAt: 0,
    }),
  );
}

function createCategoryItemsCollection(session: Session) {
  const stored = lastPulled(
    "shopping-list-category-items",
    session.userName,
    SyncShoppingListCategoryItemSchema,
  );
  return createCollection(
    queryCollectionOptions({
      queryKey: categoryItemsKey(session),
      queryClient,
      getKey: (item: SyncShoppingListCategoryItem) => item.Id,
      retry: 3,
      queryFn: async () => stored.write(await pullCategoryItems(session.accessToken)),
      initialData: stored.read,
      initialDataUpdatedAt: 0,
      onInsert: async ({ transaction }) => {
        for (const { modified } of transaction.mutations)
          // oxlint-disable-next-line no-await-in-loop
          await pushCategoryItem(session.accessToken, modified);
      },
      onUpdate: async ({ transaction }) => {
        for (const { modified } of transaction.mutations)
          // oxlint-disable-next-line no-await-in-loop
          await pushCategoryItem(session.accessToken, modified);
      },
    }),
  );
}

type CategoriesCollection = ReturnType<typeof createCategoriesCollection>;
type CategoryItemsCollection = ReturnType<typeof createCategoryItemsCollection>;

let current: {
  session: Session;
  categories: CategoriesCollection;
  categoryItems: CategoryItemsCollection;
} | null = null;

function collections(session: Session) {
  if (current?.session.accessToken === session.accessToken) return current;
  if (current) {
    void current.categories.cleanup();
    void current.categoryItems.cleanup();
  }
  current = {
    session,
    categories: createCategoriesCollection(session),
    categoryItems: createCategoryItemsCollection(session),
  };
  return current;
}

export function categoriesCollection(session: Session): CategoriesCollection {
  return collections(session).categories;
}

export function categoryItemsCollection(session: Session): CategoryItemsCollection {
  return collections(session).categoryItems;
}

export function useCategoriesLoad(session: Session) {
  const failed = useSyncExternalStore(
    (listener) => queryClient.getQueryCache().subscribe(listener),
    () =>
      [categoriesKey(session), categoryItemsKey(session)].some((key) => {
        const state = queryClient.getQueryState(key);
        return state?.status === "error" && state.fetchStatus === "idle";
      }),
  );
  return {
    failed,
    retry: () => {
      void categoriesCollection(session).utils.refetch();
      void categoryItemsCollection(session).utils.refetch();
    },
  };
}

function overlay<T extends { Id: EntityId; IsHidden: boolean }>(
  defaults: readonly T[],
  server: readonly T[],
): T[] {
  const byId = new Map(defaults.map((entity) => [entity.Id, entity]));
  for (const entity of server) {
    if (entity.IsHidden) byId.delete(entity.Id);
    else byId.set(entity.Id, entity);
  }
  return [...byId.values()].toSorted((a, b) => a.Id.localeCompare(b.Id));
}

export type Categories = {
  selectable: SyncShoppingListCategory[];
  byId: ReadonlyMap<EntityId, SyncShoppingListCategory>;
  items: SyncShoppingListCategoryItem[];
};

export function resolveCategories(
  serverCategories: readonly SyncShoppingListCategory[],
  serverItems: readonly SyncShoppingListCategoryItem[],
): Categories {
  const all = overlay(DEFAULT_CATEGORIES, serverCategories);
  return {
    selectable: all
      .filter((category) => category.Id !== ALL_CATEGORY_ID && category.Id !== CHECKED_CATEGORY_ID)
      .toSorted(byPosition),
    byId: new Map(all.map((category) => [category.Id, category])),
    items: overlay(DEFAULT_CATEGORY_ITEMS, serverItems).toSorted(
      (a, b) => b.UsedCount - a.UsedCount,
    ),
  };
}

export function byPosition(a: SyncShoppingListCategory, b: SyncShoppingListCategory): number {
  return b.Position - a.Position || a.Id.localeCompare(b.Id);
}

export function categoryOf(
  name: ShoppingListItemName,
  categories: Categories,
): SyncShoppingListCategory {
  const item = nearestCategoryItem(name, categories.items);
  const category = item === null ? null : categories.byId.get(item.ShoppingListCategoryId);
  return category ?? otherCategory(categories);
}

export function otherCategory(categories: Categories): SyncShoppingListCategory {
  const other = categories.byId.get(OTHER_CATEGORY_ID);
  if (other === undefined) throw new Error("The built-in category Other is missing.");
  return other;
}

export function checkedCategory(categories: Categories): SyncShoppingListCategory {
  const checked = categories.byId.get(CHECKED_CATEGORY_ID);
  if (checked === undefined) throw new Error("The built-in category Checked is missing.");
  return checked;
}

export async function moveToCategory(
  session: Session,
  categories: Categories,
  name: ShoppingListItemName,
  categoryId: EntityId,
): Promise<void> {
  const collection = categoryItemsCollection(session);
  const existing = exactCategoryItem(name, categories.items);
  if (existing !== null && collection.has(existing.Id)) {
    const transaction = collection.update(existing.Id, (draft: SyncShoppingListCategoryItem) => {
      draft.ShoppingListCategoryId = categoryId;
      draft.IsUserItem = true;
      draft.UsedCount = UsedCountSchema.parse(draft.UsedCount + 1);
    });
    await transaction.isPersisted.promise;
    return;
  }
  const transaction = collection.insert(
    existing === null
      ? {
          Id: EntityIdSchema.parse(crypto.randomUUID()),
          LastModified: null,
          IsDeleted: false,
          IsHidden: false,
          Name: withoutLeadingQuantity(name),
          ShoppingListCategoryId: categoryId,
          IsUserItem: true,
          UsedCount: UsedCountSchema.parse(1),
        }
      : {
          ...existing,
          ShoppingListCategoryId: categoryId,
          IsUserItem: true,
          UsedCount: UsedCountSchema.parse(existing.UsedCount + 1),
        },
  );
  await transaction.isPersisted.promise;
}
