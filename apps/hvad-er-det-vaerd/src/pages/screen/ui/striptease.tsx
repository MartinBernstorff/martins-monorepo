import { cn } from "@martins-monorepo/ui-lib";

import { STRIP_COUNT, strippedCount } from "../../../shared/api/index.ts";
import type { Timestamp } from "../../../shared/api/index.ts";
import { useNow } from "../../../shared/lib/index.ts";

const UNCOVER_ORDER = [0, 9, 1, 8, 2, 7, 3, 6, 4, 5];

export function Striptease({ startedAt }: { startedAt: Timestamp | null }) {
  const now = useNow(startedAt !== null);
  const uncovered = strippedCount(startedAt, now);
  return (
    <div aria-hidden="true" className="absolute inset-0 flex flex-col">
      {UNCOVER_ORDER.slice(0, STRIP_COUNT).map((position) => {
        const isGone = UNCOVER_ORDER.indexOf(position) < uncovered;
        return (
          <div
            key={position}
            className={cn(
              "strip flex-1",
              isGone && (position % 2 === 0 ? "translate-x-[110%]" : "-translate-x-[110%]"),
            )}
            style={{ order: position }}
          />
        );
      })}
    </div>
  );
}
