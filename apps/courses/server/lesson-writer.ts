import { LessonSourceSchema, offMap, parseLesson } from "@martins-monorepo/course-format";
import type {
  CourseId,
  LessonState,
  Mission,
  Problem,
  Topic,
  TopicId,
} from "@martins-monorepo/course-format";
import { Context, Effect, FiberMap, Layer, Ref } from "effect";
import type { Fiber } from "effect";

import { ClaudeCode } from "./claude-code.ts";
import { decode } from "./decode.ts";
import { BusyError, LessonFormatError } from "./errors.ts";
import { Illustrator } from "./illustrator.ts";
import { CourseStore } from "./store.ts";
import type { StoreError } from "./store.ts";
import type { StoredTopic } from "./stored-course.ts";

const MAX_CONCURRENT_LESSONS = 2;

type Activity = {
  readonly courseId: CourseId;
  readonly topicId: TopicId;
  readonly state: Extract<LessonState, "writing" | "failed">;
};

const isFor =
  (courseId: CourseId, topicId: TopicId) =>
  (activity: Activity): boolean =>
    activity.courseId === courseId && activity.topicId === topicId;

function describeMap(topics: readonly Topic[], off: ReadonlySet<TopicId>) {
  return topics
    .map(({ id, title, requires, completed, goal }) => {
      const marks = [
        ...(completed ? ["mastered"] : []),
        ...(goal ? ["goal"] : []),
        ...(off.has(id) ? ["not interested"] : []),
      ];
      return `- ${id}: ${title}${marks.length > 0 ? ` (${marks.join(", ")})` : ""}${requires.length > 0 ? `, requires ${requires.join(", ")}` : ""}`;
    })
    .join("\n");
}

function lessonRequest(
  topic: StoredTopic,
  topics: readonly Topic[],
  mission: Mission,
  sources: readonly { name: string; content: string }[],
) {
  const off = offMap(topics);
  const placement = topic.own
    ? "The learner asked for this topic. List in `requires` the topics on the map that it builds on."
    : `requires: ${topic.requires.filter((id) => !off.has(id)).join(", ")}`;
  return `Write the lesson.
title: ${topic.title}
slug: ${topic.id}
${placement}
${topic.question === "" ? "" : `Question it answers: ${topic.question}\n`}
<mission>
${mission}
</mission>

<map>
${describeMap(topics, off)}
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

export class LessonWriter extends Context.Service<
  LessonWriter,
  {
    readonly activity: (courseId: CourseId) => Effect.Effect<ReadonlyMap<TopicId, LessonState>>;
    readonly start: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<Fiber.Fiber<void>, BusyError | StoreError>;
    readonly deleteLesson: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<void, BusyError | StoreError>;
  }
>()("courses/LessonWriter") {
  static readonly layer = (system: string) =>
    Layer.effect(
      LessonWriter,
      Effect.gen(function* () {
        const store = yield* CourseStore;
        const claude = yield* ClaudeCode;
        const illustrator = yield* Illustrator;
        const activities = yield* Ref.make<readonly Activity[]>([]);
        const writing = yield* FiberMap.make<string, void, never>();

        const forget = (courseId: CourseId, topicId: TopicId) =>
          Ref.update(activities, (all) =>
            all.filter((activity) => !isFor(courseId, topicId)(activity)),
          );

        const draft = Effect.fnUntraced(function* (prompt: string) {
          const source = (yield* claude.ask({ system, prompt })).trim();
          return { source, lesson: parseLesson(source) };
        });

        const write = Effect.fn("LessonWriter.write")(function* (
          courseId: CourseId,
          topicId: TopicId,
        ) {
          const [topic, topics, mission, sources] = yield* Effect.all(
            [
              store.topic(courseId, topicId),
              store.topics(courseId, new Map()),
              store.mission(courseId),
              store.sources(courseId),
            ],
            { concurrency: "unbounded" },
          );
          const request = lessonRequest(topic, topics, mission, sources);
          const first = yield* draft(request);
          const { source, lesson } =
            first.lesson.problems.length === 0
              ? first
              : yield* draft(repairRequest(request, first.source, first.lesson.problems));
          if (lesson.problems.length > 0) {
            const details = lesson.problems.map(({ line, message }) => `line ${line}: ${message}`);
            return yield* new LessonFormatError({
              message: `The lesson for ${topicId} breaks the format: ${details.join("; ")}`,
            });
          }
          yield* store.saveLesson(courseId, topicId, {
            source: yield* decode(LessonSourceSchema, `${source}\n`),
            requires: lesson.requires,
            ideas: lesson.ideas,
          });
          yield* illustrator.start(courseId, topicId);
        });

        const claim = (courseId: CourseId, topicId: TopicId) =>
          Ref.modify(activities, (all): readonly [string | null, readonly Activity[]] => {
            const busy = all.filter(({ state }) => state === "writing");
            if (busy.some(isFor(courseId, topicId))) {
              return ["This lesson is already being written", all];
            }
            if (busy.length >= MAX_CONCURRENT_LESSONS) {
              return ["Two lessons are already being written. Try again when one is done", all];
            }
            const others = all.filter((activity) => !isFor(courseId, topicId)(activity));
            return [null, [...others, { courseId, topicId, state: "writing" }]];
          });

        return LessonWriter.of({
          activity: (courseId) =>
            Ref.get(activities).pipe(
              Effect.map(
                (all) =>
                  new Map(
                    all
                      .filter((activity) => activity.courseId === courseId)
                      .map(({ topicId, state }) => [topicId, state]),
                  ),
              ),
            ),

          deleteLesson: Effect.fn("LessonWriter.deleteLesson")(function* (courseId, topicId) {
            const all = yield* Ref.get(activities);
            if (all.some((one) => one.state === "writing" && isFor(courseId, topicId)(one))) {
              return yield* new BusyError({
                message: "This lesson is being written. Delete it when it is done",
              });
            }
            return yield* store.deleteLesson(courseId, topicId);
          }),

          start: Effect.fn("LessonWriter.start")(function* (courseId, topicId) {
            yield* store.topic(courseId, topicId);
            const refusal = yield* claim(courseId, topicId);
            if (refusal !== null) {
              return yield* new BusyError({ message: refusal });
            }
            return yield* FiberMap.run(
              writing,
              `${courseId}/${topicId}`,
              write(courseId, topicId).pipe(
                Effect.andThen(forget(courseId, topicId)),
                Effect.catchCause((cause) =>
                  Ref.update(activities, (all) =>
                    all.map((activity): Activity =>
                      isFor(courseId, topicId)(activity)
                        ? { ...activity, state: "failed" }
                        : activity,
                    ),
                  ).pipe(
                    Effect.andThen(
                      Effect.logError(`Could not write ${courseId}/${topicId}`, cause),
                    ),
                  ),
                ),
              ),
            );
          }, Effect.uninterruptible),
        });
      }),
    );
}
