import { cn } from "@martins-monorepo/ui-lib";
import type { ReactNode } from "react";

import type { LiveGame, Standing } from "../../../shared/api/index.ts";
import { Moon, Star, Sun, TurningCard } from "../../../shared/ui/index.ts";
import { History } from "./history.tsx";

const RUNNERS_UP = 4;
const CONFETTI_DELAY_MS = 900;
const CONFETTI_COUNT = 32;

function WinnerCard({
  name,
  standings,
  isFaceUp,
  children,
}: {
  name: string;
  standings: readonly Standing[];
  isFaceUp: boolean;
  children: ReactNode;
}) {
  const winners = standings.filter(({ rank }) => rank === 1);
  const others = standings.filter(({ rank }) => rank > 1).slice(0, RUNNERS_UP);
  return (
    <TurningCard
      isFaceUp={isFaceUp}
      top={name}
      title={
        <>
          {winners.map((team) => (
            <p key={team.teamId} className="truncate text-[9.5cqi]">
              {team.emoji} {team.name}
              <span className="block font-sans text-[6cqi]">
                {team.points.toLocaleString("da-DK")} point
              </span>
            </p>
          ))}
          <ol className="mt-[2cqi] font-sans font-semibold text-[5.2cqi] leading-snug">
            {others.map((team) => (
              <li key={team.teamId} className="flex gap-[2cqi]">
                <span className="min-w-0 flex-1 truncate text-left">
                  {team.rank}. {team.emoji} {team.name}
                </span>
                <span className="tabular-nums">{team.points.toLocaleString("da-DK")}</span>
              </li>
            ))}
          </ol>
        </>
      }
      className="h-[48cqw] w-[28cqw] odd:-rotate-2 even:rotate-1"
    >
      {children}
    </TurningCard>
  );
}

function Confetti({ game }: { game: LiveGame }) {
  const emojis = [game.distance, game.placement, game.sideQuests ?? []]
    .flat()
    .filter(({ rank }) => rank === 1)
    .map(({ emoji }) => emoji);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {Array.from({ length: CONFETTI_COUNT }, (_, index) => (
        <span
          key={index}
          className="confetti absolute -top-[6cqw] text-[3cqw] leading-none"
          style={{
            left: `${(index * 37) % 97}%`,
            animationDelay: `${CONFETTI_DELAY_MS + ((index * 1300) % 6000)}ms`,
          }}
        >
          {index % 3 === 0 ? "✨" : emojis[index % emojis.length]}
        </span>
      ))}
    </div>
  );
}

export function Finale({ game }: { game: LiveGame }) {
  return (
    <>
      <div
        className={cn(
          "absolute inset-0 flex origin-top items-center justify-center gap-[3.5cqw] transition-transform duration-700 ease-out motion-reduce:transition-none",
          game.isHistoryShown && "scale-[0.42]",
        )}
      >
        <WinnerCard name="Afstand" standings={game.distance} isFaceUp={game.hiddenCards <= 0}>
          <Star className="sway w-1/2" />
        </WinnerCard>
        <WinnerCard name="Placering" standings={game.placement} isFaceUp={game.hiddenCards <= 1}>
          <Sun className="sway w-3/5" />
        </WinnerCard>
        {game.sideQuests === null ? null : (
          <WinnerCard
            name="Sidequests"
            standings={game.sideQuests}
            isFaceUp={game.hiddenCards <= 2}
          >
            <Moon className="sway w-1/2" />
          </WinnerCard>
        )}
      </div>
      {game.isHistoryShown ? <History rounds={game.rounds} /> : null}
      {game.hiddenCards === 0 && !game.isHistoryShown ? <Confetti game={game} /> : null}
    </>
  );
}
