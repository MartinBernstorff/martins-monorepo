import type { CourseId } from "@martins-monorepo/course-format";
import { Button, HotkeyButton } from "@martins-monorepo/ui-lib";

import { LoadProblem, useCourses } from "../../../entities/course/index.ts";
import { SearchLessons } from "../../../features/search-lessons/index.ts";
import type { LessonPlace } from "../../../features/search-lessons/index.ts";
import { coverUrl } from "../../../shared/api/index.ts";
import { digitHotkey } from "../../../shared/lib/index.ts";

export function CoursesPage({
  onOpen,
  onOpenLesson,
}: {
  onOpen: (courseId: CourseId) => void;
  onOpenLesson: (place: LessonPlace) => void;
}) {
  const { courses, isLoading, failed, retry } = useCourses();
  if (failed) {
    return <LoadProblem what="your courses" onRetry={retry} />;
  }
  return (
    <>
      <header className="mb-6 flex flex-col gap-4">
        <h1 className="text-balance font-heading font-semibold text-3xl leading-tight">Courses</h1>
        <SearchLessons look="bar" onOpen={onOpenLesson} />
      </header>
      {courses.length === 0 && !isLoading ? (
        <p>There are no courses yet. Add a folder with a course.json to the data folder.</p>
      ) : undefined}
      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {courses.map(({ id, title, illustrated }, index) => {
          const hotkey = digitHotkey(index);
          const props = {
            variant: "outline",
            className:
              "grid h-auto w-full grid-cols-[1fr_auto] items-center gap-0 overflow-hidden whitespace-normal rounded-xl bg-card p-0 pr-4 text-left shadow-card sm:h-auto",
            onClick: () => {
              onOpen(id);
            },
          } as const;
          const content = (
            <>
              <span className="col-span-2 -mr-4 aspect-[16/10] bg-muted">
                {illustrated ? (
                  <img src={coverUrl(id)} alt="" className="size-full object-cover" />
                ) : undefined}
              </span>
              <span className="px-4 py-3 font-heading font-semibold text-lg leading-tight">
                {title}
              </span>
            </>
          );
          return (
            <li key={id}>
              {hotkey === undefined ? (
                <Button {...props}>{content}</Button>
              ) : (
                <HotkeyButton {...props} hotkey={hotkey}>
                  {content}
                </HotkeyButton>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
