import { bidWorth } from "../api/index.ts";
import type { LiveGame } from "../api/index.ts";
import { useNow } from "../lib/index.ts";

export function Worth({ game, className }: { game: LiveGame; className?: string }) {
  const { stripteaseAt, hourglassAt } = game;
  const isChanging = game.phase === "bidding" && (stripteaseAt !== null || hourglassAt !== null);
  const now = useNow(isChanging);
  return (
    <span className={className}>
      {isChanging
        ? `${hourglassAt === null ? "💃" : "⏳"} ${Math.round(bidWorth({ stripteaseAt, hourglassAt }, now) * 100)} %`
        : ""}
    </span>
  );
}
