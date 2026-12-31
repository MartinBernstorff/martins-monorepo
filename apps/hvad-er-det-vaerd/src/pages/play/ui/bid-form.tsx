import { HotkeyButton, Input, parseDkkInput } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { KronerSchema, playerApi } from "../../../shared/api/index.ts";
import type { LiveGame, QuestId, TeamSession } from "../../../shared/api/index.ts";
import { formatGuess, formatKroner, parseGuess, usePending } from "../../../shared/lib/index.ts";
import { Countdown, ErrorText, TurningCard, Worth } from "../../../shared/ui/index.ts";

const FIELD_CLASS =
  "font-bold tabular-nums [&_input]:h-14 [&_input]:text-center [&_input]:text-2xl";

export function BidForm({ game, session }: { game: LiveGame; session: TeamSession }) {
  const [price, setPrice] = useState("");
  const [answers, setAnswers] = useState<ReadonlyMap<QuestId, string>>(new Map());
  const { error, isPending, run } = usePending();
  const placed = game.you?.bid ?? null;
  const quests = game.item?.sideQuests ?? [];

  const amount = price === "" ? null : KronerSchema.safeParse(parseDkkInput(price));
  const filled = quests.flatMap(({ id }) => {
    const text = answers.get(id) ?? "";
    return text === "" ? [] : [{ questId: id, value: parseGuess(text) }];
  });
  const guesses = filled.flatMap(({ questId, value }) =>
    value === null ? [] : [{ questId, value }],
  );
  const isInvalid = amount?.success === false || guesses.length < filled.length;
  const isEmpty = amount === null && filled.length === 0;
  const hasAnswered = placed !== null || (game.you?.guesses ?? []).length > 0;

  const team = game.teams.find(({ id }) => id === game.you?.teamId);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isInvalid && !isEmpty) {
          run(async () => {
            await playerApi.bid(game.code, {
              token: session.token,
              amount: amount?.data ?? null,
              guesses,
            });
            setPrice("");
            setAnswers(new Map());
          });
        }
      }}
    >
      <TurningCard isFaceUp={hasAnswered} className="mx-auto h-24 w-17">
        <span className="text-[50cqi] leading-none">{team?.emoji}</span>
      </TurningCard>
      <div className="flex min-h-10 justify-center gap-4 font-extrabold font-heading text-3xl">
        <Worth game={game} />
        <Countdown closesAt={game.closesAt} />
      </div>
      <div className="flex flex-col gap-1 text-center">
        <label htmlFor="price">Pris i kroner</label>
        <Input
          id="price"
          nativeInput
          inputMode="numeric"
          autoComplete="off"
          placeholder={placed === null ? "?" : formatKroner(placed)}
          value={price}
          className={FIELD_CLASS}
          onChange={(event) => {
            setPrice(event.target.value);
          }}
        />
      </div>
      {quests.map((quest) => {
        const guess = game.you?.guesses.find(({ questId }) => questId === quest.id);
        return (
          <div key={quest.id} className="flex flex-col gap-1 text-center">
            <label htmlFor={quest.id}>
              {quest.question} {quest.unit === "" ? "" : `(${quest.unit})`}
            </label>
            <Input
              id={quest.id}
              nativeInput
              inputMode="decimal"
              autoComplete="off"
              placeholder={guess === undefined ? "?" : formatGuess(guess.value, quest.unit)}
              value={answers.get(quest.id) ?? ""}
              className={FIELD_CLASS}
              onChange={(event) => {
                setAnswers(new Map([...answers, [quest.id, event.target.value]]));
              }}
            />
          </div>
        );
      })}
      <HotkeyButton
        hotkey="Mod+Enter"
        type="submit"
        size="xl"
        className="h-14 text-xl sm:h-14 sm:text-xl"
        disabled={isEmpty || isInvalid || isPending}
      >
        {hasAnswered ? "Ret" : "Byd"}
      </HotkeyButton>
      <ErrorText>{error ?? (isInvalid ? "Skriv kun tal." : null)}</ErrorText>
    </form>
  );
}
