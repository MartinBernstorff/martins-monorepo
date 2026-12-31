import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";
import { useState } from "react";

import { QuizTitleSchema, useHostData } from "../../../shared/api/index.ts";
import type { GameSummary } from "../../../shared/api/index.ts";
import { navigate, usePending } from "../../../shared/lib/index.ts";
import { ErrorText, Wordmark } from "../../../shared/ui/index.ts";

const PHASE_NAMES: Record<GameSummary["phase"], string> = {
  lobby: "Venter på hold",
  intro: "Ny regel",
  wheel: "Lykkehjulet",
  bidding: "I gang",
  closed: "I gang",
  revealed: "I gang",
  finished: "Slut",
};

const ROW_CLASS =
  "flex w-full cursor-pointer items-baseline justify-between gap-4 border-t px-2 py-3 text-left hover:bg-muted";

function openOnClick(path: string) {
  return (event: { preventDefault: () => void }) => {
    event.preventDefault();
    navigate(path);
  };
}

export function HostPage() {
  const { quizzes, games, createQuiz } = useHostData();
  const { data: allQuizzes } = useLiveQuery((query) =>
    query.from({ quiz: quizzes }).orderBy(({ quiz }) => quiz.createdAt, "desc"),
  );
  const { data: allGames } = useLiveQuery((query) =>
    query.from({ game: games }).orderBy(({ game }) => game.createdAt, "desc"),
  );
  const [text, setText] = useState("");
  const { error, isPending, run } = usePending();
  const title = QuizTitleSchema.safeParse(text);

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-10 p-6">
      <Wordmark />
      <section>
        <h2 className="mb-2 font-bold font-heading text-2xl">Quizzer</h2>
        <ul>
          {allQuizzes.map((quiz) => (
            <li key={quiz.id}>
              <a
                href={`/vaert/quiz/${quiz.id}`}
                className={ROW_CLASS}
                onClick={openOnClick(`/vaert/quiz/${quiz.id}`)}
              >
                <span className="font-bold">{quiz.title}</span>
                <span className="text-muted-foreground">{quiz.items.length} ting</span>
              </a>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2 border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.success) {
              run(async () => {
                const quiz = await createQuiz(title.data);
                navigate(`/vaert/quiz/${quiz.id}`);
              });
            }
          }}
        >
          <Input
            nativeInput
            aria-label="Titel på ny quiz"
            placeholder="Titel på ny quiz"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
            }}
          />
          <HotkeyButton hotkey="Mod+Enter" type="submit" disabled={!title.success || isPending}>
            Opret quiz
          </HotkeyButton>
        </form>
        <ErrorText>{error}</ErrorText>
      </section>
      <section>
        <h2 className="mb-2 font-bold font-heading text-2xl">Spil</h2>
        {allGames.length === 0 ? (
          <p className="text-muted-foreground">Åbn en quiz for at starte et spil.</p>
        ) : null}
        <ul>
          {allGames.map((game) => (
            <li key={game.code}>
              <a
                href={`/vaert/spil/${game.code}`}
                className={ROW_CLASS}
                onClick={openOnClick(`/vaert/spil/${game.code}`)}
              >
                <span>
                  <strong>{game.code}</strong> {game.quizTitle}
                </span>
                <span className="text-muted-foreground">
                  {PHASE_NAMES[game.phase]}, {game.teamCount} hold
                </span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
