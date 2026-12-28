import type { CourseId, TopicId } from "@martins-monorepo/course-format";
import { TopicIdSchema } from "@martins-monorepo/course-format";
import { Context, Effect, FiberMap, Layer, Semaphore } from "effect";
import type { Fiber, PlatformError } from "effect";

import { ClaudeCode } from "./claude-code.ts";
import { decode } from "./decode.ts";
import { DrawingError } from "./errors.ts";
import type { ClaudeCodeError, InvalidDataError } from "./errors.ts";
import {
  IllustrationSchema,
  StyleGuideSchema,
  guideIn,
  illustrationProblems,
  renderIllustration,
  svgIn,
} from "./illustration.ts";
import type { Illustration, StyleGuide } from "./illustration.ts";
import { CourseStore } from "./store.ts";
import type { Art, StoreError } from "./store.ts";

const MAX_CONCURRENT_DRAWINGS = 4;
const APPROVED = "KEEP";

type DrawingProblem =
  | ClaudeCodeError
  | DrawingError
  | InvalidDataError
  | PlatformError.PlatformError;

const coverRequest = (
  course: { readonly title: string; readonly mission: string; readonly topics: readonly string[] },
  taken: readonly StyleGuide[],
) => `Choose the art style of this course, then draw its cover in that style.

<course>
title: ${course.title}
mission: ${course.mission}
topics: ${course.topics.join("; ")}
</course>

<styles-of-other-courses>
${taken.map((guide) => `<style-guide>\n${guide}\n</style-guide>`).join("\n") || "None yet."}
</styles-of-other-courses>

Pick a style that suits the subject and differs from the other courses at first sight: another technique, another palette and another world of objects. Any tradition of illustration, printing, craft or design will do, as long as flat shapes, lines, gradients and filters can do it justice.

Then invent a small world that can carry every lesson: a place, a cast or a kind of object in which many different ideas can happen. The cover shows that world and what the course as a whole is about.

Output exactly this:

<guide>
A Markdown style guide of at most 250 words that lets someone else draw the next pictures so that they clearly belong together. Start with "# " and the name of the style. Then cover the technique, the palette as hex colours with the role of each, edges, lines, shadows and texture with the SVG settings that make them, the composition, and the world with its recurring motif.
</guide>
<svg …>the cover</svg>`;

const lessonRequest = (art: Art, lesson: string) => `Draw the picture for the top of this lesson.

<style-guide>
${art.guide}
</style-guide>

<cover>
${art.cover}
</cover>

<lesson>
${lesson}
</lesson>

Follow the style guide closely, with the same palette, technique and world as the cover. You may reuse its gradients, filters and motifs, but compose a new scene. Show the central idea of the lesson, not its title and not one of its exercises: the picture must not give an answer away.

Output only the SVG.`;

const repairRequest = (request: string, answer: string, problems: readonly string[]) => `${request}

You already answered with the draft below, but it has these problems. Output the whole answer again with them fixed.

<problems>
${problems.join("\n")}
</problems>

<draft>
${answer}
</draft>`;

const reviewRequest = (request: string, illustration: Illustration) => `${request}

You already drew the SVG below, and the attached image shows how it looks. Look at it as a critical art director would, also at a width of 350 pixels. Is the idea clear? Is anything broken: parts that float, overlap wrongly, do not connect or are cut off by accident? Are the proportions believable? Does it follow the style, and is the composition strong?

If nothing important is wrong, answer with the single word ${APPROVED}. Otherwise output only the whole improved SVG.

<drawing>
${illustration}
</drawing>`;

const drawingProblems = (answer: string) => illustrationProblems(svgIn(answer) ?? "");

export class Illustrator extends Context.Service<
  Illustrator,
  {
    readonly drawing: (courseId: CourseId) => Effect.Effect<ReadonlySet<TopicId>>;
    readonly start: (
      courseId: CourseId,
      topicId: TopicId,
    ) => Effect.Effect<Fiber.Fiber<void>, StoreError>;
  }
>()("courses/Illustrator") {
  static readonly layer = (system: string) =>
    Layer.effect(
      Illustrator,
      Effect.gen(function* () {
        const store = yield* CourseStore;
        const claude = yield* ClaudeCode;
        const drawings = yield* FiberMap.make<string, void, never>();
        const slots = yield* Semaphore.make(MAX_CONCURRENT_DRAWINGS);
        const oneCoverAtATime = yield* Semaphore.make(1);

        const ask = Effect.fnUntraced(function* (
          request: string,
          problemsIn: (answer: string) => readonly string[],
        ) {
          const first = yield* claude.ask({ system, prompt: request });
          const problems = problemsIn(first);
          if (problems.length === 0) {
            return first;
          }
          const second = yield* claude.ask({
            system,
            prompt: repairRequest(request, first, problems),
          });
          const remaining = problemsIn(second);
          return remaining.length === 0
            ? second
            : yield* new DrawingError({ message: remaining.join("; ") });
        });

        const review = Effect.fnUntraced(function* (request: string, illustration: Illustration) {
          const image = yield* Effect.try({
            try: () => renderIllustration(illustration),
            catch: (error) => new DrawingError({ message: String(error) }),
          });
          const answer = yield* claude.ask({
            system,
            prompt: reviewRequest(request, illustration),
            image,
          });
          const improved = IllustrationSchema.safeParse(svgIn(answer));
          return improved.success ? improved.data : illustration;
        });

        const draw = Effect.fnUntraced(function* (request: string, answer: string) {
          return yield* review(request, yield* decode(IllustrationSchema, svgIn(answer)));
        });

        const drawCover = Effect.fnUntraced(function* (courseId: CourseId) {
          const existing = yield* store.art(courseId);
          if (existing !== null) {
            return existing;
          }
          const [courses, topics, taken] = yield* Effect.all([
            store.courses,
            store.topics(courseId, new Map()),
            store.styleGuides,
          ]);
          const course = courses.find(({ id }) => id === courseId);
          const request = coverRequest(
            {
              title: course?.title ?? courseId,
              mission: course?.mission ?? "",
              topics: topics.map(({ title }) => title),
            },
            taken,
          );
          const answer = yield* ask(request, (candidate) => [
            ...(StyleGuideSchema.safeParse(guideIn(candidate)).success
              ? []
              : ["The <guide> is missing or too long"]),
            ...drawingProblems(candidate),
          ]);
          const art = {
            guide: yield* decode(StyleGuideSchema, guideIn(answer)),
            cover: yield* draw(request, answer),
          };
          yield* store.saveArt(courseId, art);
          return art;
        });

        const illustrate = Effect.fn("Illustrator.illustrate")(function* (
          courseId: CourseId,
          topicId: TopicId,
        ): Effect.fn.Return<void, DrawingProblem | StoreError> {
          const art = yield* Semaphore.withPermit(oneCoverAtATime, drawCover(courseId));
          const request = lessonRequest(art, yield* store.lesson(courseId, topicId));
          const illustration = yield* Semaphore.withPermit(
            slots,
            ask(request, drawingProblems).pipe(Effect.flatMap((answer) => draw(request, answer))),
          );
          yield* store.saveIllustration(courseId, topicId, illustration);
        });

        return Illustrator.of({
          drawing: (courseId) =>
            Effect.sync(
              () =>
                new Set(
                  Array.from(drawings, ([key]) => key)
                    .filter((key) => key.startsWith(`${courseId}/`))
                    .map((key) => TopicIdSchema.parse(key.slice(courseId.length + 1))),
                ),
            ),

          start: Effect.fn("Illustrator.start")(function* (courseId, topicId) {
            yield* store.lesson(courseId, topicId);
            return yield* FiberMap.run(
              drawings,
              `${courseId}/${topicId}`,
              illustrate(courseId, topicId).pipe(
                Effect.catchCause((cause) =>
                  Effect.logError(`Could not illustrate ${courseId}/${topicId}`, cause),
                ),
              ),
            );
          }),
        });
      }),
    );
}
