import type { CourseId } from "@martins-monorepo/course-format";
import { Button, HotkeyButton } from "@martins-monorepo/ui-lib";

import { LoadProblem, useCourses } from "../../../entities/course/index.ts";
import { digitHotkey } from "../../../shared/lib/index.ts";

export function CoursesPage({ onOpen }: { onOpen: (courseId: CourseId) => void }) {
  const { courses, isLoading, failed, retry } = useCourses();
  if (failed) {
    return <LoadProblem what="your courses" onRetry={retry} />;
  }
  return (
    <>
      <h1 className="mb-6 text-balance font-heading font-semibold text-3xl leading-tight">
        Courses
      </h1>
      {courses.length === 0 && !isLoading ? (
        <p>There are no courses yet. Add a folder with a course.json to the data folder.</p>
      ) : undefined}
      <ul className="flex flex-col gap-2">
        {courses.map(({ id, title }, index) => {
          const hotkey = digitHotkey(index);
          const props = {
            variant: "outline",
            className:
              "h-auto w-full justify-between rounded-xl bg-card px-4 py-3 font-heading font-semibold text-lg shadow-card sm:h-auto sm:text-lg",
            onClick: () => {
              onOpen(id);
            },
          } as const;
          return (
            <li key={id}>
              {hotkey === undefined ? (
                <Button {...props}>{title}</Button>
              ) : (
                <HotkeyButton {...props} hotkey={hotkey}>
                  {title}
                </HotkeyButton>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
