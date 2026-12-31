import { cn } from "@martins-monorepo/ui-lib";

import type { LiveGame } from "../../../shared/api/index.ts";
import { MECHANICS } from "../../../shared/lib/index.ts";
import { Countdown, TarotCard, TurningCard, Worth } from "../../../shared/ui/index.ts";
import { roman } from "../lib/roman.ts";
import { Announcements } from "./announcements.tsx";
import { DenmarkMap } from "./denmark-map.tsx";
import { PhotoCarousel } from "./photo-carousel.tsx";
import { Striptease } from "./striptease.tsx";

const QUEST_DELAY_MS = 1000;
const DEAL_STEP_MS = 90;

export function Bidding({ game }: { game: LiveGame }) {
  const { item } = game;
  if (item === null) {
    return null;
  }
  return (
    <>
      <div className="deal absolute top-[4%] left-[4%] h-[92%] w-[38%] -rotate-1">
        <TurningCard
          arrivalDelayMs={600}
          top={roman(game.itemNumber)}
          title={<span className="line-clamp-2 text-[6cqi]">{item.title ?? "???"}</span>}
          className="size-full"
        >
          {game.mechanics.includes("blind") && !game.hasResults ? (
            <span className="sway text-[50cqi]">{MECHANICS.blind.icon}</span>
          ) : (
            <PhotoCarousel images={item.images} />
          )}
          {game.mechanics.includes("striptease") && !game.hasResults ? (
            <Striptease startedAt={game.stripteaseAt} />
          ) : null}
        </TurningCard>
      </div>
      <div className="absolute inset-y-[4%] right-[3.5%] left-[46%] flex flex-col justify-between gap-[1.6cqw]">
        <div className="flex min-h-0 flex-1 items-start justify-end gap-[2cqw]">
          {game.mechanics.includes("baller") ? (
            <p className="pop min-w-0 flex-1 self-center text-center font-bold text-[2.2cqw] leading-tight">
              {MECHANICS.baller.icon} Under prisen giver 0
            </p>
          ) : null}
          <DenmarkMap
            location={item.location}
            className="deal h-[25cqw] w-[25.6cqw] shrink-0 rotate-2"
          />
        </div>
        {item.sideQuests.length === 0 ? null : (
          <ul className="flex gap-[1.5cqw]">
            {item.sideQuests.map((quest, index) => (
              <li
                key={quest.id}
                className="deal min-w-0 max-w-[16cqw] flex-1"
                style={{ animationDelay: `${QUEST_DELAY_MS + index * DEAL_STEP_MS}ms` }}
              >
                <TarotCard
                  title={<span className="line-clamp-2 text-[9cqi]">{quest.question}</span>}
                  className={
                    index % 2 === 0 ? "h-[15cqw] w-full -rotate-2" : "h-[15cqw] w-full rotate-1"
                  }
                >
                  <span className="font-extrabold text-[30cqi] leading-none">?</span>
                  <span className="font-bold text-[11cqi]">{quest.unit}</span>
                </TarotCard>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-[2cqw]">
          <ul className="flex min-w-0 flex-1 gap-[0.7cqw]">
            {game.teams.map((team, index) => (
              <li
                key={team.id}
                aria-label={team.name}
                className="deal relative h-[7.6cqw] min-w-0 max-w-[5.6cqw] flex-1"
                style={{ animationDelay: `${index * DEAL_STEP_MS}ms` }}
              >
                <TurningCard
                  isFaceUp={team.hasBid}
                  className={cn(
                    "size-full",
                    !team.hasBid && game.closesAt !== null && "fidget",
                    !team.hasBid && game.hourglassAt !== null && "smoulder",
                  )}
                >
                  <span className="text-[50cqi] leading-none">{team.emoji}</span>
                </TurningCard>
                <span className="absolute -top-[1.6cqw] -right-[0.6cqw] text-[2.4cqw] leading-none">
                  {game.plays
                    .filter(({ emoji }) => emoji === team.emoji)
                    .map(({ token }) => MECHANICS[token].icon)}
                </span>
              </li>
            ))}
          </ul>
          {game.phase === "closed" ? (
            <p className="pop font-bold font-heading text-[4.5cqw] leading-none">Lukket</p>
          ) : (
            <div className="flex flex-col items-end gap-[0.6cqw] whitespace-nowrap font-extrabold font-heading text-[3.4cqw] leading-none">
              <Worth game={game} />
              <Countdown closesAt={game.closesAt} />
            </div>
          )}
        </div>
      </div>
      <Announcements plays={game.plays} />
    </>
  );
}
