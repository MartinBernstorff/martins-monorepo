import { runUndoable } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";

import { InflationRateSchema } from "../model/schemas.ts";
import type { Assumption, InflationRate } from "../model/schemas.ts";
import { useBudgetCollections } from "./collections.ts";
import type { BudgetCollections } from "./collections.ts";
import { applyRowEdits, reversed } from "./row-edits.ts";

export const DEFAULT_INFLATION = InflationRateSchema.parse(0.02);

const assumptionKey = (assumption: Assumption) => assumption.id;

export function useInflation() {
  const { assumptions } = useBudgetCollections();
  const rows = useLiveQuery({ query: (q) => q.from({ assumption: assumptions }) }).data;
  return rows.find(({ id }) => id === "inflation")?.rate ?? DEFAULT_INFLATION;
}

export function setInflation({
  collections,
  rate,
}: {
  collections: BudgetCollections;
  rate: InflationRate;
}) {
  const before = collections.assumptions.get("inflation");
  if (before?.rate === rate) {
    return;
  }
  const after: Assumption = { id: "inflation", rate };
  const edits = [before === undefined ? { after } : { before, after: { ...before, rate } }];
  runUndoable({
    message: "Inflation changed",
    apply: () => {
      applyRowEdits(collections.assumptions, edits, assumptionKey);
    },
    revert: () => {
      applyRowEdits(collections.assumptions, reversed(edits), assumptionKey);
    },
  });
}
