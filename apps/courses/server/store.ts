import { CourseIdSchema, LessonSourceSchema, parseLesson } from "@martins-monorepo/course-format";
import type {
  CourseChange,
  CourseId,
  CourseSummary,
  LessonSource,
  LessonState,
  Mission,
  SavedLesson,
  Topic,
  TopicChange,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { Context, Effect, FileSystem, Layer, Path } from "effect";
import type { PlatformError } from "effect";

import { decode, decodeJson } from "./decode.ts";
import { NotFoundError } from "./errors.ts";
import type { InvalidDataError } from "./errors.ts";
import { CourseHistory } from "./history.ts";
import { IllustrationSchema, StyleGuideSchema } from "./illustration.ts";
import type { Illustration, StyleGuide } from "./illustration.ts";
import {
  CourseContentSchema,
  NO_PROGRESS,
  ProgressSchema,
  addLesson,
  addTopic,
  changeTopic,
  contentOf,
  joinCourse,
  missionOf,
  progressOf,
  removeLesson,
  toTopics,
} from "./stored-course.ts";
import type { StoredCourse, StoredTopic, WrittenLesson } from "./stored-course.ts";

type StorageError = InvalidDataError | PlatformError.PlatformError;
export type StoreError = NotFoundError | StorageError;
export type Art = { readonly guide: StyleGuide; readonly cover: Illustration };
type Source = { readonly name: string; readonly content: string };

const MARKDOWN = ".md";
const SVG = ".svg";

const toJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

const findTopic = (
  course: StoredCourse,
  topicId: TopicId,
): Effect.Effect<StoredTopic, NotFoundError> => {
  const topic = course.topics.find(({ id }) => id === topicId);
  return topic === undefined
    ? Effect.fail(new NotFoundError({ message: `There is no topic ${topicId}` }))
    : Effect.succeed(topic);
};

const orIfMissing =
  <B>(fallback: B) =>
  <A, R>(effect: Effect.Effect<A, PlatformError.PlatformError, R>) =>
    effect.pipe(
      Effect.catchTag("PlatformError", (error): Effect.Effect<B, PlatformError.PlatformError> =>
        error.reason._tag === "NotFound" ? Effect.succeed(fallback) : Effect.fail(error),
      ),
    );

export class CourseStore extends Context.Service<
  CourseStore,
  {
    readonly courses: Effect.Effect<readonly CourseSummary[], StorageError>;
    readonly lessons: Effect.Effect<readonly SavedLesson[], StorageError>;
    readonly topics: (
      courseId: CourseId,
      activity: ReadonlyMap<TopicId, LessonState>,
      drawing?: ReadonlySet<TopicId>,
    ) => Effect.Effect<readonly Topic[], StoreError>;
    readonly mission: (courseId: CourseId) => Effect.Effect<Mission, StoreError>;
    readonly changeCourse: (
      courseId: CourseId,
      change: CourseChange,
    ) => Effect.Effect<void, StoreError>;
    readonly topic: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<StoredTopic, StoreError>;
    readonly sources: (courseId: CourseId) => Effect.Effect<readonly Source[], StorageError>;
    readonly lesson: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<LessonSource, StoreError>;
    readonly deleteLesson: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<void, StoreError>;
    readonly changeTopic: (
      courseId: CourseId,
      topicId: TopicId,
      change: TopicChange,
    ) => Effect.Effect<void, StoreError>;
    readonly addTopic: (
      courseId: CourseId,
      title: TopicTitle,
    ) => Effect.Effect<TopicId, StoreError>;
    readonly saveLesson: (
      courseId: CourseId,
      topicId: TopicId,
      lesson: WrittenLesson,
    ) => Effect.Effect<void, StoreError>;
    readonly art: (courseId: CourseId) => Effect.Effect<Art | null, StorageError>;
    readonly styleGuides: Effect.Effect<readonly StyleGuide[], StorageError>;
    readonly saveArt: (courseId: CourseId, art: Art) => Effect.Effect<void, StorageError>;
    readonly illustration: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<Illustration, StoreError>;
    readonly saveIllustration: (
      courseId: CourseId,
      topicId: TopicId,
      illustration: Illustration,
    ) => Effect.Effect<void, StoreError>;
  }
>()("courses/CourseStore") {
  static readonly layer = (root: string) =>
    Layer.effect(
      CourseStore,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const paths = yield* Path.Path;
        const history = yield* CourseHistory;

        const courseFile = (courseId: CourseId) => paths.join(root, courseId, "course.json");
        const progressFile = (courseId: CourseId) => paths.join(root, courseId, "progress.json");
        const lessonFile = (courseId: CourseId, topicId: TopicId) =>
          paths.join(root, courseId, "lessons", `${topicId}${MARKDOWN}`);

        const styleFile = (courseId: CourseId) =>
          paths.join(root, courseId, "illustrations", `STYLE${MARKDOWN}`);
        const coverFile = (courseId: CourseId) =>
          paths.join(root, courseId, "illustrations", `cover${SVG}`);
        const illustrationFile = (courseId: CourseId, topicId: TopicId) =>
          paths.join(root, courseId, "illustrations", "lessons", `${topicId}${SVG}`);

        const readIfPresent = (file: string) => fs.readFileString(file).pipe(orIfMissing(null));

        const filesIn = (directory: string, extension: string) =>
          fs.readDirectory(directory).pipe(
            orIfMissing<string[]>([]),
            Effect.map((names) => names.filter((name) => name.endsWith(extension)).toSorted()),
          );

        const writeAtomically = Effect.fnUntraced(function* (file: string, content: string) {
          yield* fs.makeDirectory(paths.dirname(file), { recursive: true });
          const temporary = `${file}.${crypto.randomUUID()}.tmp`;
          yield* fs.writeFileString(temporary, content).pipe(
            Effect.andThen(fs.rename(temporary, file)),
            Effect.onError(() => Effect.ignore(fs.remove(temporary, { force: true }))),
          );
        });

        const read = Effect.fnUntraced(function* (courseId: CourseId) {
          const [content, progress] = yield* Effect.all(
            [readIfPresent(courseFile(courseId)), readIfPresent(progressFile(courseId))],
            { concurrency: "unbounded" },
          );
          if (content === null) {
            return yield* new NotFoundError({ message: `There is no course ${courseId}` });
          }
          return joinCourse(
            yield* decodeJson(CourseContentSchema, content),
            progress === null ? NO_PROGRESS : yield* decodeJson(ProgressSchema, progress),
          );
        });

        const writeIfChanged = (file: string, before: unknown, after: unknown) =>
          toJson(before) === toJson(after) ? Effect.void : writeAtomically(file, toJson(after));

        const update = <A, E>(
          courseId: CourseId,
          message: string,
          change: (
            course: StoredCourse,
          ) => Effect.Effect<{ readonly course: StoredCourse; readonly result: A }, E>,
        ) =>
          Effect.gen(function* () {
            const before = yield* read(courseId);
            const { course: after, result } = yield* change(before);
            yield* writeIfChanged(courseFile(courseId), contentOf(before), contentOf(after));
            yield* writeIfChanged(progressFile(courseId), progressOf(before), progressOf(after));
            return result;
          }).pipe(Effect.uninterruptible, history.record(`${message} in ${courseId}`));

        const writtenLessons = (courseId: CourseId) =>
          filesIn(paths.join(root, courseId, "lessons"), MARKDOWN).pipe(
            Effect.map((names) => new Set(names.map((name) => name.slice(0, -MARKDOWN.length)))),
          );

        const drawnIllustrations = (courseId: CourseId) =>
          filesIn(paths.join(root, courseId, "illustrations", "lessons"), SVG).pipe(
            Effect.map((names) => new Set(names.map((name) => name.slice(0, -SVG.length)))),
          );

        const art = Effect.fnUntraced(function* (courseId: CourseId) {
          const [guide, cover] = yield* Effect.all(
            [readIfPresent(styleFile(courseId)), readIfPresent(coverFile(courseId))],
            { concurrency: "unbounded" },
          );
          return guide === null || cover === null
            ? null
            : {
                guide: yield* decode(StyleGuideSchema, guide),
                cover: yield* decode(IllustrationSchema, cover),
              };
        });

        const styleGuide = Effect.fnUntraced(function* (name: string) {
          const id = CourseIdSchema.safeParse(name);
          const guide = id.success ? yield* readIfPresent(styleFile(id.data)) : null;
          return guide === null ? [] : [yield* decode(StyleGuideSchema, guide)];
        });

        const lesson = Effect.fnUntraced(function* (courseId: CourseId, topicId: TopicId) {
          const source = yield* readIfPresent(lessonFile(courseId, topicId));
          if (source === null) {
            return yield* new NotFoundError({ message: `There is no lesson for ${topicId}` });
          }
          return yield* decode(LessonSourceSchema, source);
        });

        const summary = Effect.fnUntraced(function* (name: string) {
          const id = CourseIdSchema.safeParse(name);
          if (!id.success) {
            return [];
          }
          return yield* read(id.data).pipe(
            Effect.zipWith(fs.exists(coverFile(id.data)), (course, illustrated) => [
              { id: id.data, title: course.title, mission: missionOf(course), illustrated },
            ]),
            Effect.catchTag("NotFoundError", () => Effect.succeed([])),
          );
        });

        const savedLessons = Effect.fnUntraced(function* (name: string) {
          const id = CourseIdSchema.safeParse(name);
          if (!id.success) {
            return [];
          }
          const courseId = id.data;
          const course = yield* read(courseId).pipe(
            Effect.catchTag("NotFoundError", () => Effect.succeed(null)),
          );
          if (course === null) {
            return [];
          }
          const written = yield* writtenLessons(courseId);
          const found = yield* Effect.forEach(
            course.topics.filter((topic) => written.has(topic.id)),
            ({ id: topicId, title }) =>
              lesson(courseId, topicId).pipe(
                Effect.map((source) => [
                  { courseId, courseTitle: course.title, topicId, title, source },
                ]),
                Effect.catchTag("NotFoundError", () => Effect.succeed([])),
              ),
            { concurrency: 8 },
          );
          return found.flat();
        });

        return CourseStore.of({
          courses: Effect.gen(function* () {
            const names = yield* fs.readDirectory(root);
            const summaries = yield* Effect.forEach(names.toSorted(), summary, {
              concurrency: 8,
            });
            return summaries.flat();
          }),

          lessons: Effect.gen(function* () {
            const names = yield* fs.readDirectory(root);
            const found = yield* Effect.forEach(names.toSorted(), savedLessons);
            return found.flat();
          }),

          topics: Effect.fn("CourseStore.topics")(function* (courseId, activity, drawing) {
            const course = yield* read(courseId);
            const written = yield* writtenLessons(courseId);
            const drawn = yield* drawnIllustrations(courseId);
            const illustrationState = (id: TopicId) => {
              if (drawing?.has(id) === true) {
                return "drawing";
              }
              return drawn.has(id) ? "drawn" : "missing";
            };
            return toTopics(course, (id) => ({
              lesson: activity.get(id) ?? (written.has(id) ? "written" : "unwritten"),
              illustration: illustrationState(id),
            }));
          }),

          mission: (courseId) => read(courseId).pipe(Effect.map(missionOf)),

          changeCourse: (courseId, { mission }) =>
            update(courseId, "Change the mission", (course) =>
              Effect.succeed({ course: { ...course, ownMission: mission }, result: undefined }),
            ),

          topic: (courseId, topicId) =>
            read(courseId).pipe(Effect.flatMap((course) => findTopic(course, topicId))),

          sources: Effect.fn("CourseStore.sources")(function* (courseId) {
            const directory = paths.join(root, courseId, "sources");
            const names = yield* filesIn(directory, MARKDOWN);
            return yield* Effect.forEach(
              names,
              (name) =>
                fs
                  .readFileString(paths.join(directory, name))
                  .pipe(Effect.map((content) => ({ name, content }))),
              { concurrency: 8 },
            );
          }),

          lesson,

          deleteLesson: Effect.fn("CourseStore.deleteLesson")(function* (courseId, topicId) {
            const { ideas } = parseLesson(yield* lesson(courseId, topicId));
            yield* update(
              courseId,
              `Delete lesson ${topicId}`,
              Effect.fnUntraced(function* (course) {
                const topic = yield* findTopic(course, topicId);
                const written = yield* writtenLessons(courseId);
                yield* fs.remove(lessonFile(courseId, topicId));
                yield* fs.remove(illustrationFile(courseId, topicId), { force: true });
                return { course: removeLesson(course, topic, ideas, written), result: undefined };
              }),
            );
          }),

          changeTopic: (courseId, topicId, change) =>
            update(courseId, `Change topic ${topicId}`, (course) =>
              findTopic(course, topicId).pipe(
                Effect.map((topic) => ({
                  course: changeTopic(course, topic, change),
                  result: undefined,
                })),
              ),
            ),

          addTopic: (courseId, title) =>
            update(courseId, `Add topic "${title}"`, (before) => {
              const { id, course } = addTopic(before, title);
              return Effect.succeed({ course, result: id });
            }),

          saveLesson: (courseId, topicId, written) =>
            update(
              courseId,
              `Write lesson ${topicId}`,
              Effect.fnUntraced(function* (course) {
                const topic = yield* findTopic(course, topicId);
                yield* writeAtomically(lessonFile(courseId, topicId), written.source);
                return { course: addLesson(course, topic, written), result: undefined };
              }),
            ),

          art,

          styleGuides: Effect.gen(function* () {
            const guides = yield* Effect.forEach(yield* fs.readDirectory(root), styleGuide);
            return guides.flat();
          }),

          saveArt: (courseId, { guide, cover }) =>
            writeAtomically(coverFile(courseId), `${cover}\n`).pipe(
              Effect.andThen(writeAtomically(styleFile(courseId), `${guide}\n`)),
              history.record(`Draw the cover of ${courseId}`),
            ),

          illustration: Effect.fn("CourseStore.illustration")(function* (courseId, topicId) {
            const source = yield* readIfPresent(illustrationFile(courseId, topicId));
            if (source === null) {
              return yield* new NotFoundError({
                message: `There is no illustration for ${topicId}`,
              });
            }
            return yield* decode(IllustrationSchema, source);
          }),

          saveIllustration: (courseId, topicId, illustration) =>
            lesson(courseId, topicId).pipe(
              Effect.andThen(
                writeAtomically(illustrationFile(courseId, topicId), `${illustration}\n`),
              ),
              history.record(`Illustrate ${topicId} in ${courseId}`),
            ),
        });
      }),
    );
}
