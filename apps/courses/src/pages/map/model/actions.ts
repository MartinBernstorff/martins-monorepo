import { alsoSetAside, isUnlocked } from "@martins-monorepo/course-format";
import type { Topic } from "@martins-monorepo/course-format";

export type TopicAction = ReturnType<typeof topicActions>[number];

function lessonAction(topic: Topic, topics: readonly Topic[]) {
  if (topic.lesson === "written") {
    return [{ id: "open", hotkey: "O", label: topic.completed ? "Read again" : "Open" }] as const;
  }
  if (topic.lesson === "writing" || !isUnlocked(topic, topics)) {
    return [];
  }
  const label = topic.lesson === "failed" ? "Try again" : "Write lesson";
  return [{ id: "write", hotkey: "W", label }] as const;
}

export function setAsideAlong(topic: Topic, topics: readonly Topic[]) {
  return isTentative(topic) && !topic.goal ? alsoSetAside(topic.id, topics) : [];
}

function isTentative(topic: Topic) {
  return topic.lesson === "unwritten" && !topic.completed;
}

export function topicActions(topic: Topic, topics: readonly Topic[]) {
  const alongCount = setAsideAlong(topic, topics).length;
  return [
    ...lessonAction(topic, topics),
    ...(topic.completed
      ? []
      : ([
          { id: "goal", hotkey: "G", label: topic.goal ? "Remove goal" : "Make this a goal" },
        ] as const)),
    ...(isTentative(topic) ? ([{ id: "rename", hotkey: "R", label: "Rename" }] as const) : []),
    ...(isTentative(topic) && !topic.goal
      ? ([
          {
            id: "set-aside",
            hotkey: "X",
            label: alongCount === 0 ? "Set aside" : `Set aside ${alongCount + 1} topics`,
          },
        ] as const)
      : []),
    ...(topic.lesson === "written"
      ? ([{ id: "delete", hotkey: "Shift+D", label: "Delete lesson" }] as const)
      : []),
  ];
}
