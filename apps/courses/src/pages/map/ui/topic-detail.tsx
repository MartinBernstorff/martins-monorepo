import {
  TopicTitleSchema,
  alsoSetAside,
  isUnlocked,
  pathTo,
} from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicId, TopicTitle } from "@martins-monorepo/course-format";
import { HotkeyButton, InlineTextForm } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { DeleteLessonButton } from "../../../features/delete-lesson/index.ts";
import { countOf } from "../model/progress.ts";

function titlesOf(ids: readonly TopicId[], topics: readonly Topic[]) {
  return ids.flatMap((id) => topics.find((topic) => topic.id === id)?.title ?? []);
}

export function TopicDetail({
  courseId,
  topic,
  topics,
  onOpen,
  onWrite,
  onGoalChange,
  onRename,
  onSetAside,
}: {
  courseId: CourseId;
  topic: Topic;
  topics: readonly Topic[];
  onOpen: () => void;
  onWrite: () => void;
  onGoalChange: (isGoal: boolean) => void;
  onRename: (title: TopicTitle) => void;
  onSetAside: () => void;
}) {
  const [isRenaming, setIsRenaming] = useState(false);
  const before = titlesOf(
    pathTo(topic.id, topics).filter((id) => id !== topic.id),
    topics,
  );
  const isTentative = topic.lesson === "unwritten" && !topic.completed;
  const canSetAside = isTentative && !topic.goal;
  const along = canSetAside ? titlesOf(alsoSetAside(topic.id, topics), topics) : [];
  const unlocked = isUnlocked(topic, topics);
  return (
    <section aria-label="Selected topic" className="flex flex-col gap-3">
      <div className="min-h-28">
        {isRenaming ? (
          <InlineTextForm
            label="Topic title"
            initialValue={topic.title}
            problem={(title) =>
              TopicTitleSchema.safeParse(title).success ? undefined : "Use 1 to 120 characters"
            }
            submitLabel={() => "Rename"}
            onSubmit={(title) => {
              setIsRenaming(false);
              onRename(TopicTitleSchema.parse(title));
            }}
            onCancel={() => {
              setIsRenaming(false);
            }}
          />
        ) : (
          <h2 className="text-balance font-heading font-semibold text-xl">{topic.title}</h2>
        )}
        <p>{topic.question}</p>
        {before.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            {countOf(before.length, "lesson")} before it: {before.join(", then ")}
          </p>
        ) : undefined}
        {along.length > 0 ? (
          <p className="text-muted-foreground text-sm">Only this leads to: {along.join(", ")}</p>
        ) : undefined}
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        <LessonAction topic={topic} unlocked={unlocked} onOpen={onOpen} onWrite={onWrite} />
        {topic.completed ? undefined : (
          <HotkeyButton
            variant={unlocked || topic.goal || topic.lesson !== "unwritten" ? "outline" : "default"}
            hotkey="G"
            onClick={() => {
              onGoalChange(!topic.goal);
            }}
          >
            {topic.goal ? "Remove goal" : "Make this a goal"}
          </HotkeyButton>
        )}
        {isTentative ? (
          <HotkeyButton
            variant="ghost"
            hotkey="R"
            disabled={isRenaming}
            onClick={() => {
              setIsRenaming(true);
            }}
          >
            Rename
          </HotkeyButton>
        ) : undefined}
        {canSetAside ? (
          <HotkeyButton variant="ghost" hotkey="X" onClick={onSetAside}>
            {along.length === 0 ? "Set aside" : `Set aside ${along.length + 1} topics`}
          </HotkeyButton>
        ) : undefined}
        {topic.lesson === "written" ? (
          <DeleteLessonButton courseId={courseId} topic={topic} />
        ) : undefined}
      </div>
    </section>
  );
}

function LessonAction({
  topic,
  unlocked,
  onOpen,
  onWrite,
}: {
  topic: Topic;
  unlocked: boolean;
  onOpen: () => void;
  onWrite: () => void;
}) {
  if (topic.lesson === "writing") {
    return <output className="text-muted-foreground text-sm">Writing, about 2 min…</output>;
  }
  if (topic.lesson === "written") {
    return (
      <HotkeyButton hotkey="O" onClick={onOpen}>
        {topic.completed ? "Read again" : "Open"}
      </HotkeyButton>
    );
  }
  if (!unlocked) {
    return;
  }
  return (
    <HotkeyButton hotkey="W" onClick={onWrite}>
      {topic.lesson === "failed" ? "Try again" : "Write lesson"}
    </HotkeyButton>
  );
}
