import { cn } from "@martins-monorepo/ui-lib";

import { useLiveGame } from "../../../shared/api/index.ts";
import type { GameCode, LiveGame } from "../../../shared/api/index.ts";
import { Awards, ClosenessTable } from "../../../widgets/scoreboard/index.ts";
import { Bidding } from "./bidding.tsx";
import { Cheers } from "./cheers.tsx";
import { Finale } from "./finale.tsx";
import { Introduction } from "./introduction.tsx";
import { Lobby } from "./lobby.tsx";
import { Reveal } from "./reveal.tsx";
import { Video } from "./video.tsx";
import { WheelOfFortune } from "./wheel-of-fortune.tsx";

const SKIES: Record<LiveGame["phase"], string> = {
  lobby: "bg-sky-sun",
  intro: "bg-sky-night",
  wheel: "bg-sky-night",
  bidding: "bg-sky-day",
  closed: "bg-sky-day",
  revealed: "bg-sky-dusk",
  finished: "bg-sky-night",
};

function CurrentPhase({ game }: { game: LiveGame }) {
  switch (game.phase) {
    case "lobby": {
      return <Lobby game={game} />;
    }
    case "intro": {
      return game.introduction === null ? null : (
        <Introduction key={game.introduction} mechanic={game.introduction} />
      );
    }
    case "wheel": {
      return <WheelOfFortune game={game} />;
    }
    case "bidding":
    case "closed": {
      return <Bidding key={game.itemNumber} game={game} />;
    }
    case "revealed": {
      return <Reveal game={game} />;
    }
    case "finished": {
      return <Finale game={game} />;
    }
    default: {
      return game.phase satisfies never;
    }
  }
}

export function ScreenPage({ code }: { code: GameCode }) {
  const { game, connection } = useLiveGame(code, null);
  if (game === null) {
    return <p className="p-6">Finder spillet …</p>;
  }
  const hasRays = game.phase === "lobby" || game.phase === "revealed";
  return (
    <main>
      <div
        className={cn(
          "grid h-dvh place-items-center overflow-hidden transition-colors duration-500",
          SKIES[game.phase],
        )}
      >
        <div className={cn("col-start-1 row-start-1 size-full", hasRays && "sky-rays")} />
        <div className="tv-stage col-start-1 row-start-1">
          <CurrentPhase game={game} />
          {typeof game.item?.video === "string" ? (
            <Video
              key={game.videoStartedAt}
              video={game.item.video}
              isPlaying={game.videoStartedAt !== null}
            />
          ) : null}
          <Cheers connection={connection} />
        </div>
      </div>
      {game.phase === "finished" && game.hiddenCards === 0 ? (
        <div className="flex flex-col gap-10 p-[4vw] text-[1.6vw]">
          <Awards game={game} />
          <ClosenessTable game={game} />
        </div>
      ) : null}
    </main>
  );
}
