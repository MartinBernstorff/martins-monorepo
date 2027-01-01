import { HotkeyButton, showActionToast } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { importPriceIndex, useBudgetCollections } from "../../../entities/budget/index.ts";
import type { PriceIndex, PriceMonth } from "../../../shared/api/index.ts";

const IMPORT_HOTKEY = "H";

const monthFormat = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const monthText = (month: PriceMonth) => monthFormat.format(new Date(month.replace("M", "-")));

export function PriceHistoryImport({ history }: { history: readonly PriceIndex[] }) {
  const collections = useBudgetCollections();
  const [isImporting, setIsImporting] = useState(false);
  const first = history[0];
  const last = history.at(-1);
  const runImport = async () => {
    setIsImporting(true);
    try {
      if ((await importPriceIndex(collections)) === "already-current") {
        showActionToast({ title: "Historical inflation is already up to date." });
      }
    } catch (error) {
      const reason = error instanceof Error ? ` ${error.message}` : "";
      showActionToast({ title: `Couldn’t import historical inflation.${reason}` });
    }
    setIsImporting(false);
  };
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      {first === undefined || last === undefined
        ? "Past years use the same rate"
        : `Actual prices ${monthText(first.month)} – ${monthText(last.month)}`}
      <HotkeyButton
        hotkey={IMPORT_HOTKEY}
        size="xs"
        variant="outline"
        disabled={isImporting}
        title="From Statistics Denmark’s consumer price index"
        onClick={() => {
          void runImport();
        }}
      >
        {history.length === 0 ? "Import history" : "Update"}
      </HotkeyButton>
    </div>
  );
}
