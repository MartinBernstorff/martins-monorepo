import { cn } from "@martins-monorepo/ui-lib";

import type { LiveGame, Standing, TeamId } from "../../../shared/api/index.ts";

function StandingList({
  title,
  explanation,
  standings,
  you,
  showGained,
}: {
  title: string;
  explanation: string;
  standings: readonly Standing[];
  you: TeamId | null;
  showGained: boolean;
}) {
  return (
    <section className="min-w-0 flex-1">
      <h3 className="font-bold font-heading text-[1.25em]">{title}</h3>
      <p className="mb-2 text-[0.8em] text-muted-foreground">{explanation}</p>
      <ol>
        {standings.map((team) => (
          <li
            key={team.teamId}
            className={cn(
              "flex items-baseline gap-[0.6em] border-t py-[0.3em]",
              team.teamId === you && "font-bold",
            )}
          >
            <span className="w-[1.3em] text-muted-foreground tabular-nums">{team.rank}</span>
            <span className="min-w-0 flex-1 truncate">
              {team.emoji} {team.name}
            </span>
            <span className="text-[0.8em] text-sticker tabular-nums">
              {showGained && team.gained > 0 ? `+${team.gained}` : ""}
            </span>
            <span className="font-bold tabular-nums">{team.points.toLocaleString("da-DK")}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Standings({
  game,
  showGained = true,
  className,
}: {
  game: LiveGame;
  showGained?: boolean;
  className?: string;
}) {
  const you = game.you?.teamId ?? null;
  return (
    <div className={cn("flex flex-wrap gap-x-10 gap-y-6 *:basis-56", className)}>
      <StandingList
        title="Afstand"
        explanation="Op til 1.000 point pr. ting, færre jo længere væk"
        standings={game.distance}
        you={you}
        showGained={showGained}
      />
      <StandingList
        title="Placering"
        explanation="Flest point til det bud, der er færrest kroner fra"
        standings={game.placement}
        you={you}
        showGained={showGained}
      />
      {game.sideQuests === null ? null : (
        <StandingList
          title="Sidequests"
          explanation="Flest point til det svar, der er tættest på"
          standings={game.sideQuests}
          you={you}
          showGained={showGained}
        />
      )}
    </div>
  );
}
