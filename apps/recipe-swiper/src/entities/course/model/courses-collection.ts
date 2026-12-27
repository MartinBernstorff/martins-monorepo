import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import {
  pullPages,
  queryClient,
  SYNC_FROM_SCRATCH,
  SyncCourseSchema,
  type Session,
  type SyncCourse,
} from "@/shared/api";

function createCoursesCollection(session: Session) {
  return createCollection(
    queryCollectionOptions({
      queryKey: ["courses", session.userName],
      queryClient,
      getKey: (course: SyncCourse) => course.Id,
      retry: false,
      queryFn: async (): Promise<SyncCourse[]> => {
        const courses = new Map<SyncCourse["Id"], SyncCourse>();
        const pages = pullPages(session.accessToken, "Course", SyncCourseSchema, SYNC_FROM_SCRATCH);
        for await (const page of pages) {
          for (const course of page.items) courses.set(course.Id, course);
          for (const id of page.deletedIds) courses.delete(id);
        }
        return [...courses.values()];
      },
    }),
  );
}

type CoursesCollection = ReturnType<typeof createCoursesCollection>;

let current: { session: Session; collection: CoursesCollection } | null = null;

export function coursesCollection(session: Session): CoursesCollection {
  if (current?.session.accessToken === session.accessToken) return current.collection;
  if (current) void current.collection.cleanup();
  current = { session, collection: createCoursesCollection(session) };
  return current.collection;
}
