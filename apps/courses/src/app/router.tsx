import { Outlet, createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import type { RouterHistory } from "@tanstack/react-router";
import { CourseIdSchema, TopicIdSchema } from "@martins-monorepo/course-format";
import { HotkeyButton } from "@martins-monorepo/ui-lib";
import { z } from "zod";

import { CoursesPage } from "../pages/courses/index.ts";
import { LessonPage } from "../pages/lesson/index.ts";
import { MapPage } from "../pages/map/index.ts";

const COLUMN = "mx-auto w-full max-w-3xl px-4";

const MapSearchSchema = z.object({ topic: TopicIdSchema.optional() });
const LessonSearchSchema = z.object({ finished: z.literal(true).optional() });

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
      <>
        <div className={COLUMN}>
          <HotkeyButton
            className="mb-4 -ml-2"
            variant="ghost"
            size="sm"
            hotkey="Escape"
            onClick={() => {
              void navigate({ to: "/" });
            }}
          >
            All courses
          </HotkeyButton>
        </div>
        <MapPage
          key={courseId}
          courseId={courseId}
          selectedId={topic}
          onSelect={(selected) => {
            void navigate({ search: { topic: selected }, replace: true, resetScroll: false });
          }}
          onOpen={(topicId) => {
            void navigate({ to: "/$courseId/$topicId", params: { courseId, topicId } });
          }}
        />
      </>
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
    const { finished } = lessonRoute.useSearch();
    const navigate = lessonRoute.useNavigate();
    return (
      <div className={COLUMN}>
        <HotkeyButton
          className="mb-4 -ml-2"
          variant="ghost"
          size="sm"
          hotkey="Escape"
          onClick={() => {
            void navigate({ to: "/$courseId", params: { courseId }, search: { topic: topicId } });
          }}
        >
          Map
        </HotkeyButton>
        <LessonPage
          key={topicId}
          courseId={courseId}
          topicId={topicId}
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
