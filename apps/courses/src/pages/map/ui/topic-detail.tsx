import { isUnlocked, pathTo } from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicId } from "@martins-monorepo/course-format";
import { HotkeyButton } from "@martins-monorepo/ui-lib";

import { DeleteLessonButton } from "../../../features/delete-lesson/index.ts";

export function TopicDetail({
  courseId,
  topic,
  topics,
  onOpen,
  onWrite,
  onDestinationChange,
}: {
  courseId: CourseId;
  topic: Topic;
  topics: readonly Topic[];
  onOpen: () => void;
  onWrite: () => void;
  onDestinationChange: (destination: TopicId | null) => void;
}) {
  const before = pathTo(topic.id, topics)
    .filter((id) => id !== topic.id)
    .flatMap((id) => topics.find((candidate) => candidate.id === id)?.title ?? []);
  return (
    <section
      aria-label="Selected topic"
      className="flex min-h-28 items-start justify-between gap-4"
    >
      <div className="min-w-0">
        <h2 className="text-balance font-heading font-semibold text-xl">{topic.title}</h2>
        <p>{topic.question}</p>
        {before.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            {before.length} {before.length === 1 ? "lesson" : "lessons"} before it:{" "}
            {before.join(", then ")}
          </p>
        ) : undefined}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <DetailAction
          topic={topic}
          unlocked={isUnlocked(topic, topics)}
          onOpen={onOpen}
          onWrite={onWrite}
          onDestinationChange={onDestinationChange}
        />
        {topic.lesson === "written" ? (
          <DeleteLessonButton courseId={courseId} topic={topic} />
        ) : undefined}
      </div>
    </section>
  );
}

function DetailAction({
  topic,
  unlocked,
  onOpen,
  onWrite,
  onDestinationChange,
}: {
  topic: Topic;
  unlocked: boolean;
  onOpen: () => void;
  onWrite: () => void;
  onDestinationChange: (destination: TopicId | null) => void;
}) {
  if (topic.lesson === "writing") {
    return (
      <output className="shrink-0 text-muted-foreground text-sm">Writing, about 2 min…</output>
    );
  }
  if (topic.lesson === "written") {
    return (
      <HotkeyButton hotkey="O" onClick={onOpen}>
        {topic.completed ? "Read again" : "Open"}
      </HotkeyButton>
    );
  }
  if (unlocked) {
    return (
      <HotkeyButton variant="outline" hotkey="W" onClick={onWrite}>
        {topic.lesson === "failed" ? "Try again" : "Write lesson"}
      </HotkeyButton>
    );
  }
  return (
    <HotkeyButton
      variant={topic.destination ? "outline" : "default"}
      hotkey="D"
      onClick={() => {
        onDestinationChange(topic.destination ? null : topic.id);
      }}
    >
      {topic.destination ? "Clear destination" : "Head here"}
    </HotkeyButton>
  );
}
