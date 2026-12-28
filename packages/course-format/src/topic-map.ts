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

type Wish = Node & Pick<Topic, "goal" | "setAside">;

function isAnchored(topic: Wish): boolean {
  return topic.completed || topic.goal || topic.lesson !== "unwritten";
}

function withPrerequisites(
  start: readonly TopicId[],
  topics: readonly Node[],
  skipped: ReadonlySet<TopicId> = new Set(),
): Set<TopicId> {
  const known = byId(topics);
  const found = new Set<TopicId>();
  const visit = (id: TopicId) => {
    if (found.has(id) || skipped.has(id)) {
      return;
    }
    found.add(id);
    for (const required of known.get(id)?.requires ?? []) {
      visit(required);
    }
  };
  for (const id of start) {
    visit(id);
  }
  return found;
}

function goalsOf(topics: readonly Wish[]): TopicId[] {
  return topics.filter(({ goal }) => goal).map(({ id }) => id);
}

export function offMap(topics: readonly Wish[]): ReadonlySet<TopicId> {
  const off = new Set(
    topics.filter((topic) => topic.setAside && !isAnchored(topic)).map(({ id }) => id),
  );
  const needed = withPrerequisites(goalsOf(topics), topics, off);
  const canFollow = topics.filter(
    (topic) => !isAnchored(topic) && !needed.has(topic.id) && topic.requires.length > 0,
  );
  let previousSize = -1;
  while (previousSize !== off.size) {
    previousSize = off.size;
    for (const { id, requires } of canFollow) {
      if (requires.every((required) => off.has(required))) {
        off.add(id);
      }
    }
  }
  return off;
}

export function onMap<T extends Wish>(topics: readonly T[]): T[] {
  const off = offMap(topics);
  return topics.flatMap((topic) =>
    off.has(topic.id) ? [] : [{ ...topic, requires: topic.requires.filter((id) => !off.has(id)) }],
  );
}

export function alsoSetAside(topicId: TopicId, topics: readonly Wish[]): TopicId[] {
  const before = offMap(topics);
  const after = offMap(
    topics.map((topic) => (topic.id === topicId ? { ...topic, setAside: true } : topic)),
  );
  return [...after].filter((id) => id !== topicId && !before.has(id));
}

export function aroundGoals<T extends Wish>(
  topics: readonly T[],
  opened: ReadonlySet<TopicId>,
  selected?: TopicId,
): T[] {
  const goals = goalsOf(topics);
  if (goals.length === 0) {
    return [...topics];
  }
  const anchored = topics.filter((topic) => isAnchored(topic)).map(({ id }) => id);
  const visible = withPrerequisites(
    [...anchored, ...(selected === undefined ? [] : [selected])],
    topics,
  );
  let previousSize = -1;
  while (previousSize !== visible.size) {
    previousSize = visible.size;
    for (const { id, requires } of topics) {
      if (requires.some((required) => opened.has(required) && visible.has(required))) {
        visible.add(id);
      }
    }
  }
  return topics.filter(({ id }) => visible.has(id));
}
