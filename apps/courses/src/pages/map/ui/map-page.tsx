import { alsoSetAside, aroundGoals } from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicId } from "@martins-monorepo/course-format";
import { cn, runUndoable } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { LoadProblem, useCourse, useCourses } from "../../../entities/course/index.ts";
import { WhatNext, nextSteps } from "../../../widgets/what-next/index.ts";
import { countOf, progressText } from "../model/progress.ts";
import { Goals } from "./goals.tsx";
import { MissionStatement } from "./mission.tsx";
import { SetAside } from "./set-aside.tsx";
import { TopicDetail } from "./topic-detail.tsx";
import { TopicMap } from "./topic-map.tsx";

const COLUMN = "mx-auto w-full max-w-3xl px-4";
const NOTHING_OPENED: ReadonlySet<TopicId> = new Set();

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
  const {
    topics,
    setAsideTopics,
    isLoading,
    failed,
    retry,
    writeLesson,
    setGoal,
    setAside,
    rename,
  } = useCourse(courseId);
  const { courses, saveMission } = useCourses();
  const [opened, setOpened] = useState(NOTHING_OPENED);
  const [showsAll, setShowsAll] = useState(false);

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
  const isFolding = !showsAll && topics.some(({ goal }) => goal);
  const course = courses.find(({ id }) => id === courseId);

  const toggle = (topicId: TopicId) => {
    const next = new Set(opened);
    if (!next.delete(topicId)) {
      next.add(topicId);
    }
    setOpened(next);
    onSelect(topicId);
  };
  const setTopicAside = (topic: Topic) => {
    const count = alsoSetAside(topic.id, topics).length + 1;
    const [parent] = topic.requires;
    runUndoable({
      message: count === 1 ? `Set aside ${topic.title}` : `Set aside ${countOf(count, "topic")}`,
      apply: () => {
        setAside(topic.id, true);
        if (parent !== undefined) {
          onSelect(parent);
        }
      },
      revert: () => {
        setAside(topic.id, false);
        onSelect(topic.id);
      },
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <header className={cn(COLUMN, "flex flex-col gap-2")}>
        <h1 className="text-balance font-heading font-semibold text-3xl leading-tight">
          {course?.title ?? courseId}
        </h1>
        {course === undefined ? undefined : (
          <MissionStatement
            mission={course.mission}
            onSave={(mission) => {
              saveMission(courseId, mission);
            }}
          />
        )}
        <p className="text-muted-foreground">{progressText(topics)}</p>
      </header>
      <TopicMap
        topics={topics}
        visible={isFolding ? aroundGoals(topics, opened, selected?.id) : topics}
        opened={isFolding ? opened : NOTHING_OPENED}
        selectedId={selected?.id}
        onSelect={onSelect}
        onToggle={toggle}
      />
      <div className={cn(COLUMN, "flex flex-col gap-6")}>
        <Goals
          topics={topics}
          showsAll={showsAll}
          onShowsAllChange={setShowsAll}
          onSelect={onSelect}
        />
        {selected === undefined ? undefined : (
          <TopicDetail
            key={selected.id}
            courseId={courseId}
            topic={selected}
            topics={topics}
            onOpen={() => {
              onOpen(selected.id);
            }}
            onWrite={() => {
              writeLesson(selected.id);
            }}
            onGoalChange={(isGoal) => {
              setGoal(selected.id, isGoal);
            }}
            onRename={(title) => {
              rename(selected.id, title);
            }}
            onSetAside={() => {
              setTopicAside(selected);
            }}
          />
        )}
        <WhatNext courseId={courseId} selectedId={selected?.id} onOpen={onOpen} />
        <SetAside
          topics={setAsideTopics}
          onPutBack={(topicId) => {
            setAside(topicId, false);
            onSelect(topicId);
          }}
        />
      </div>
    </div>
  );
}
