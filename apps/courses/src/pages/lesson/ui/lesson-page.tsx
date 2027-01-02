import { parseLesson } from "@martins-monorepo/course-format";
import type { ChapterIndex, CourseId, TopicId } from "@martins-monorepo/course-format";
import { HotkeyButton } from "@martins-monorepo/ui-lib";

import { LoadProblem, useCourse, useLesson } from "../../../entities/course/index.ts";
import { DeleteLessonButton } from "../../../features/delete-lesson/index.ts";
import { WhatNext } from "../../../widgets/what-next/index.ts";
import { Chapters } from "./chapters.tsx";
import { LessonIllustration } from "./lesson-illustration.tsx";

export function LessonPage({
  courseId,
  topicId,
  chapter,
  onChapterChange,
  isFinished,
  onFinishedChange,
  onDeleted,
  onOpen,
}: {
  courseId: CourseId;
  topicId: TopicId;
  chapter: ChapterIndex | undefined;
  onChapterChange: () => void;
  isFinished: boolean;
  onFinishedChange: (isFinished: boolean) => void;
  onDeleted: () => void;
  onOpen: (topicId: TopicId) => void;
}) {
  const course = useCourse(courseId);
  const { source, failed, retry } = useLesson(courseId, topicId);
  const topic = course.topics.find(({ id }) => id === topicId);

  if (failed && source === undefined) {
    return <LoadProblem what="this lesson" onRetry={retry} />;
  }
  if (course.failed) {
    return <LoadProblem what="this course" onRetry={course.retry} />;
  }
  if (topic === undefined || source === undefined) {
    return <output className="min-h-96 text-muted-foreground">Loading the lesson…</output>;
  }
  if (isFinished) {
    return (
      <div className="flex flex-col items-stretch gap-6">
        <header className="flex flex-col gap-1 rounded-xl bg-highlight p-5 text-highlight-foreground">
          <h1 className="text-balance font-heading font-semibold text-3xl leading-tight">
            {topic.title} is done
          </h1>
          <p>A good place to stop, or to go on. Nothing is written until you choose it.</p>
        </header>
        <WhatNext courseId={courseId} onOpen={onOpen} />
        <HotkeyButton
          className="self-start"
          variant="ghost"
          hotkey="R"
          onClick={() => {
            onFinishedChange(false);
          }}
        >
          Read it again
        </HotkeyButton>
      </div>
    );
  }
  const lesson = parseLesson(source);
  return (
    <>
      <Chapters
        title={topic.title}
        illustration={
          <LessonIllustration
            courseId={courseId}
            topic={topic}
            onDraw={() => {
              course.drawIllustration(topicId);
            }}
          />
        }
        chapters={lesson.chapters}
        startAt={topic.chapter}
        requested={chapter}
        onChapterChange={(next) => {
          course.saveChapter(topicId, next);
          onChapterChange();
        }}
        onFinish={() => {
          course.finishLesson(topicId);
          onFinishedChange(true);
        }}
      />
      <div className="mt-16">
        <DeleteLessonButton courseId={courseId} topic={topic} onDeleted={onDeleted} />
      </div>
    </>
  );
}
