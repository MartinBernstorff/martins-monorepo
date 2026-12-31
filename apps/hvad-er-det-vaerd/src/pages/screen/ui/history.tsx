import { cn } from "@martins-monorepo/ui-lib";

import { imageUrl } from "../../../shared/api/index.ts";
import type { Round, TeamRound } from "../../../shared/api/index.ts";
import { formatKroner } from "../../../shared/lib/index.ts";
import { TarotCard } from "../../../shared/ui/index.ts";

const CARDS_IN_VIEW = 2;
const SECONDS_PER_CARD = 7;
const LARGEST_ROW_CQI = 4.1;
const ALL_ROWS_CQI = 33;

function TeamBid({ team }: { team: TeamRound }) {
  const { bid, placedBid } = team;
  return (
    <li
      className={cn(
        "flex gap-[1cqi] rounded-[1cqi] px-[1cqi]",
        team.rank === 1 && !team.isBust && "bg-[#ffd95a] font-extrabold",
      )}
    >
      <span className="min-w-0 flex-1 truncate">
        {team.emoji} {team.name}
      </span>
      {team.isBust ? <span>💥</span> : null}
      {placedBid === null || placedBid === bid ? null : (
        <s className="whitespace-nowrap opacity-60">{formatKroner(placedBid)}</s>
      )}
      <span className="whitespace-nowrap tabular-nums">
        {bid === null ? "–" : formatKroner(bid)}
      </span>
    </li>
  );
}

function ItemCard({ round }: { round: Round }) {
  const rowSize = Math.min(LARGEST_ROW_CQI, ALL_ROWS_CQI / round.teams.length);
  return (
    <li className="shrink-0 odd:-rotate-1 even:rotate-1">
      <TarotCard
        title={<span className="block truncate text-[4.4cqi]">{round.title}</span>}
        className="h-[30cqw] w-[44cqw]"
      >
        <div className="flex size-full">
          <div className="relative w-[34%] shrink-0 border-[#1b1730] border-r-2">
            {round.image === null ? null : (
              <img
                src={imageUrl(round.image)}
                alt=""
                className="absolute inset-0 size-full object-cover"
              />
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-[1.5cqi] p-[1.5cqi]">
            <p className="whitespace-nowrap text-center font-bold font-heading text-[7.5cqi] leading-none">
              {formatKroner(round.price)}
            </p>
            <ol className="font-semibold leading-[1.35]" style={{ fontSize: `${rowSize}cqi` }}>
              {round.teams.map((team) => (
                <TeamBid key={team.teamId} team={team} />
              ))}
            </ol>
          </div>
        </div>
      </TarotCard>
    </li>
  );
}

function ItemCards({ rounds, isCopy = false }: { rounds: readonly Round[]; isCopy?: boolean }) {
  return (
    <ol
      aria-hidden={isCopy}
      className={cn("flex shrink-0 gap-[2cqw] pr-[2cqw]", isCopy && "motion-reduce:hidden")}
    >
      {rounds.map((round) => (
        <ItemCard key={round.itemId} round={round} />
      ))}
    </ol>
  );
}

export function History({ rounds }: { rounds: readonly Round[] }) {
  const isScrolling = rounds.length > CARDS_IN_VIEW;
  return (
    <section
      aria-label="Aftenens ting"
      className="deal absolute inset-x-0 bottom-0 overflow-hidden py-[1.5cqw] motion-reduce:overflow-x-auto"
    >
      <div
        className={cn("flex w-max", isScrolling ? "marquee" : "mx-auto pl-[2cqw]")}
        style={{ animationDuration: `${rounds.length * SECONDS_PER_CARD}s` }}
      >
        <ItemCards rounds={rounds} />
        {isScrolling ? <ItemCards rounds={rounds} isCopy /> : null}
      </div>
    </section>
  );
}
