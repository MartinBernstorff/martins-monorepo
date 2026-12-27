import { useState } from "react";
import { toast } from "sonner";
import {
  compareRkTimestamps,
  EntityIdSchema,
  PositionSchema,
  RkTimestampSchema,
  ShoppingListItemNameSchema,
  type EntityId,
  type Session,
  type ShoppingListItemName,
  type SyncShoppingListCategory,
  type SyncShoppingListItem,
} from "@/shared/api";
import { groceriesCollection } from "@/entities/shopping-list";
import { byPosition, categoryOf, type Categories } from "./categories";
import { trackPush } from "./sync-status";

const MAX_NAME_LENGTH = 100;

const LINGER_MS = 5000;

export type ItemGroup = {
  category: SyncShoppingListCategory;
  items: SyncShoppingListItem[];
};

export function groupItems(
  items: readonly SyncShoppingListItem[],
  categories: Categories,
  lingering: ReadonlySet<EntityId>,
): { groups: ItemGroup[]; checked: SyncShoppingListItem[] } {
  const groups = new Map<EntityId, ItemGroup>();
  const checked: SyncShoppingListItem[] = [];
  for (const item of items) {
    if (item.IsChecked && !lingering.has(item.Id)) {
      checked.push(item);
      continue;
    }
    const category = categoryOf(item.Name, categories);
    const group = groups.get(category.Id);
    if (group) group.items.push(item);
    else groups.set(category.Id, { category, items: [item] });
  }
  for (const group of groups.values()) group.items.sort((a, b) => b.Position - a.Position);
  return {
    groups: [...groups.values()].toSorted((a, b) => byPosition(a.category, b.category)),
    checked: checked.toSorted((a, b) => {
      if (a.CheckedDate === null || b.CheckedDate === null)
        return Number(a.CheckedDate === null) - Number(b.CheckedDate === null);
      return compareRkTimestamps(b.CheckedDate, a.CheckedDate);
    }),
  };
}

async function changeItem(
  session: Session,
  id: EntityId,
  change: (draft: SyncShoppingListItem) => void,
  failure: string,
): Promise<void> {
  const transaction = groceriesCollection(session).update(id, change);
  try {
    await trackPush(transaction.isPersisted.promise);
  } catch (error) {
    toast.error(failure, {
      description: error instanceof Error ? error.message : "Could not reach Recipe Keeper.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
}

export function setChecked(session: Session, id: EntityId, checked: boolean): Promise<void> {
  return changeItem(
    session,
    id,
    (draft) => {
      draft.IsChecked = checked;
      draft.CheckedDate = checked ? RkTimestampSchema.parse(new Date().toISOString()) : null;
    },
    checked ? "The item was not checked off" : "The item was not unchecked",
  );
}

export async function addItem(
  session: Session,
  listId: EntityId,
  name: ShoppingListItemName,
  items: readonly SyncShoppingListItem[],
): Promise<void> {
  const top = Math.max(-1, ...items.map((item) => item.Position));
  const transaction = groceriesCollection(session).insert({
    Id: EntityIdSchema.parse(crypto.randomUUID()),
    LastModified: null,
    IsDeleted: false,
    Name: name,
    ShoppingListId: listId,
    IsChecked: false,
    Position: PositionSchema.parse(top + 1),
    RecipeId: null,
    CheckedDate: null,
    IsSyncedToExternalList: null,
  });
  try {
    await trackPush(transaction.isPersisted.promise);
  } catch (error) {
    toast.error(`"${name}" was not added`, {
      description: error instanceof Error ? error.message : "Could not reach Recipe Keeper.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
}

export async function clearItems(
  session: Session,
  items: readonly SyncShoppingListItem[],
): Promise<void> {
  if (items.length === 0) return;
  const transaction = groceriesCollection(session).delete(items.map((item) => item.Id));
  try {
    await trackPush(transaction.isPersisted.promise);
  } catch (error) {
    toast.error("The checked items were not cleared", {
      description: error instanceof Error ? error.message : "Could not reach Recipe Keeper.",
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  }
}

export function editedName(draft: ShoppingListItemName): ShoppingListItemName | null {
  const name = draft.trim().slice(0, MAX_NAME_LENGTH);
  return name === "" ? null : ShoppingListItemNameSchema.parse(name);
}

export function rename(session: Session, id: EntityId, name: ShoppingListItemName): Promise<void> {
  return changeItem(
    session,
    id,
    (draft) => {
      draft.Name = name;
    },
    "The item was not renamed",
  );
}

export function useLingering() {
  const [lingering, setLingering] = useState<ReadonlyMap<EntityId, number>>(new Map());

  function start(id: EntityId): void {
    const timer = window.setTimeout(() => {
      setLingering((current) => {
        if (current.get(id) !== timer) return current;
        const next = new Map(current);
        next.delete(id);
        return next;
      });
    }, LINGER_MS);
    setLingering((current) => new Map(current).set(id, timer));
  }

  function stop(id: EntityId): void {
    window.clearTimeout(lingering.get(id));
    setLingering((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  return { ids: new Set(lingering.keys()), start, stop };
}
