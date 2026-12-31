import type { LiveGame } from "../../../shared/api/index.ts";
import { formatKroner } from "../../../shared/lib/index.ts";

export function Awards({ game }: { game: LiveGame }) {
  const { awards } = game;
  if (awards === null) {
    return null;
  }
  const { bestBid, optimist, pessimist } = awards;
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-4 *:min-w-56 *:flex-1 [&_dt]:text-[0.85em] [&_dt]:text-muted-foreground">
      {bestBid === null ? null : (
        <div>
          <dt>Aftenens bedste bud</dt>
          <dd className="font-bold text-[1.25em]">{bestBid.name}</dd>
          <dd>
            {formatKroner(bestBid.bid)} for “{bestBid.title}” til {formatKroner(bestBid.price)}
          </dd>
        </div>
      )}
      {optimist === null ? null : (
        <div>
          <dt>Betaler gerne for meget</dt>
          <dd className="font-bold text-[1.25em]">{optimist.name}</dd>
          <dd>bød typisk {optimist.percent} % over prisen</dd>
        </div>
      )}
      {pessimist === null ? null : (
        <div>
          <dt>Født til at prutte</dt>
          <dd className="font-bold text-[1.25em]">{pessimist.name}</dd>
          <dd>bød typisk {-pessimist.percent} % under prisen</dd>
        </div>
      )}
    </dl>
  );
}
