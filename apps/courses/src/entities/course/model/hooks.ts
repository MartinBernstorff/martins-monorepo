import { useLiveQuery } from "@tanstack/react-db";
import type {
  ChapterIndex,
  CourseId,
  Mission,
  Topic,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { ChapterIndexSchema, offMap, onMap } from "@martins-monorepo/course-format";
import { showActionToast } from "@martins-monorepo/ui-lib";
import { createContext, useContext, useEffect } from "react";

import type { CourseCollections } from "./collections.ts";

const CourseCollectionsContext = createContext<CourseCollections | null>(null);

export const CourseCollectionsProvider = CourseCollectionsContext.Provider;

function useCourseCollections() {
  const collections = useContext(CourseCollectionsContext);
  if (collections === null) {
    throw new Error("Course data must be used inside CourseCollectionsProvider");
  }
  return collections;
}

async function reportFailure(title: string, change: Promise<unknown>) {
  try {
    await change;
  } catch (error) {
    showActionToast({
      title: `${title}: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

export function useCourses() {
  const { courses } = useCourseCollections();
  const { data, isLoading, isLoadingError } = useLiveQuery({
    query: (q) => q.from({ course: courses }).orderBy(({ course }) => course.title),
  });
  return {
    courses: data,
    isLoading,
    failed: isLoadingError,
    retry: () => void reportFailure("Couldn’t load your courses", courses.utils.refetch()),
    saveMission(courseId: CourseId, mission: Mission) {
      const transaction = courses.update(courseId, (course) => {
        course.mission = mission;
      });
      void reportFailure("Couldn’t save the mission", transaction.when("settled"));
    },
  };
}

export function useCourse(courseId: CourseId) {
  const collections = useCourseCollections();
  const topics = collections.topics(courseId);
  const { data, isLoading, isLoadingError } = useLiveQuery({
    query: (q) => q.from({ topic: topics }).orderBy(({ topic }) => topic.title),
  });

  const change = (title: string, topicId: TopicId, edit: (topic: Topic) => void) => {
    const transaction = topics.update(topicId, edit);
    void reportFailure(title, transaction.when("settled"));
  };
  const writeLesson = (topicId: TopicId) => {
    change("Couldn’t start the lesson", topicId, (topic) => {
      topic.lesson = "writing";
    });
  };

  const off = offMap(data);

  return {
    topics: onMap(data),
    setAsideTopics: data.filter((topic) => topic.setAside && off.has(topic.id)),
    isLoading,
    failed: isLoadingError,
    retry: () => void reportFailure("Couldn’t load the course", topics.utils.refetch()),
    writeLesson,
    drawIllustration(topicId: TopicId) {
      change("Couldn’t draw the illustration", topicId, (topic) => {
        topic.illustration = "drawing";
      });
    },
    deleteLesson(topicId: TopicId) {
      change("Couldn’t delete the lesson", topicId, (topic) => {
        topic.lesson = "unwritten";
        topic.illustration = "missing";
        topic.chapter = ChapterIndexSchema.parse(0);
      });
      collections.forgetLesson(courseId, topicId);
    },
    async writeOwnTopic(title: TopicTitle) {
      const add = async () => {
        const id = await collections.api.addTopic(courseId, title);
        await topics.utils.refetch();
        writeLesson(id);
      };
      await reportFailure("Couldn’t add the topic", add());
    },
    setGoal(topicId: TopicId, isGoal: boolean) {
      change("Couldn’t save the goal", topicId, (topic) => {
        topic.goal = isGoal;
        topic.setAside &&= !isGoal;
      });
    },
    setAside(topicId: TopicId, isSetAside: boolean) {
      change("Couldn’t change the map", topicId, (topic) => {
        topic.setAside = isSetAside;
      });
    },
    rename(topicId: TopicId, title: TopicTitle) {
      change("Couldn’t rename the topic", topicId, (topic) => {
        topic.title = title;
      });
    },
    saveChapter(topicId: TopicId, chapter: ChapterIndex) {
      change("Couldn’t save your place", topicId, (topic) => {
        topic.chapter = chapter;
      });
    },
    finishLesson(topicId: TopicId) {
      change("Couldn’t save your progress", topicId, (topic) => {
        topic.completed = true;
        topic.chapter = ChapterIndexSchema.parse(0);
        topic.goal = false;
      });
    },
  };
}

export function useLesson(courseId: CourseId, topicId: TopicId) {
  const lesson = useCourseCollections().lesson(courseId, topicId);
  const { data, isLoadingError } = useLiveQuery({ query: (q) => q.from({ lesson }) });
  return {
    source: data[0]?.source,
    failed: isLoadingError,
    retry: () => void reportFailure("Couldn’t load the lesson", lesson.utils.refetch()),
  };
}

export function useReadableLessons() {
  const { readableLessons } = useCourseCollections();
  const { data, isLoading, isLoadingError } = useLiveQuery({
    query: (q) =>
      q
        .from({ lesson: readableLessons })
        .orderBy(({ lesson }) => lesson.courseTitle)
        .orderBy(({ lesson }) => lesson.title),
  });
  useEffect(() => {
    void reportFailure("Couldn’t load the lessons", readableLessons.utils.refetch());
  }, [readableLessons]);
  return {
    lessons: data,
    isLoading,
    failed: isLoadingError,
    retry: () => void reportFailure("Couldn’t load the lessons", readableLessons.utils.refetch()),
  };
}
