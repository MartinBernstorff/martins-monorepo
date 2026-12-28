import type { CourseId, Topic } from "@martins-monorepo/course-format";
import { DestructiveActionButton } from "@martins-monorepo/ui-lib";

import { useCourse } from "../../../entities/course/index.ts";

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
      confirmTitle={`Delete the lesson “${topic.title}”?`}
      confirmDescription="The text is gone for good, and so are the ideas on the map that only this lesson suggested. Your progress and your other lessons stay."
      confirmLabel="Delete lesson"
      onConfirm={() => {
        deleteLesson(topic.id);
        onDeleted?.();
      }}
    >
      Delete lesson
    </DestructiveActionButton>
  );
}
