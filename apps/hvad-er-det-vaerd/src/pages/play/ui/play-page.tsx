import { cn, useHotkeyPress } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { useLiveGame } from "../../../shared/api/index.ts";
import type { GameCode, LiveGame, TeamSession } from "../../../shared/api/index.ts";
import { readTeamSession } from "../../../shared/lib/index.ts";
import { CardBack, TarotCard } from "../../../shared/ui/index.ts";
import { BidForm } from "./bid-form.tsx";
import { TeamForm } from "./team-form.tsx";
import { Tokens } from "./tokens.tsx";

const SKIES: Record<LiveGame["phase"], string> = {
  lobby: "bg-sky-sun",
  intro: "bg-sky-night text-white",
  wheel: "bg-sky-night text-white",
  bidding: "bg-sky-day",
  closed: "bg-sky-day",
  revealed: "bg-sky-dusk",
  finished: "bg-sky-dusk",
};

function Waiting({ game, onCheer }: { game: LiveGame; onCheer: () => void }) {
  const { buttonProps } = useHotkeyPress("Space", true);
  const team = game.teams.find(({ id }) => id === game.you?.teamId);
  return (
    <button
      type="button"
      {...buttonProps}
      aria-label="Send din emoji til storskærmen"
      className="group flex min-h-dvh w-full cursor-pointer touch-manipulation select-none flex-col items-center justify-center gap-8 p-6"
      onClick={onCheer}
    >
      <span className="block w-3/5 max-w-60 transition-transform duration-100 group-active:scale-90 group-data-pressed:scale-90">
        {game.phase === "lobby" ? (
          <TarotCard title={team?.name} className="deal aspect-[3/5] -rotate-2">
            <span className="sway text-[45cqi]">{team?.emoji}</span>
          </TarotCard>
        ) : (
          <CardBack className="deal aspect-[3/5] rotate-2" />
        )}
      </span>
      {game.phase === "lobby" ? null : (
        <span className="font-bold font-heading text-4xl">
          {game.phase === "closed" ? "Lukket" : "Se skærmen"}
        </span>
      )}
    </button>
  );
}

function TeamGame({
  code,
  session,
  onRejoined,
}: {
  code: GameCode;
  session: TeamSession;
  onRejoined: (session: TeamSession) => void;
}) {
  const { game, connection } = useLiveGame(code, session.token);
  if (game === null) {
    return <p className="p-6">Finder spillet …</p>;
  }
  if (game.you === null) {
    return <TeamForm code={code} onJoined={onRejoined} />;
  }
  return (
    <main className={cn("min-h-dvh transition-colors duration-500", SKIES[game.phase])}>
      {game.phase === "bidding" ? (
        <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
          <BidForm key={game.itemNumber} game={game} session={session} />
          <Tokens key={`tokens:${game.itemNumber}`} game={game} session={session} />
        </div>
      ) : (
        <Waiting game={game} onCheer={connection.cheer} />
      )}
    </main>
  );
}

export function PlayPage({ code }: { code: GameCode }) {
  const [session, setSession] = useState(() => readTeamSession(code));
  return session === null ? (
    <TeamForm code={code} onJoined={setSession} />
  ) : (
    <TeamGame key={session.token} code={code} session={session} onRejoined={setSession} />
  );
}
