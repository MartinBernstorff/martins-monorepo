import { useLiveQuery } from "@tanstack/react-db";
import type {
  ChapterIndex,
  CourseId,
  Topic,
  TopicId,
  TopicTitle,
} from "@martins-monorepo/course-format";
import { ChapterIndexSchema } from "@martins-monorepo/course-format";
import { showActionToast } from "@martins-monorepo/ui-lib";
import { createContext, useContext } from "react";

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

  return {
    topics: data,
    isLoading,
    failed: isLoadingError,
    retry: () => void reportFailure("Couldn’t load the course", topics.utils.refetch()),
    writeLesson,
    deleteLesson(topicId: TopicId) {
      change("Couldn’t delete the lesson", topicId, (topic) => {
        topic.lesson = "unwritten";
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
    setDestination(destination: TopicId | null) {
      const changed = data.filter((topic) => topic.destination !== (topic.id === destination));
      if (changed.length === 0) {
        return;
      }
      const transaction = topics.update(
        changed.map(({ id }) => id),
        (drafts) => {
          for (const draft of drafts) {
            draft.destination = draft.id === destination;
          }
        },
      );
      void reportFailure("Couldn’t save the destination", transaction.when("settled"));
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
        topic.destination = false;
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
