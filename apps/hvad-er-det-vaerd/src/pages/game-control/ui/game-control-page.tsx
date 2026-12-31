import { HotkeyButton } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";
import { useState } from "react";

import { useHostData, useLiveGame } from "../../../shared/api/index.ts";
import type { GameCode, HostAction, LiveGame, Reveal } from "../../../shared/api/index.ts";
import {
  MECHANICS,
  formatGuess,
  formatKroner,
  navigate,
  usePending,
} from "../../../shared/lib/index.ts";
import { Countdown, ErrorText, Worth } from "../../../shared/ui/index.ts";
import {
  Awards,
  ClosenessTable,
  RoundResults,
  Standings,
} from "../../../widgets/scoreboard/index.ts";
import { TeamList } from "./team-list.tsx";

function isOver(game: LiveGame) {
  return (
    game.phase === "finished" &&
    game.hiddenCards === 0 &&
    (game.isHistoryShown || game.rounds.length === 0)
  );
}

function advanceLabel(game: LiveGame) {
  switch (game.phase) {
    case "lobby": {
      return "Start spillet";
    }
    case "intro": {
      return game.hiddenCards > 0 ? "Vis næste regel" : "Vis tingen";
    }
    case "bidding": {
      return "Luk for bud";
    }
    case "closed": {
      if (game.hasResults) {
        return "Vis resultatet";
      }
      return game.mechanics.includes("wheel") ? "Vis Lykkehjulet" : "Gå til prisen";
    }
    case "wheel": {
      return game.hiddenCards > 0 ? "Drej hjulet" : "Gå til prisen";
    }
    case "revealed": {
      if (game.revealCount === 0) {
        return game.questsShown === 0 ? "Vis prisen" : "Vis svaret";
      }
      if (game.hiddenCards > 0) {
        const card = game.questsShown === 0 ? "bud" : "gæt";
        return game.hiddenCards === 1
          ? `Vis det bedste ${card}`
          : `Vis næste ${card} (${game.hiddenCards})`;
      }
      if (game.questsShown < (game.item?.sideQuests.length ?? 0)) {
        return "Vis næste sidequest";
      }
      return game.itemNumber < game.itemCount ? "Næste ting" : "Vis slutstilling";
    }
    case "finished": {
      if (game.hiddenCards > 0) {
        return `Vis næste vinder (${game.hiddenCards})`;
      }
      return isOver(game) ? "Spillet er slut" : "Vis aftenens ting";
    }
    default: {
      return game.phase satisfies never;
    }
  }
}

function RevealedRound({ round }: { round: Reveal }) {
  const { price } = round;
  return price === null ? null : (
    <section>
      <p className="mb-3 font-bold font-heading text-4xl">{formatKroner(price)}</p>
      <RoundResults round={{ price, teams: round.teams }} you={null} />
      {round.quests.map((quest) => (
        <p key={quest.id} className="flex justify-between gap-3 border-t py-2">
          {quest.question}{" "}
          <strong>{quest.answer === null ? "?" : formatGuess(quest.answer, quest.unit)}</strong>
        </p>
      ))}
    </section>
  );
}

function TvAddress({ code }: { code: GameCode }) {
  return (
    <section>
      <p className="mb-1 text-muted-foreground text-sm">Åbn på TV’et</p>
      <p className="break-words font-bold text-xl">
        {window.location.host}
        <wbr />
        /tv/{code}
      </p>
    </section>
  );
}

function PresenterNote({ game, isSecret }: { game: LiveGame; isSecret: boolean }) {
  const { presenterNotes } = useHostData();
  const [notes] = useState(() => presenterNotes(game.code));
  const { data } = useLiveQuery((query) => query.from({ note: notes }));
  const note = data.find(({ itemNumber }) => itemNumber === game.itemNumber);
  return (
    <section aria-label="Læs op" className="min-h-40">
      <p className="mb-1 text-muted-foreground text-sm">
        {isSecret
          ? "Hemmeligt! Læs først op, når tingen er afsløret"
          : "Læs op (kun du kan se teksten)"}
      </p>
      <p className="whitespace-pre-line text-lg">{note?.description}</p>
    </section>
  );
}

function Controls({ game }: { game: LiveGame }) {
  const { api } = useHostData();
  const { error, isPending, run } = usePending();
  const hasVideo =
    typeof game.item?.video === "string" && (game.phase === "bidding" || game.phase === "closed");
  const isUntitled = game.mechanics.includes("untitled");
  const isSecret =
    isUntitled && !game.hasResults && game.phase !== "revealed" && game.phase !== "finished";
  const send = (action: HostAction) => {
    run(() =>
      api.command(game.code, {
        action,
        phase: game.phase,
        itemNumber: game.itemNumber,
        questsShown: game.questsShown,
        revealCount: game.revealCount,
      }),
    );
  };
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h1 className="font-extrabold text-2xl tracking-widest">{game.code}</h1>
          <p className="truncate text-muted-foreground text-sm">{game.quizTitle}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <HotkeyButton
            hotkey="S"
            variant="outline"
            onClick={() => {
              window.open(`/skaerm/${game.code}`, "_blank");
            }}
          >
            Storskærm
          </HotkeyButton>
          <HotkeyButton
            hotkey="Q"
            variant="ghost"
            onClick={() => {
              navigate("/vaert");
            }}
          >
            Oversigt
          </HotkeyButton>
        </div>
      </header>
      <div className="flex flex-1 flex-col gap-6 px-4 py-5">
        <div className="flex items-center justify-between gap-2">
          <HotkeyButton
            hotkey="ArrowLeft"
            variant="outline"
            className="h-11 sm:h-11"
            disabled={isPending || (game.itemNumber <= 1 && game.phase !== "finished")}
            onClick={() => {
              send("previous");
            }}
          >
            Forrige
          </HotkeyButton>
          <p className="text-center text-muted-foreground">
            {game.itemNumber === 0
              ? `${game.itemCount} ting i quizzen`
              : `Ting ${game.itemNumber} af ${game.itemCount}`}
          </p>
          <HotkeyButton
            hotkey="ArrowRight"
            variant="outline"
            className="h-11 sm:h-11"
            disabled={isPending || game.itemNumber === 0 || game.itemNumber >= game.itemCount}
            onClick={() => {
              send("next");
            }}
          >
            Næste
          </HotkeyButton>
        </div>
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="min-h-7 font-bold text-lg">
              {game.introduction === null
                ? (game.round?.title ?? game.item?.title ?? (isSecret ? "??? (hemmelig)" : null))
                : `Ny regel: ${MECHANICS[game.introduction].name}`}
            </p>
            <p>
              {game.mechanics
                .map((mechanic) => `${MECHANICS[mechanic].icon} ${MECHANICS[mechanic].name}`)
                .join("  ")}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end font-extrabold font-heading text-2xl">
            <Worth game={game} />
            <Countdown closesAt={game.closesAt} />
          </div>
        </div>
        {game.phase === "lobby" ? <TvAddress code={game.code} /> : null}
        {game.itemNumber === 0 ||
        (game.phase === "revealed" && !isUntitled) ||
        game.phase === "finished" ? null : (
          <PresenterNote game={game} isSecret={isSecret} />
        )}
        {game.round === null ? null : <RevealedRound round={game.round} />}
        {game.phase === "finished" && game.hiddenCards === 0 ? (
          <>
            <Standings game={game} showGained={false} />
            <Awards game={game} />
            <ClosenessTable game={game} />
          </>
        ) : null}
        <TeamList
          game={game}
          onRemove={(teamId) => {
            run(() => api.removeTeam(game.code, teamId));
          }}
        />
      </div>
      <section
        aria-label="Styring"
        className="sticky bottom-0 flex flex-col gap-2 border-t bg-sky-day px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        {error === null ? null : <ErrorText>{error}</ErrorText>}
        {hasVideo ? (
          <div className="grid grid-cols-2 gap-2">
            <HotkeyButton
              hotkey="V"
              variant="outline"
              className="h-12 sm:h-12"
              disabled={isPending}
              onClick={() => {
                send("play-video");
              }}
            >
              ▶️ Afspil video
            </HotkeyButton>
            <HotkeyButton
              hotkey="X"
              variant="outline"
              className="h-12 sm:h-12"
              disabled={isPending || game.videoStartedAt === null}
              onClick={() => {
                send("stop-video");
              }}
            >
              ⏹️ Stop video
            </HotkeyButton>
          </div>
        ) : null}
        {game.phase === "revealed" || game.phase === "finished" ? (
          <HotkeyButton
            hotkey="A"
            variant="outline"
            className="h-12 sm:h-12"
            disabled={
              isPending ||
              game.hiddenCards === 0 ||
              (game.phase === "revealed" && game.revealCount === 0)
            }
            onClick={() => {
              send("reveal-all");
            }}
          >
            Vis resten på én gang
          </HotkeyButton>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <HotkeyButton
              hotkey="T"
              variant="outline"
              className="h-12 sm:h-12"
              disabled={isPending || game.phase !== "bidding" || game.stripteaseAt !== null}
              onClick={() => {
                send("countdown");
              }}
            >
              Luk om 30 sek.
            </HotkeyButton>
            {game.phase === "bidding" && game.hasHourglass ? (
              <HotkeyButton
                hotkey="H"
                variant="outline"
                className="h-12 sm:h-12"
                disabled={isPending || game.hourglassAt !== null}
                onClick={() => {
                  send("hourglass");
                }}
              >
                ⏳ Vend timeglasset
              </HotkeyButton>
            ) : (
              <HotkeyButton
                hotkey="G"
                variant="outline"
                className="h-12 sm:h-12"
                disabled={isPending || game.phase !== "closed" || game.hasResults}
                onClick={() => {
                  send("reopen");
                }}
              >
                Genåbn
              </HotkeyButton>
            )}
          </div>
        )}
        <HotkeyButton
          hotkey="N"
          size="xl"
          className="h-16 text-xl sm:h-16 sm:text-xl"
          disabled={isPending || isOver(game)}
          onClick={() => {
            send("advance");
          }}
        >
          {advanceLabel(game)}
        </HotkeyButton>
      </section>
    </main>
  );
}

export function GameControlPage({ code }: { code: GameCode }) {
  const { game } = useLiveGame(code, null);
  return game === null ? <p className="p-6">Finder spillet …</p> : <Controls game={game} />;
}
