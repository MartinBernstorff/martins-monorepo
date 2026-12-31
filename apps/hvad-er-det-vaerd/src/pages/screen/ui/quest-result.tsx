import { cn } from "@martins-monorepo/ui-lib";

import type { Reveal } from "../../../shared/api/index.ts";
import { formatGuess } from "../../../shared/lib/index.ts";
import { TurningCard } from "../../../shared/ui/index.ts";

const TURN_DELAY_MS = 900;
const LARGEST_GUESS_CQI = 11;
const GUESSES_HEIGHT_CQI = 80;

export function QuestResult({ quest }: { quest: Reveal["quests"][number] }) {
  const guesses = [...Array.from({ length: quest.hiddenGuesses }, () => null), ...quest.teams].map(
    (team, index, all) => ({ team, fromLast: all.length - index }),
  );
  const fontSize = Math.min(LARGEST_GUESS_CQI, GUESSES_HEIGHT_CQI / Math.max(1, guesses.length));
  return (
    <li className="slide-in h-full min-w-0 flex-1 odd:rotate-1 even:-rotate-1">
      <TurningCard
        arrivalDelayMs={TURN_DELAY_MS}
        top={
          <span className="line-clamp-3 font-heading text-[10cqi] tracking-normal">
            {quest.question}
          </span>
        }
        className="size-full"
      >
        <p className="px-[4cqi] py-[5cqi] text-center font-bold font-heading text-[19cqi] leading-none">
          {quest.answer === null ? (
            "?"
          ) : (
            <span className="pop inline-block">{formatGuess(quest.answer, quest.unit)}</span>
          )}
        </p>
        <ol
          className="flex min-h-0 w-full flex-1 flex-col justify-center px-[5cqi] pb-[4cqi]"
          style={{ fontSize: `${fontSize}cqi` }}
        >
          {guesses.map(({ team, fromLast }) => (
            <li
              key={fromLast}
              aria-label={team?.name}
              className={cn(
                "my-[0.12em] flex h-[1.3em] items-center rounded-[2cqi]",
                team === null && "bg-muted",
                team?.rank === 1 && "bg-sticker",
              )}
            >
              {team === null ? null : (
                <span className="pop flex w-full items-center justify-between gap-[3cqi] px-[4cqi] font-bold leading-none">
                  <span>{team.emoji}</span>
                  <span className="truncate leading-[1.3] tabular-nums">
                    {team.guess === null ? "–" : formatGuess(team.guess, quest.unit)}
                  </span>
                </span>
              )}
            </li>
          ))}
        </ol>
      </TurningCard>
    </li>
  );
}
