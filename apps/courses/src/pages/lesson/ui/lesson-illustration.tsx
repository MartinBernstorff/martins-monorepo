import type { CourseId, Topic } from "@martins-monorepo/course-format";
import { HotkeyButton } from "@martins-monorepo/ui-lib";

import { illustrationUrl } from "../../../shared/api/index.ts";

const FRAME = "aspect-[16/10] w-full rounded-xl bg-muted";

export function LessonIllustration({
  courseId,
  topic,
  onDraw,
}: {
  courseId: CourseId;
  topic: Topic;
  onDraw: () => void;
}) {
  if (topic.illustration === "drawn") {
    return (
      <img
        src={illustrationUrl(courseId, topic.id)}
        alt={`Illustration of ${topic.title}`}
        className={FRAME}
      />
    );
  }
  if (topic.illustration === "drawing") {
    return (
      <output className={`${FRAME} flex items-center justify-center text-muted-foreground`}>
        Drawing the illustration…
      </output>
    );
  }
  return (
    <HotkeyButton className="self-start" variant="outline" size="sm" hotkey="I" onClick={onDraw}>
      Draw an illustration
    </HotkeyButton>
  );
}
