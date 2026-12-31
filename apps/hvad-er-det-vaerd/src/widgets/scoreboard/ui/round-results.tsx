import { cn } from "@martins-monorepo/ui-lib";

import type { Round, TeamId } from "../../../shared/api/index.ts";
import { formatDifference, formatKroner } from "../../../shared/lib/index.ts";

type RoundResultsProps = { round: Pick<Round, "price" | "teams">; you: TeamId | null };

export function RoundResults({ round, you }: RoundResultsProps) {
  return (
    <ol>
      {round.teams.map((team) => (
        <li
          key={team.teamId}
          className={cn("border-t py-[0.45em]", team.teamId === you && "font-bold")}
        >
          <div className="flex items-baseline gap-[0.6em]">
            <span className="w-[1.3em] text-muted-foreground tabular-nums">{team.rank ?? "–"}</span>
            <span className="min-w-0 flex-1 truncate">
              {team.emoji} {team.name}
            </span>
            <span className="font-bold tabular-nums">
              {team.bid === null ? "Intet bud" : formatKroner(team.bid)}
            </span>
          </div>
          <div className="mt-[0.3em] ml-[1.9em] h-[0.4em] rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", team.rank === 1 ? "bg-sticker" : "bg-chart-2")}
              style={{ width: `${team.closeness * 100}%` }}
            />
          </div>
          <div className="mt-[0.2em] ml-[2.4em] flex justify-between gap-2 text-[0.8em] text-muted-foreground tabular-nums">
            <span>{team.bid === null ? "" : formatDifference(team.bid, round.price)}</span>
            <span>
              +{team.distancePoints} afstand, +{team.placementPoints} placering
            </span>
          </div>
        </li>
      ))}
    </ol>
  );
}
