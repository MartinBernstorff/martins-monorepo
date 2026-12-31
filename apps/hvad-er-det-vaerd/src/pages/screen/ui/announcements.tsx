import { useState } from "react";

import type { LiveGame } from "../../../shared/api/index.ts";
import { MECHANICS } from "../../../shared/lib/index.ts";
import { TarotCard } from "../../../shared/ui/index.ts";

export function Announcements({ plays }: { plays: LiveGame["plays"] }) {
  const [alreadyPlayed] = useState(plays.length);
  const announced = plays.map((play, index) => ({ ...play, order: index + 1 }));
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      {announced.slice(alreadyPlayed).map(({ order, token, name, emoji }) => (
        <TarotCard
          key={order}
          title={<span className="text-[12cqi]">{MECHANICS[token].name}</span>}
          isWinner
          className="announcement col-start-1 row-start-1 h-[40cqw] w-[26cqw]"
        >
          <span className="text-[45cqi] leading-tight">{MECHANICS[token].icon}</span>
          <span className="px-[4cqi] text-center font-bold text-[9cqi] leading-tight">
            {name === null ? "Nogen lurer på jer" : `${emoji ?? ""} ${name}`}
          </span>
        </TarotCard>
      ))}
    </div>
  );
}
