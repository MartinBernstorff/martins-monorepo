import { HotkeyButton, SearchDialog } from "@martins-monorepo/ui-lib";
import { Fragment, useState } from "react";

import { useReadableLessons } from "../../../entities/course/index.ts";
import { keyed } from "../../../shared/lib/index.ts";
import { searchLessons, splitMatches } from "../model/search.ts";
import type { LessonPlace } from "../model/search.ts";

const MOST_SHOWN = 50;

function Highlighted({ text, query }: { text: string; query: string }) {
  return keyed(splitMatches(text, query), (part) => part.text).map(({ key, item }) =>
    item.isMatch ? (
      <mark key={key} className="rounded-sm bg-highlight text-highlight-foreground">
        {item.text}
      </mark>
    ) : (
      <Fragment key={key}>{item.text}</Fragment>
    ),
  );
}

function statusOf(query: string, count: number) {
  if (query.trim() === "") {
    return "Searches the text of every lesson";
  }
  if (count > MOST_SHOWN) {
    return `The first ${MOST_SHOWN} of ${count} results`;
  }
  return count === 1 ? "1 result" : `${count} results`;
}

function LessonSearchDialog({
  onClose,
  onOpen,
}: {
  onClose: () => void;
  onOpen: (place: LessonPlace) => void;
}) {
  const [query, setQuery] = useState("");
  const { lessons, isLoading, failed, retry } = useReadableLessons();
  const hits = searchLessons(lessons, query);
  const status = isLoading ? "Loading the lessons…" : statusOf(query, hits.length);
  return (
    <SearchDialog
      open
      onOpenChange={onClose}
      title="Search lessons"
      placeholder="Search lessons…"
      query={query}
      onQueryChange={setQuery}
      items={hits.slice(0, MOST_SHOWN)}
      onPick={({ place }) => {
        onClose();
        onOpen(place);
      }}
      status={
        failed ? (
          <span className="flex items-center justify-between gap-2">
            Couldn’t load the lessons
            <HotkeyButton variant="outline" size="sm" hotkey="Mod+Enter" onClick={retry}>
              Try again
            </HotkeyButton>
          </span>
        ) : (
          status
        )
      }
    >
      {({ courseTitle, lessonTitle, chapterTitle, excerpt }) => (
        <div className="flex flex-col gap-0.5">
          <span className="flex items-baseline justify-between gap-4">
            <span className="font-semibold">
              <Highlighted text={lessonTitle} query={query} />
            </span>
            <span className="shrink-0 text-muted-foreground text-xs">{courseTitle}</span>
          </span>
          {chapterTitle === "" ? undefined : (
            <span className="text-sm">
              <Highlighted text={chapterTitle} query={query} />
            </span>
          )}
          {excerpt === "" ? undefined : (
            <span className="text-muted-foreground text-sm">
              <Highlighted text={excerpt} query={query} />
            </span>
          )}
        </div>
      )}
    </SearchDialog>
  );
}

const BAR =
  "w-full justify-start font-normal text-muted-foreground *:data-[slot=hotkey-hint]:ms-auto";

export function SearchLessons({
  look = "button",
  onOpen,
}: {
  look?: "button" | "bar";
  onOpen: (place: LessonPlace) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <HotkeyButton
        variant="outline"
        size={look === "bar" ? "lg" : "sm"}
        className={look === "bar" ? BAR : undefined}
        hotkey="/"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {look === "bar" ? "Search lessons…" : "Search lessons"}
      </HotkeyButton>
      {isOpen ? (
        <LessonSearchDialog
          onClose={() => {
            setIsOpen(false);
          }}
          onOpen={onOpen}
        />
      ) : undefined}
    </>
  );
}
