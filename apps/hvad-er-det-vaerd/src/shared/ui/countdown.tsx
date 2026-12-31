import { cn } from "@martins-monorepo/ui-lib";

import type { Timestamp } from "../api/contract.ts";
import { useNow } from "../lib/index.ts";

export function Countdown({
  closesAt,
  className,
}: {
  closesAt: Timestamp | null;
  className?: string;
}) {
  const now = useNow(closesAt !== null);
  const seconds = closesAt === null ? null : Math.max(0, Math.ceil((closesAt - now) / 1000));
  return (
    <span
      role="timer"
      className={cn(
        "font-extrabold font-heading tabular-nums",
        seconds !== null && seconds <= 5 && "text-destructive-foreground",
        className,
      )}
    >
      {seconds === null ? null : (
        <span key={seconds} className={cn("inline-block", seconds <= 5 && "pop")}>
          {seconds} sek.
        </span>
      )}
    </span>
  );
}
