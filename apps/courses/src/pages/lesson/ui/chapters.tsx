import { ChapterIndexSchema } from "@martins-monorepo/course-format";
import type { Chapter, ChapterIndex } from "@martins-monorepo/course-format";
import { HotkeyButton, cn } from "@martins-monorepo/ui-lib";
import { Activity, useState } from "react";
import type { ReactNode } from "react";

import { keyed } from "../../../shared/lib/index.ts";
import { ChapterBody } from "./chapter-body.tsx";
import { InlineText } from "./prose.tsx";

export function Chapters({
  title,
  illustration,
  chapters,
  startAt,
  requested,
  onChapterChange,
  onFinish,
}: {
  title: string;
  illustration: ReactNode;
  chapters: readonly Chapter[];
  startAt: ChapterIndex;
  requested: ChapterIndex | undefined;
  onChapterChange: (chapter: ChapterIndex) => void;
  onFinish: () => void;
}) {
  const last = chapters.length - 1;
  const [current, setCurrent] = useState(Math.min(requested ?? startAt, last));
  const [lastRequested, setLastRequested] = useState(requested);
  if (requested !== lastRequested) {
    setLastRequested(requested);
    if (requested !== undefined) {
      setCurrent(Math.min(requested, last));
    }
  }
  const next = chapters[current + 1];
  const goTo = (index: number) => {
    setCurrent(index);
    onChapterChange(ChapterIndexSchema.parse(index));
    document.documentElement.scrollTop = 0;
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex justify-between gap-4 text-muted-foreground text-sm">
          <span>{title}</span>
          <span className="shrink-0">
            Chapter {current + 1} of {chapters.length}
          </span>
        </div>
        <nav aria-label="Chapters" className="flex gap-1">
          {keyed(chapters, (chapter) => chapter.title).map(({ key, item: chapter, index }) => (
            <button
              key={key}
              type="button"
              title={chapter.title}
              aria-label={`Chapter ${index + 1}: ${chapter.title}`}
              aria-current={index === current ? "step" : undefined}
              className="group flex h-6 flex-1 cursor-pointer items-center"
              onClick={() => {
                goTo(index);
              }}
            >
              <span
                className={cn(
                  "h-1.5 w-full rounded-full group-hover:h-2",
                  index <= current ? "bg-primary" : "bg-foreground/15",
                )}
              />
            </button>
          ))}
        </nav>
      </div>
      {current === 0 ? illustration : undefined}
      {keyed(chapters, (chapter) => chapter.title).map(({ key, item: chapter, index }) => (
        <Activity key={key} mode={index === current ? "visible" : "hidden"}>
          <ChapterBody chapter={chapter} />
        </Activity>
      ))}
      <div className="flex items-start justify-between gap-4 border-t pt-4">
        <HotkeyButton
          variant="outline"
          hotkey="ArrowLeft"
          disabled={current === 0}
          onClick={() => {
            goTo(current - 1);
          }}
        >
          Back
        </HotkeyButton>
        {next === undefined ? (
          <HotkeyButton hotkey="F" onClick={onFinish}>
            Finish lesson
          </HotkeyButton>
        ) : (
          <HotkeyButton
            hotkey="ArrowRight"
            className="h-auto min-w-0 shrink whitespace-normal py-1.5 text-left sm:h-auto"
            onClick={() => {
              goTo(current + 1);
            }}
          >
            <span>
              Next: <InlineText text={next.title} />
            </span>
          </HotkeyButton>
        )}
      </div>
    </div>
  );
}
