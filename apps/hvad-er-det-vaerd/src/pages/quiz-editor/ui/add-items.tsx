import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import type { HotkeyButtonProps } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { ItemDraftSchema, SearchQuerySchema, useHostData } from "../../../shared/api/index.ts";
import type { Quiz, SearchHit } from "../../../shared/api/index.ts";
import { formatKroner, usePending } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";

const ADD_HOTKEYS: readonly HotkeyButtonProps["hotkey"][] = [
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
];

export function AddItems({ quiz }: { quiz: Quiz }) {
  const { api, importListing, changeQuiz } = useHostData();
  const [text, setText] = useState("");
  const [hits, setHits] = useState<readonly SearchHit[]>([]);
  const { error, isPending, run } = usePending();
  const query = SearchQuerySchema.safeParse(text);
  const added = new Set(quiz.items.map(({ sourceUrl }) => sourceUrl));

  const submit = () => {
    if (text.includes("dba.dk/")) {
      run(async () => {
        await importListing(quiz.id, text.trim());
        setText("");
      });
    } else if (query.success) {
      run(async () => {
        const found = await api.search(query.data);
        setHits(found);
        if (found.length === 0) {
          throw new Error("DBA fandt ingen ting med en pris.");
        }
      });
    }
  };

  return (
    <section>
      <h2 className="mb-2 font-bold font-heading text-xl">Tilføj ting</h2>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <Input
          nativeInput
          className="min-w-60 flex-1"
          aria-label="Søg på DBA, eller indsæt et link"
          placeholder="Søg på DBA, eller indsæt et link"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        <HotkeyButton
          hotkey="Mod+Enter"
          type="submit"
          disabled={text.trim() === ""}
          loading={isPending}
        >
          {text.includes("dba.dk/") ? "Tilføj" : "Søg"}
        </HotkeyButton>
        <HotkeyButton
          hotkey="E"
          variant="outline"
          disabled={isPending}
          onClick={() => {
            run(() =>
              changeQuiz(quiz.id, {
                type: "add-item",
                item: ItemDraftSchema.parse({
                  title: "Ny ting",
                  description: "",
                  location: "",
                  price: 100,
                  images: [],
                  video: null,
                  sourceUrl: null,
                  sideQuests: [],
                  mechanics: [],
                }),
              }),
            );
          }}
        >
          Tilføj egen ting
        </HotkeyButton>
      </form>
      <ErrorText>{error}</ErrorText>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4">
        {hits.map((hit, index) => (
          <li key={hit.url} className="flex flex-col gap-1">
            {hit.thumbnail === null ? (
              <div className="aspect-square rounded-lg bg-muted" />
            ) : (
              <img
                src={hit.thumbnail}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="aspect-square rounded-lg bg-muted object-cover"
              />
            )}
            <a
              href={hit.url}
              target="_blank"
              rel="noreferrer"
              className="line-clamp-2 min-h-[2lh] hover:underline"
            >
              {hit.title}
            </a>
            <strong>{formatKroner(hit.price)}</strong>
            <HotkeyButton
              hotkey={ADD_HOTKEYS[index] ?? "0"}
              hotkeyEnabled={index < ADD_HOTKEYS.length}
              variant="outline"
              disabled={isPending || added.has(hit.url)}
              onClick={() => {
                run(() => importListing(quiz.id, hit.url));
              }}
            >
              {added.has(hit.url) ? "Tilføjet" : "Tilføj"}
            </HotkeyButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
