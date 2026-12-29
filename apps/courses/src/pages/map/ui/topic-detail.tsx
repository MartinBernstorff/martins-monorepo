import { TopicTitleSchema } from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicTitle } from "@martins-monorepo/course-format";
import { HotkeyButton, InlineTextForm } from "@martins-monorepo/ui-lib";

import { DeleteLessonButton } from "../../../features/delete-lesson/index.ts";
import { setAsideAlong, topicActions } from "../model/actions.ts";
import type { TopicAction } from "../model/actions.ts";

function variantOf(id: TopicAction["id"], topic: Topic, isFirst: boolean) {
  if (id === "open" || id === "write") {
    return "default";
  }
  if (id !== "goal") {
    return "ghost";
  }
  return isFirst && !topic.goal && topic.lesson !== "writing" ? "default" : "outline";
}

export function TopicDetail({
  courseId,
  topic,
  topics,
  isRenaming,
  onAction,
  onRename,
  onRenameCancel,
}: {
  courseId: CourseId;
  topic: Topic;
  topics: readonly Topic[];
  isRenaming: boolean;
  onAction: (action: TopicAction["id"]) => void;
  onRename: (title: TopicTitle) => void;
  onRenameCancel: () => void;
}) {
  const along = new Set(setAsideAlong(topic, topics));
  const alongTitles = topics.filter(({ id }) => along.has(id)).map(({ title }) => title);
  const actions = topicActions(topic, topics);
  return (
    <section aria-label="Selected topic" className="flex flex-col gap-3">
      <div className="min-h-18">
        {isRenaming ? (
          <InlineTextForm
            label="Topic title"
            initialValue={topic.title}
            problem={(title) =>
              TopicTitleSchema.safeParse(title).success ? undefined : "Use 1 to 120 characters"
            }
            submitLabel={() => "Rename"}
            onSubmit={(title) => {
              onRename(TopicTitleSchema.parse(title));
            }}
            onCancel={onRenameCancel}
          />
        ) : (
          <h2 className="text-balance font-heading font-semibold text-xl">{topic.title}</h2>
        )}
        <p>{topic.question}</p>
        {alongTitles.length > 0 ? (
          <p className="text-muted-foreground text-sm">
            Only this leads to: {alongTitles.join(", ")}
          </p>
        ) : undefined}
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-2">
        {topic.lesson === "writing" ? (
          <output className="text-muted-foreground text-sm">Writing, about 2 min…</output>
        ) : undefined}
        {actions.map(({ id, hotkey, label }, index) =>
          id === "delete" ? (
            <DeleteLessonButton key={id} courseId={courseId} topic={topic} />
          ) : (
            <HotkeyButton
              key={id}
              variant={variantOf(id, topic, index === 0)}
              hotkey={hotkey}
              disabled={id === "rename" && isRenaming}
              onClick={() => {
                onAction(id);
              }}
            >
              {label}
            </HotkeyButton>
          ),
        )}
      </div>
    </section>
  );
}
