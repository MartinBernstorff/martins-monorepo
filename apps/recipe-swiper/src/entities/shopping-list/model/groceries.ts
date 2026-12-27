import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import {
  queryClient,
  SyncShoppingListItemSchema,
  type AccessToken,
  type Session,
  type SyncShoppingListItem,
} from "@/shared/api";
import {
  addShoppingListItem,
  deleteShoppingListItems,
  shoppingListItemsIn,
  updateShoppingListItems,
} from "../api/shopping-list-items";
import { lastPulled } from "@/shared/lib/last-pulled";
import { pullShoppingLists } from "../api/shopping-lists";

async function pullGroceries(accessToken: AccessToken): Promise<SyncShoppingListItem[]> {
  const lists = await pullShoppingLists(accessToken);
  const ids = new Set(lists.map((list) => list.Id));
  return ids.size === 0 ? [] : shoppingListItemsIn(accessToken, ids);
}

export function groceriesQueryKey(session: Session) {
  return ["groceries", session.userName];
}

function createGroceriesCollection(session: Session) {
  const stored = lastPulled("groceries", session.userName, SyncShoppingListItemSchema);
  return createCollection(
    queryCollectionOptions({
      queryKey: groceriesQueryKey(session),
      queryClient,
      getKey: (item: SyncShoppingListItem) => item.Id,
      retry: 3,
      queryFn: async () => stored.write(await pullGroceries(session.accessToken)),
      initialData: stored.read,
      initialDataUpdatedAt: 0,
      onInsert: ({ transaction }) =>
        Promise.all(
          transaction.mutations.map(({ modified }) =>
            addShoppingListItem(session.accessToken, modified),
          ),
        ),
      onUpdate: ({ transaction }) =>
        updateShoppingListItems(
          session.accessToken,
          new Map(
            transaction.mutations.map(({ modified }) => [
              modified.Id,
              {
                Name: modified.Name,
                IsChecked: modified.IsChecked,
                CheckedDate: modified.CheckedDate,
              },
            ]),
          ),
        ),
      onDelete: ({ transaction }) =>
        deleteShoppingListItems(
          session.accessToken,
          new Set(transaction.mutations.map(({ original }) => original.Id)),
        ),
    }),
  );
}

type GroceriesCollection = ReturnType<typeof createGroceriesCollection>;

let current: { session: Session; collection: GroceriesCollection } | null = null;

export function groceriesCollection(session: Session): GroceriesCollection {
  if (current?.session.accessToken === session.accessToken) return current.collection;
  if (current) void current.collection.cleanup();
  current = { session, collection: createGroceriesCollection(session) };
  return current.collection;
}

export function refreshGroceries(session: Session): void {
  void groceriesCollection(session).utils.refetch();
}
