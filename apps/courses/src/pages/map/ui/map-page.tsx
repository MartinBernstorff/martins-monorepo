import type { CourseId, TopicId } from "@martins-monorepo/course-format";

import { cn } from "@martins-monorepo/ui-lib";

import { LoadProblem, useCourse, useCourses } from "../../../entities/course/index.ts";
import { WhatNext, nextSteps } from "../../../widgets/what-next/index.ts";
import { progressText } from "../model/progress.ts";
import { TopicDetail } from "./topic-detail.tsx";
import { TopicMap } from "./topic-map.tsx";

const COLUMN = "mx-auto w-full max-w-3xl px-4";

export function MapPage({
  courseId,
  selectedId,
  onSelect,
  onOpen,
}: {
  courseId: CourseId;
  selectedId: TopicId | undefined;
  onSelect: (topicId: TopicId) => void;
  onOpen: (topicId: TopicId) => void;
}) {
  const { topics, isLoading, failed, retry, writeLesson, setDestination } = useCourse(courseId);
  const { courses } = useCourses();

  if (failed) {
    return (
      <div className={COLUMN}>
        <LoadProblem what="this course" onRetry={retry} />
      </div>
    );
  }
  if (isLoading) {
    return <output className="block min-h-96 px-4 text-muted-foreground">Loading the map…</output>;
  }

  const { ready, unwritten } = nextSteps(topics);
  const selected =
    topics.find(({ id }) => id === selectedId) ?? ready[0] ?? unwritten[0] ?? topics[0];

  return (
    <div className="flex flex-col gap-6">
      <header className={COLUMN}>
        <h1 className="text-balance font-heading font-semibold text-3xl leading-tight">
          {courses.find(({ id }) => id === courseId)?.title ?? courseId}
        </h1>
        <p className="text-muted-foreground">{progressText(topics)}</p>
      </header>
      <TopicMap topics={topics} selectedId={selected?.id} onSelect={onSelect} />
      <div className={cn(COLUMN, "flex flex-col gap-6")}>
        {selected === undefined ? undefined : (
          <TopicDetail
            courseId={courseId}
            topic={selected}
            topics={topics}
            onOpen={() => {
              onOpen(selected.id);
            }}
            onWrite={() => {
              writeLesson(selected.id);
            }}
            onDestinationChange={setDestination}
          />
        )}
        <WhatNext courseId={courseId} selectedId={selected?.id} onOpen={onOpen} />
      </div>
    </div>
  );
}
