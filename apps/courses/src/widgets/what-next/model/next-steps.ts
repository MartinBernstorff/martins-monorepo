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
  const destination = topics.find((topic) => topic.destination);
  const step = destination === undefined ? undefined : pathTo(destination.id, topics)[0];
  const ranked = topics
    .filter((topic) => !topic.completed)
    .map((topic) => ({
      topic,
      rank: topic.id === step ? Number.POSITIVE_INFINITY : opensUp(topic.id, topics),
    }))
    .toSorted((a, b) => (a.rank === b.rank ? 0 : b.rank - a.rank))
    .map(({ topic }) => topic);
  return {
    destination,
    step,
    ready: ranked.filter((topic) => topic.lesson === "written"),
    unwritten: ranked.filter(
      (topic) =>
        topic.lesson === "writing" ||
        topic.lesson === "failed" ||
        (topic.lesson === "unwritten" && isUnlocked(topic, topics)),
    ),
  };
}
