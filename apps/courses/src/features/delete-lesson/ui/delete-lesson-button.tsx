import type { CourseId, Topic } from "@martins-monorepo/course-format";
import { DestructiveActionButton } from "@martins-monorepo/ui-lib";

import { useCourse } from "../../../entities/course/index.ts";
import { confirmation } from "./confirmation.ts";

export function DeleteLessonButton({
  courseId,
  topic,
  onDeleted,
}: {
  courseId: CourseId;
  topic: Topic;
  onDeleted?: () => void;
}) {
  const { deleteLesson } = useCourse(courseId);
  return (
    <DestructiveActionButton
      variant="destructive-ghost"
      hotkey="Shift+D"
      {...confirmation(topic.title)}
      onConfirm={() => {
        deleteLesson(topic.id);
        onDeleted?.();
      }}
    >
      Delete lesson
    </DestructiveActionButton>
  );
}
