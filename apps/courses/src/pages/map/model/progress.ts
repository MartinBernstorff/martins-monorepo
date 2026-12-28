import { pathTo } from "@martins-monorepo/course-format";
import type { Topic } from "@martins-monorepo/course-format";

function lessons(count: number) {
  return `${count} ${count === 1 ? "lesson" : "lessons"}`;
}

export function progressText(topics: readonly Topic[]) {
  const doneCount = topics.filter(({ completed }) => completed).length;
  const destination = topics.find((topic) => topic.destination);
  const done = doneCount === 0 ? "Pick where to go next." : `${lessons(doneCount)} done.`;
  if (destination === undefined || destination.completed) {
    return `${done} Every lesson adds ideas further out.`;
  }
  return `${done} ${lessons(pathTo(destination.id, topics).length)} to go, up to and including ${destination.title}.`;
}
