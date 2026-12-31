import { DestructiveActionButton, HotkeyButton, Input, cn } from "@martins-monorepo/ui-lib";
import { eq, useLiveQuery } from "@tanstack/react-db";
import { useState } from "react";

import { QuizTitleSchema, imageUrl, useHostData } from "../../../shared/api/index.ts";
import type { ItemId, Quiz, QuizId } from "../../../shared/api/index.ts";
import { MECHANICS, formatKroner, navigate, usePending } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";
import { AddItems } from "./add-items.tsx";
import { ItemForm } from "./item-form.tsx";

function ItemList({
  quiz,
  selected,
  onSelect,
}: {
  quiz: Quiz;
  selected: ItemId | undefined;
  onSelect: (id: ItemId) => void;
}) {
  return (
    <ol>
      {quiz.items.map((item, index) => {
        const [image] = item.images;
        return (
          <li key={item.id} className="border-t">
            <button
              type="button"
              aria-current={item.id === selected}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 px-2 py-2 text-left hover:bg-muted",
                item.id === selected && "bg-muted",
              )}
              onClick={() => {
                onSelect(item.id);
              }}
            >
              <span className="w-6 text-muted-foreground tabular-nums">{index + 1}</span>
              {image === undefined ? (
                <span className="size-12 rounded-md bg-muted" />
              ) : (
                <img src={imageUrl(image)} alt="" className="size-12 rounded-md object-cover" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate">{item.title}</span>
                {item.mechanics.length === 0 ? null : (
                  <span className="flex gap-1.5 text-sm leading-tight">
                    {item.mechanics.map((mechanic) => (
                      <span key={mechanic} title={MECHANICS[mechanic].name}>
                        {MECHANICS[mechanic].icon}
                      </span>
                    ))}
                  </span>
                )}
              </span>
              <strong className="whitespace-nowrap tabular-nums">{formatKroner(item.price)}</strong>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function QuizEditor({ quiz }: { quiz: Quiz }) {
  const { api, quizzes, changeQuiz } = useHostData();
  const { error, isPending, run } = usePending();
  const [selectedId, setSelectedId] = useState<ItemId | null>(null);
  const selected = quiz.items.find(({ id }) => id === selectedId) ?? quiz.items[0];
  const select = (step: number) => {
    const index = quiz.items.findIndex((item) => item === selected);
    setSelectedId((quiz.items[index + step] ?? selected)?.id ?? null);
  };

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-6 p-6">
      <header className="flex flex-wrap items-center gap-2">
        <Input
          nativeInput
          size="lg"
          className="min-w-60 flex-1 font-bold"
          aria-label="Quizzens titel"
          key={quiz.title}
          defaultValue={quiz.title}
          onBlur={(event) => {
            const title = QuizTitleSchema.safeParse(event.target.value);
            if (title.success && title.data !== quiz.title) {
              run(() => changeQuiz(quiz.id, { type: "rename", title: title.data }));
            }
          }}
        />
        <HotkeyButton
          hotkey="Q"
          variant="outline"
          onClick={() => {
            navigate("/vaert");
          }}
        >
          Oversigt
        </HotkeyButton>
        <DestructiveActionButton
          hotkey="Alt+Shift+Backspace"
          variant="destructive-ghost"
          confirmTitle={`Slet ${quiz.title}?`}
          confirmDescription="Quizzen og alle dens ting bliver slettet. Det kan ikke fortrydes."
          confirmLabel="Slet quizzen"
          onConfirm={() => {
            quizzes.delete(quiz.id);
            navigate("/vaert");
          }}
        >
          Slet quiz
        </DestructiveActionButton>
        <HotkeyButton
          hotkey="S"
          disabled={isPending || quiz.items.length === 0}
          onClick={() => {
            run(async () => {
              const { code } = await api.createGame(quiz.id);
              navigate(`/vaert/spil/${code}`);
            });
          }}
        >
          Start et spil
        </HotkeyButton>
      </header>
      {error === null ? null : <ErrorText>{error}</ErrorText>}
      {selected === undefined ? (
        <p>Quizzen er tom. Søg efter noget sjovt nedenfor.</p>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <ItemList quiz={quiz} selected={selected.id} onSelect={setSelectedId} />
            <div className="flex gap-2">
              <HotkeyButton
                hotkey="K"
                variant="ghost"
                onClick={() => {
                  select(-1);
                }}
              >
                Forrige
              </HotkeyButton>
              <HotkeyButton
                hotkey="J"
                variant="ghost"
                onClick={() => {
                  select(1);
                }}
              >
                Næste
              </HotkeyButton>
            </div>
          </div>
          <ItemForm key={selected.id} quiz={quiz} item={selected} />
        </div>
      )}
      <AddItems quiz={quiz} />
    </main>
  );
}

export function QuizEditorPage({ id }: { id: QuizId }) {
  const { quizzes } = useHostData();
  const { data, isLoading } = useLiveQuery((query) =>
    query.from({ quiz: quizzes }).where(({ quiz }) => eq(quiz.id, id)),
  );
  const [quiz] = data;
  if (quiz === undefined) {
    return <p className="p-6">{isLoading ? "Henter quizzen …" : "Quizzen findes ikke."}</p>;
  }
  return <QuizEditor quiz={quiz} />;
}
