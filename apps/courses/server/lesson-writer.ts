import { LessonSourceSchema, parseLesson } from "@web-monorepo/course-format";
import type { CourseId, LessonState, Problem, TopicId } from "@web-monorepo/course-format";

import type { AskClaude } from "./claude-code.ts";
import type { CourseStore, StoredTopic } from "./store.ts";

const MAX_CONCURRENT_LESSONS = 2;

export class BusyError extends Error {}

function key(courseId: CourseId, topicId: TopicId) {
  return `${courseId}/${topicId}`;
}

function describeMap(topics: readonly StoredTopic[]) {
  return topics
    .map(
      ({ id, title, requires, completed }) =>
        `- ${id}: ${title}${completed ? " (mastered)" : ""}${requires.length > 0 ? `, requires ${requires.join(", ")}` : ""}`,
    )
    .join("\n");
}

function lessonRequest(
  topic: StoredTopic,
  topics: readonly StoredTopic[],
  sources: readonly { name: string; content: string }[],
) {
  const placement = topic.own
    ? "The learner asked for this topic. List in `requires` the topics on the map that it builds on."
    : `requires: ${topic.requires.join(", ")}`;
  return `Write the lesson.
title: ${topic.title}
slug: ${topic.id}
${placement}
${topic.question === "" ? "" : `Question it answers: ${topic.question}\n`}
<map>
${describeMap(topics)}
</map>

<sources>
${sources.map(({ name, content }) => `<source name="${name}">\n${content}\n</source>`).join("\n")}
</sources>`;
}

function repairRequest(request: string, draft: string, problems: readonly Problem[]) {
  return `${request}

You already wrote the draft below, but it breaks the format. Output the whole lesson again with these problems fixed and nothing else changed.

<problems>
${problems.map(({ line, message }) => `Line ${line}: ${message}`).join("\n")}
</problems>

<draft>
${draft}
</draft>`;
}

export function createLessonWriter({
  store,
  ask,
  system,
  reportError,
}: {
  store: CourseStore;
  ask: AskClaude;
  system: string;
  reportError: (error: unknown) => void;
}) {
  const activity = new Map<string, "writing" | "failed">();

  const write = async (courseId: CourseId, topicId: TopicId) => {
    const [topic, topics, sources] = await Promise.all([
      store.topic(courseId, topicId),
      store.storedTopics(courseId),
      store.sources(courseId),
    ]);
    const request = lessonRequest(topic, topics, sources);
    let source = (await ask({ system, prompt: request })).trim();
    let lesson = parseLesson(source);
    if (lesson.problems.length > 0) {
      const prompt = repairRequest(request, source, lesson.problems);
      source = (await ask({ system, prompt })).trim();
      lesson = parseLesson(source);
    }
    if (lesson.problems.length > 0) {
      const details = lesson.problems.map(({ line, message }) => `line ${line}: ${message}`);
      throw new Error(`The lesson for ${topicId} breaks the format: ${details.join("; ")}`);
    }
    await store.saveLesson(courseId, topicId, {
      source: LessonSourceSchema.parse(`${source}\n`),
      requires: lesson.requires,
      ideas: lesson.ideas,
    });
  };

  return {
    state(courseId: CourseId, topicId: TopicId): LessonState | null {
      return activity.get(key(courseId, topicId)) ?? null;
    },

    async deleteLesson(courseId: CourseId, topicId: TopicId) {
      if (activity.get(key(courseId, topicId)) === "writing") {
        throw new BusyError("This lesson is being written. Delete it when it is done");
      }
      await store.deleteLesson(courseId, topicId);
    },

    async start(courseId: CourseId, topicId: TopicId): Promise<{ finished: Promise<void> }> {
      await store.topic(courseId, topicId);
      const name = key(courseId, topicId);
      const writing = [...activity.values()].filter((state) => state === "writing").length;
      if (activity.get(name) === "writing") {
        throw new BusyError("This lesson is already being written");
      }
      if (writing >= MAX_CONCURRENT_LESSONS) {
        throw new BusyError("Two lessons are already being written. Try again when one is done");
      }
      activity.set(name, "writing");
      const run = async () => {
        try {
          await write(courseId, topicId);
          activity.delete(name);
        } catch (error) {
          activity.set(name, "failed");
          reportError(error);
        }
      };
      return { finished: run() };
    },
  };
}

export type LessonWriter = ReturnType<typeof createLessonWriter>;
