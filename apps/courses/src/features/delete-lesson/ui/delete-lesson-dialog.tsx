import type { CourseId, Topic } from "@martins-monorepo/course-format";
import { DestructiveActionDialog } from "@martins-monorepo/ui-lib";

import { useCourse } from "../../../entities/course/index.ts";
import { confirmation } from "./confirmation.ts";

export function DeleteLessonDialog({
  courseId,
  topic,
  open,
  onOpenChange,
}: {
  courseId: CourseId;
  topic: Topic;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { deleteLesson } = useCourse(courseId);
  return (
    <DestructiveActionDialog
      open={open}
      onOpenChange={onOpenChange}
      {...confirmation(topic.title)}
      onConfirm={() => {
        deleteLesson(topic.id);
      }}
    />
  );
}
