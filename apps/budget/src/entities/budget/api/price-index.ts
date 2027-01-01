import { runUndoable } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";

import { PriceIndexSchema, fetchConsumerPriceIndex } from "../../../shared/api/index.ts";
import type { PriceIndex } from "../../../shared/api/index.ts";
import { useBudgetCollections } from "./collections.ts";
import type { BudgetCollections } from "./collections.ts";

export function usePriceIndex() {
  const { priceIndex } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ row: priceIndex }).orderBy(({ row }) => row.month),
  }).data;
}

function replacePriceIndex(
  { priceIndex }: BudgetCollections,
  from: readonly PriceIndex[],
  to: readonly PriceIndex[],
) {
  const before = new Map(from.map(({ month, index }) => [month, index]));
  const kept = new Set(to.map(({ month }) => month));
  const removed = from.filter(({ month }) => !kept.has(month)).map(({ month }) => month);
  const added = to.filter(({ month }) => !before.has(month));
  const changed = to.filter(({ month, index }) => before.has(month) && before.get(month) !== index);
  if (removed.length > 0) {
    priceIndex.delete(removed);
  }
  if (changed.length > 0) {
    priceIndex.update(
      changed.map(({ month }) => month),
      (drafts) => {
        drafts.forEach((draft, position) => {
          Object.assign(draft, changed[position]);
        });
      },
    );
  }
  if (added.length > 0) {
    priceIndex.insert(added);
  }
}

export async function importPriceIndex(collections: BudgetCollections) {
  const [imported] = await Promise.all([
    fetchConsumerPriceIndex(),
    collections.priceIndex.preload(),
  ]);
  const before = [...collections.priceIndex.values()].map((row) => PriceIndexSchema.parse(row));
  const isCurrent =
    before.length === imported.length &&
    imported.every(({ month, index }) => collections.priceIndex.get(month)?.index === index);
  if (isCurrent) {
    return "already-current";
  }
  runUndoable({
    message: `Imported ${imported.length} months of consumer prices`,
    apply: () => {
      replacePriceIndex(collections, before, imported);
    },
    revert: () => {
      replacePriceIndex(collections, imported, before);
    },
  });
  return "imported";
}
