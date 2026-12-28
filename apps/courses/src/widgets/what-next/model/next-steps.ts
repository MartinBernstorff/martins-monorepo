import { isUnlocked, pathTo } from "@martins-monorepo/course-format";
import type { Topic, TopicId } from "@martins-monorepo/course-format";

function opensUp(topicId: TopicId, topics: readonly Topic[]): number {
  const reached = new Set<TopicId>();
  let frontier = [topicId];
  while (frontier.length > 0) {
    const previous = new Set(frontier);
    frontier = topics
      .filter(({ id, requires }) => !reached.has(id) && requires.some((r) => previous.has(r)))
      .map(({ id }) => id);
    for (const id of frontier) {
      reached.add(id);
    }
  }
  return reached.size;
}

export function nextSteps(topics: readonly Topic[]) {
  const ways = topics
    .filter(({ goal }) => goal)
    .map((goal) => ({ goal, path: new Set(pathTo(goal.id, topics)) }));
  const goalsBeyond = (topicId: TopicId) =>
    ways.filter(({ path }) => path.has(topicId)).map(({ goal }) => goal);
  const ranked = topics
    .filter((topic) => !topic.completed)
    .map((topic) => ({
      topic,
      goalCount: goalsBeyond(topic.id).length,
      reach: opensUp(topic.id, topics),
    }))
    .toSorted((a, b) => b.goalCount - a.goalCount || b.reach - a.reach)
    .map(({ topic }) => topic);
  return {
    goalsBeyond,
    ready: ranked.filter((topic) => topic.lesson === "written"),
    unwritten: ranked.filter(
      (topic) =>
        topic.lesson === "writing" ||
        topic.lesson === "failed" ||
        (topic.lesson === "unwritten" && isUnlocked(topic, topics)),
    ),
  };
}
