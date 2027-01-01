import { CloudOffIcon, RefreshCwIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

import type { BoardCollections } from "../api/collections.ts";

export function FreshnessNotice({ freshness }: { freshness: BoardCollections["freshness"] }) {
  const state = useSyncExternalStore(freshness.subscribe, freshness.read);
  const isUnreachable = state === "unreachable";
  const Icon = isUnreachable ? CloudOffIcon : RefreshCwIcon;
  return (
    <output>
      {state === "current" ? undefined : (
        <span
          key={state}
          className="flex animate-in items-center gap-1.5 px-2 text-muted-foreground text-sm fade-in fill-mode-backwards data-[state=checking]:delay-2000"
          data-state={state}
        >
          <Icon className="size-4" />
          <span className="max-lg:sr-only">
            {isUnreachable ? "Can’t reach Modo. This may be out of date" : "Updating…"}
          </span>
        </span>
      )}
    </output>
  );
}
