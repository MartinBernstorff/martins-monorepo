import { pathTo } from "@martins-monorepo/course-format";
import type { Topic } from "@martins-monorepo/course-format";

export function countOf(count: number, noun: string) {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

export function progressText(topics: readonly Topic[]) {
  const doneCount = topics.filter(({ completed }) => completed).length;
  const goals = topics.filter(({ goal, completed }) => goal && !completed);
  const [firstGoal] = goals;
  const done = doneCount === 0 ? "Pick where to go next." : `${countOf(doneCount, "lesson")} done.`;
  if (firstGoal === undefined) {
    return `${done} Every lesson adds ideas further out.`;
  }
  const remaining = new Set(goals.flatMap(({ id }) => pathTo(id, topics))).size;
  const target = goals.length === 1 ? firstGoal.title : `your ${goals.length} goals`;
  return `${done} ${countOf(remaining, "lesson")} to go, up to and including ${target}.`;
}
