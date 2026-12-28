import type { Topic, TopicId } from "./course.ts";

export type TopicStanding = "known" | "edge" | "ready" | "next" | "far";

type Node = Pick<Topic, "id" | "requires" | "completed" | "lesson">;

function byId<T extends Pick<Topic, "id">>(topics: readonly T[]): ReadonlyMap<TopicId, T> {
  return new Map(topics.map((topic) => [topic.id, topic]));
}

export function isUnlocked(topic: Node, topics: readonly Node[]): boolean {
  const known = byId(topics);
  return topic.requires.every((id) => known.get(id)?.completed === true);
}

export function standing(topic: Node, topics: readonly Node[]): TopicStanding {
  if (topic.completed) {
    const supportsKnown = topics.some(
      (other) => other.completed && other.requires.includes(topic.id),
    );
    return supportsKnown ? "known" : "edge";
  }
  if (topic.lesson === "written") {
    return "ready";
  }
  return isUnlocked(topic, topics) ? "next" : "far";
}

export function pathTo(target: TopicId, topics: readonly Node[]): TopicId[] {
  const known = byId(topics);
  const visited = new Set<TopicId>();
  const path: TopicId[] = [];
  const visit = (id: TopicId) => {
    const topic = known.get(id);
    if (topic === undefined || topic.completed || visited.has(id)) {
      return;
    }
    visited.add(id);
    for (const required of topic.requires) {
      visit(required);
    }
    path.push(id);
  };
  visit(target);
  return path;
}

export function wouldCreateCycle(
  topicId: TopicId,
  requires: readonly TopicId[],
  topics: readonly Pick<Topic, "id" | "requires">[],
): boolean {
  const known = byId(topics);
  const visited = new Set<TopicId>();
  const reaches = (id: TopicId): boolean => {
    if (id === topicId) {
      return true;
    }
    if (visited.has(id)) {
      return false;
    }
    visited.add(id);
    return (known.get(id)?.requires ?? []).some((required) => reaches(required));
  };
  return requires.some((required) => reaches(required));
}

export function horizon<T extends Node & Pick<Topic, "destination">>(
  topics: readonly T[],
  focus: TopicId | null,
  steps = 3,
): T[] {
  const known = byId(topics);
  const visible = new Set<TopicId>();
  const showWithPrerequisites = (id: TopicId) => {
    if (visible.has(id)) {
      return;
    }
    visible.add(id);
    for (const required of known.get(id)?.requires ?? []) {
      showWithPrerequisites(required);
    }
  };
  let frontier = new Set(focus === null ? [] : [focus]);
  for (let step = 0; step <= steps; step += 1) {
    for (const id of frontier) {
      showWithPrerequisites(id);
    }
    const reached = frontier;
    frontier = new Set(
      topics
        .filter((topic) => topic.requires.some((id) => reached.has(id)))
        .map((topic) => topic.id),
    );
  }
  for (const topic of topics) {
    if (standing(topic, topics) !== "far" || topic.destination) {
      showWithPrerequisites(topic.id);
    }
  }
  return topics.filter((topic) => visible.has(topic.id));
}
