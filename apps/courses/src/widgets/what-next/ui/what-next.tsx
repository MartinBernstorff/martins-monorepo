import { TopicTitleSchema } from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicId, TopicTitle } from "@martins-monorepo/course-format";
import { Button, HotkeyButton, Input, cn } from "@martins-monorepo/ui-lib";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useRef, useState } from "react";

import { useCourse } from "../../../entities/course/index.ts";
import { digitHotkey } from "../../../shared/lib/index.ts";
import { nextSteps } from "../model/next-steps.ts";

const FEWEST_SUGGESTIONS = 2;
const SUGGESTION_ROOM = 4;

export function WhatNext({
  courseId,
  selectedId,
  onOpen,
}: {
  courseId: CourseId;
  selectedId?: TopicId | undefined;
  onOpen: (topicId: TopicId) => void;
}) {
  const { topics, writeLesson, writeOwnTopic } = useCourse(courseId);
  const [showsAll, setShowsAll] = useState(false);
  const { goalsBeyond, ready, unwritten } = nextSteps(topics);
  const room = Math.max(
    FEWEST_SUGGESTIONS,
    SUGGESTION_ROOM - ready.length,
    unwritten.filter(({ lesson }) => lesson !== "unwritten").length,
  );
  const inProgressFirst = unwritten.toSorted(
    (a, b) => Number(b.lesson !== "unwritten") - Number(a.lesson !== "unwritten"),
  );
  const suggestions = showsAll ? inProgressFirst : inProgressFirst.slice(0, room);
  const hiddenCount = unwritten.length - suggestions.length;

  return (
    <section aria-labelledby="what-next" className="flex flex-col gap-3">
      <h2 id="what-next" className="font-heading font-semibold text-xl">
        What next?
      </h2>
      <ul className="flex flex-col gap-2">
        {[...ready, ...suggestions].map((topic, index) => (
          <li
            key={topic.id}
            className={cn(
              "flex min-h-18 items-center justify-between gap-3 rounded-xl border px-4 py-3 shadow-card",
              index === 0
                ? "border-transparent bg-highlight text-highlight-foreground"
                : "bg-card [&_p]:text-muted-foreground",
              topic.id === selectedId && "border-primary",
            )}
          >
            <div className="min-w-0">
              <h3 className="font-semibold">{topic.title}</h3>
              <p className="text-sm">{topic.question}</p>
              <GoalNote topic={topic} goals={goalsBeyond(topic.id)} />
              {topic.lesson === "failed" ? (
                <p className="text-destructive-foreground! text-sm">
                  The lesson could not be written.
                </p>
              ) : undefined}
            </div>
            <TopicAction
              topic={topic}
              index={index}
              onOpen={() => {
                onOpen(topic.id);
              }}
              onWrite={() => {
                writeLesson(topic.id);
              }}
            />
          </li>
        ))}
      </ul>
      {hiddenCount > 0 ? (
        <HotkeyButton
          className="self-start"
          variant="ghost"
          hotkey="S"
          onClick={() => {
            setShowsAll(true);
          }}
        >
          Show {hiddenCount} more
        </HotkeyButton>
      ) : undefined}
      <OwnTopicForm onSubmit={writeOwnTopic} />
    </section>
  );
}

function GoalNote({ topic, goals }: { topic: Topic; goals: readonly Topic[] }) {
  if (goals.length === 0) {
    return;
  }
  return (
    <p className="font-medium text-sm">
      {topic.goal ? "Your goal" : `On the way to ${goals.map(({ title }) => title).join(", ")}`}
    </p>
  );
}

function TopicAction({
  topic,
  index,
  onOpen,
  onWrite,
}: {
  topic: Topic;
  index: number;
  onOpen: () => void;
  onWrite: () => void;
}) {
  if (topic.lesson === "writing") {
    return (
      <output className="shrink-0 text-muted-foreground text-sm">Writing, about 2 min…</output>
    );
  }
  const isWritten = topic.lesson === "written";
  const label = topic.lesson === "failed" ? "Try again" : "Write lesson";
  const props = {
    variant: isWritten ? "default" : "outline",
    onClick: isWritten ? onOpen : onWrite,
    children: isWritten ? "Open" : label,
  } as const;
  const hotkey = digitHotkey(index);
  return hotkey === undefined ? <Button {...props} /> : <HotkeyButton {...props} hotkey={hotkey} />;
}

function OwnTopicForm({ onSubmit }: { onSubmit: (title: TopicTitle) => Promise<void> }) {
  const [text, setText] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const title = TopicTitleSchema.safeParse(text);
  useHotkey("N", () => {
    input.current?.focus();
  });

  const submit = async () => {
    if (!title.success || isAdding) {
      return;
    }
    setIsAdding(true);
    await onSubmit(title.data);
    setText("");
    setIsAdding(false);
  };

  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Input
        ref={input}
        aria-label="Another topic"
        aria-keyshortcuts="N"
        placeholder="Something else, e.g. checklists"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <HotkeyButton
        type="submit"
        variant="outline"
        hotkey="Mod+Enter"
        disabled={!title.success || isAdding}
      >
        Write lesson
      </HotkeyButton>
    </form>
  );
}
