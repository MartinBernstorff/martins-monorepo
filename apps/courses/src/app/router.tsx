import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { ChapterIndexSchema, CourseIdSchema, TopicIdSchema } from "@martins-monorepo/course-format";
import { HotkeyButton } from "@martins-monorepo/ui-lib";
import { z } from "zod";

import { SearchLessons } from "../features/search-lessons/index.ts";
import { CoursesPage } from "../pages/courses/index.ts";
import { LessonPage } from "../pages/lesson/index.ts";
import { MapPage } from "../pages/map/index.ts";

const COLUMN = "mx-auto w-full max-w-3xl px-4";

const MapSearchSchema = z.object({ topic: TopicIdSchema.optional() });
const LessonSearchSchema = z.object({
  finished: z.literal(true).optional(),
  chapter: ChapterIndexSchema.optional(),
});

const rootRoute = createRootRoute({
  component: () => (
    <main className="py-6">
      <Outlet />
    </main>
  ),
});

const coursesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: function Courses() {
    const navigate = coursesRoute.useNavigate();
    return (
      <div className="mx-auto w-full max-w-6xl px-4">
        <CoursesPage
          onOpen={(courseId) => {
            void navigate({ to: "/$courseId", params: { courseId } });
          }}
          onOpenLesson={({ chapter, ...params }) => {
            void navigate({ to: "/$courseId/$topicId", params, search: { chapter } });
          }}
        />
      </div>
    );
  },
});

const mapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$courseId",
  params: { parse: ({ courseId }) => ({ courseId: CourseIdSchema.parse(courseId) }) },
  validateSearch: MapSearchSchema,
  component: function CourseMap() {
    const { courseId } = mapRoute.useParams();
    const { topic } = mapRoute.useSearch();
    const navigate = mapRoute.useNavigate();
    return (
      <MapPage
        key={courseId}
        courseId={courseId}
        selectedId={topic}
        onSelect={(selected) => {
          void navigate({ search: { topic: selected }, replace: true, resetScroll: false });
        }}
        onBack={() => {
          void navigate({ to: "/" });
        }}
        onOpen={(topicId) => {
          void navigate({ to: "/$courseId/$topicId", params: { courseId, topicId } });
        }}
        onOpenLesson={({ chapter, ...params }) => {
          void navigate({ to: "/$courseId/$topicId", params, search: { chapter } });
        }}
      />
    );
  },
});

const lessonRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/$courseId/$topicId",
  params: {
    parse: ({ courseId, topicId }) => ({
      courseId: CourseIdSchema.parse(courseId),
      topicId: TopicIdSchema.parse(topicId),
    }),
  },
  validateSearch: LessonSearchSchema,
  component: function Lesson() {
    const { courseId, topicId } = lessonRoute.useParams();
    const { finished, chapter } = lessonRoute.useSearch();
    const navigate = lessonRoute.useNavigate();
    return (
      <div className={COLUMN}>
        <div className="mb-4 flex items-center justify-between gap-2">
          <HotkeyButton
            className="-ml-2"
            variant="ghost"
            size="sm"
            hotkey="Escape"
            onClick={() => {
              void navigate({ to: "/$courseId", params: { courseId }, search: { topic: topicId } });
            }}
          >
            Map
          </HotkeyButton>
          <SearchLessons
            onOpen={({ chapter: found, ...params }) => {
              void navigate({
                to: "/$courseId/$topicId",
                params,
                search: { chapter: found },
              });
            }}
          />
        </div>
        <LessonPage
          key={`${courseId}/${topicId}`}
          courseId={courseId}
          topicId={topicId}
          chapter={chapter}
          onChapterChange={() => {
            if (chapter !== undefined) {
              void navigate({ search: {}, replace: true });
            }
          }}
          isFinished={finished === true}
          onFinishedChange={(isFinished) => {
            void navigate({ search: isFinished ? { finished: true } : {} });
          }}
          onDeleted={() => {
            void navigate({ to: "/$courseId", params: { courseId }, search: { topic: topicId } });
          }}
          onOpen={(next) => {
            void navigate({ to: "/$courseId/$topicId", params: { courseId, topicId: next } });
          }}
        />
      </div>
    );
  },
});

export function createAppRouter(history: RouterHistory) {
  return createRouter({
    routeTree: rootRoute.addChildren([coursesRoute, mapRoute, lessonRoute]),
    history,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
