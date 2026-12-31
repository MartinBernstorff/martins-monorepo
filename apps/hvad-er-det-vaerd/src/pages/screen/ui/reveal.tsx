import { cn } from "@martins-monorepo/ui-lib";
import { Fragment } from "react";

import type { LiveGame } from "../../../shared/api/index.ts";
import { MECHANICS, WHEEL_OUTCOMES, formatKroner } from "../../../shared/lib/index.ts";
import { TarotCard, TurningCard } from "../../../shared/ui/index.ts";
import { PhotoCarousel } from "./photo-carousel.tsx";
import { QuestResult } from "./quest-result.tsx";

const PRICE_STYLE = "whitespace-nowrap font-bold font-heading text-[16cqi] leading-none";
const TURN_MS = 900;

const PRICE_SHARES = [1, 0.7, 0.56, 0.48];
const SMALLEST_PRICE_SHARE = 0.4;

const TILTS = [-2, 1.5, -1, 2, -1.5];

export function Reveal({ game }: { game: LiveGame }) {
  const { round } = game;
  if (round === null) {
    return null;
  }
  const { teams, quests, hiddenBids } = round;
  const bids = [...Array.from({ length: hiddenBids }, () => null), ...teams].map(
    (bid, index, all) => ({
      bid,
      fromLast: all.length - index,
    }),
  );
  const priceShare = PRICE_SHARES[quests.length] ?? SMALLEST_PRICE_SHARE;
  const title = <span className="line-clamp-1 text-[5.5cqi]">{round.title}</span>;
  return (
    <Fragment key={round.itemId}>
      <div
        className="absolute inset-0 origin-left transition-transform duration-700 ease-out motion-reduce:transition-none"
        style={{ transform: `scale(${priceShare})` }}
      >
        <div className="deal absolute top-[4%] left-[29%] h-[42%] w-[42%]">
          <TurningCard
            isFaceUp={round.price !== null}
            back={
              <TarotCard title={title} className="size-full">
                <span className={PRICE_STYLE}>?</span>
              </TarotCard>
            }
            title={title}
            className="size-full"
          >
            <span className={PRICE_STYLE}>
              {round.price === null ? null : formatKroner(round.price)}
            </span>
          </TurningCard>
        </div>
        {game.mechanics.some((mechanic) => mechanic === "blind" || mechanic === "untitled") &&
        round.image !== null ? (
          <div className="deal absolute top-[6%] left-[4%] h-[38%] w-[22%] -rotate-3">
            <TarotCard className="size-full">
              <PhotoCarousel images={[round.image]} />
            </TarotCard>
          </div>
        ) : null}
        {game.wheel === null ? null : (
          <div className="deal absolute top-[9%] left-[76%] h-[32%] w-[14%] rotate-3">
            <TarotCard className="size-full">
              <span className="font-extrabold text-[45cqi]">
                {WHEEL_OUTCOMES[game.wheel].short}
              </span>
            </TarotCard>
          </div>
        )}
        <ol className="absolute inset-x-[3%] top-[50%] bottom-[2%] flex flex-wrap content-center items-end justify-center gap-[1.3cqw]">
          {bids.map(({ bid, fromLast }, index) => {
            const isWinner = bid?.rank === 1 && !bid.isBust;
            const isTall = isWinner || (bid === null && index === 0);
            return (
              <li
                key={fromLast}
                className={cn(
                  "min-w-[8cqw] max-w-[17cqw] flex-1",
                  isWinner ? "deal-winner" : "deal",
                )}
                style={{
                  rotate: `${TILTS[index % TILTS.length] ?? 0}deg`,
                  animationDelay: isWinner ? `0ms, ${TURN_MS}ms` : "0ms",
                }}
              >
                <TurningCard
                  isFaceUp={bid !== null}
                  title={
                    <span className="block truncate font-sans font-semibold text-[9cqi]">
                      {bid?.name}
                    </span>
                  }
                  isWinner={isWinner}
                  className={isTall ? "aspect-[17/23]" : "aspect-[17/20]"}
                >
                  <span className="text-[38cqi] leading-tight">{bid?.emoji}</span>
                  {bid === null || bid.bid === bid.placedBid ? null : (
                    <s className="whitespace-nowrap text-[9cqi] leading-none">
                      {bid.placedBid === null ? "" : formatKroner(bid.placedBid)}
                    </s>
                  )}
                  <span className="whitespace-nowrap font-bold font-heading text-[16cqi] leading-none">
                    {typeof bid?.bid === "number" ? formatKroner(bid.bid) : "–"}
                  </span>
                  <span className="min-h-[15cqi] whitespace-nowrap text-[13cqi] leading-tight">
                    {bid?.isBust === true ? "💥" : ""}
                    {bid?.marks.map(({ token, by }) => `${MECHANICS[token].icon}${by ?? ""} `)}
                  </span>
                </TurningCard>
              </li>
            );
          })}
        </ol>
      </div>
      <ul
        className="absolute inset-y-[4%] right-[2%] flex gap-[1.3cqw]"
        style={{ width: `${(1 - priceShare) * 100 - 2}%` }}
      >
        {quests.map((quest) => (
          <QuestResult key={quest.id} quest={quest} />
        ))}
      </ul>
    </Fragment>
  );
}
