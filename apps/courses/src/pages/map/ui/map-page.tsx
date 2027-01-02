import { alsoSetAside, aroundGoals } from "@martins-monorepo/course-format";
import type { CourseId, Topic, TopicId } from "@martins-monorepo/course-format";
import { HotkeyButton, cn, runUndoable } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { LoadProblem, useCourse, useCourses } from "../../../entities/course/index.ts";
import { DeleteLessonDialog } from "../../../features/delete-lesson/index.ts";
import { SearchLessons } from "../../../features/search-lessons/index.ts";
import type { LessonPlace } from "../../../features/search-lessons/index.ts";
import { WhatNext, nextSteps } from "../../../widgets/what-next/index.ts";
import type { TopicAction } from "../model/actions.ts";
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
  onOpenLesson,
  onBack,
}: {
  courseId: CourseId;
  selectedId: TopicId | undefined;
  onSelect: (topicId: TopicId) => void;
  onOpen: (topicId: TopicId) => void;
  onOpenLesson: (place: LessonPlace) => void;
  onBack: () => void;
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
  const [renamingId, setRenamingId] = useState<TopicId>();
  const [isDeleting, setIsDeleting] = useState(false);
  const course = courses.find(({ id }) => id === courseId);

  const topBar = (
    <div className={cn(COLUMN, "flex items-center gap-2")}>
      <HotkeyButton className="-ml-2" variant="ghost" size="sm" hotkey="Escape" onClick={onBack}>
        All courses
      </HotkeyButton>
      <p className="min-w-0 flex-1 truncate font-semibold">{course?.title}</p>
      <SearchLessons onOpen={onOpenLesson} />
    </div>
  );
  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        {topBar}
        <div className={COLUMN}>
          <LoadProblem what="this course" onRetry={retry} />
        </div>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className="flex flex-col gap-4">
        {topBar}
        <output className={cn(COLUMN, "block min-h-96 text-muted-foreground")}>
          Loading the map…
        </output>
      </div>
    );
  }

  const { ready, unwritten } = nextSteps(topics);
  const selected =
    topics.find(({ id }) => id === selectedId) ?? ready[0] ?? unwritten[0] ?? topics[0];
  const isFolding = !showsAll && topics.some(({ goal }) => goal);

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

  const act = (action: TopicAction["id"], topic: Topic) => {
    const run: Record<TopicAction["id"], () => void> = {
      open: () => {
        onOpen(topic.id);
      },
      write: () => {
        writeLesson(topic.id);
      },
      goal: () => {
        setGoal(topic.id, !topic.goal);
      },
      rename: () => {
        setRenamingId(topic.id);
      },
      "set-aside": () => {
        setTopicAside(topic);
      },
      delete: () => {
        setIsDeleting(true);
      },
    };
    run[action]();
  };
  const select = (topicId: TopicId) => {
    setRenamingId(undefined);
    onSelect(topicId);
  };

  return (
    <div className="flex flex-col gap-4">
      {topBar}
      <div className="relative">
        <TopicMap
          topics={topics}
          visible={isFolding ? aroundGoals(topics, opened, selected?.id) : topics}
          opened={isFolding ? opened : NOTHING_OPENED}
          selectedId={selected?.id}
          onSelect={select}
          onToggle={toggle}
          onAction={act}
        />
        <Goals
          topics={topics}
          showsAll={showsAll}
          onShowsAllChange={setShowsAll}
          onSelect={select}
        />
      </div>
      <div className={cn(COLUMN, "flex flex-col gap-8")}>
        {selected === undefined ? undefined : (
          <>
            <TopicDetail
              key={selected.id}
              courseId={courseId}
              topic={selected}
              topics={topics}
              isRenaming={renamingId === selected.id}
              onAction={(action) => {
                act(action, selected);
              }}
              onRename={(title) => {
                setRenamingId(undefined);
                rename(selected.id, title);
              }}
              onRenameCancel={() => {
                setRenamingId(undefined);
              }}
            />
            <DeleteLessonDialog
              courseId={courseId}
              topic={selected}
              open={isDeleting}
              onOpenChange={setIsDeleting}
            />
          </>
        )}
        <header className="flex flex-col gap-2">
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
