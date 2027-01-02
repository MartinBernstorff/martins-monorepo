import { ChapterIndexSchema } from "@martins-monorepo/course-format";
import type { ChapterIndex, CourseId, TopicId } from "@martins-monorepo/course-format";

import type { ReadableLesson } from "../../../entities/course/index.ts";

export type LessonPlace = {
  courseId: CourseId;
  topicId: TopicId;
  chapter: ChapterIndex | undefined;
};

export type Hit = {
  key: string;
  place: LessonPlace;
  courseTitle: string;
  lessonTitle: string;
  chapterTitle: string;
  excerpt: string;
};

const RANK = { lessonTitle: 0, chapterTitle: 1, phrase: 2, words: 3 } as const;
const EXCERPT_LENGTH = 180;
const EXCERPT_LEAD = 60;

function wordsOf(query: string) {
  return query.split(/\s+/u).filter((word) => word !== "");
}

function patternOf(word: string) {
  return word.replaceAll(/[$()*+./?[\\\]^{|}]/gu, String.raw`\$&`).replaceAll(/['’]/gu, "['’]");
}

function excerptOf(passages: readonly string[], patterns: readonly RegExp[]) {
  let best = "";
  let bestCount = 0;
  for (const passage of passages) {
    const count = patterns.filter((pattern) => pattern.test(passage)).length;
    if (count > bestCount) {
      best = passage.replaceAll(/\s+/gu, " ").trim();
      bestCount = count;
    }
  }
  const positions = patterns.map((pattern) => best.search(pattern)).filter((at) => at >= 0);
  const wanted = Math.min(...positions, best.length) - EXCERPT_LEAD;
  const start = wanted <= 0 ? 0 : best.indexOf(" ", wanted) + 1;
  const end = start + EXCERPT_LENGTH;
  return `${start > 0 ? "…" : ""}${best.slice(start, end)}${end < best.length ? "…" : ""}`;
}

export function searchLessons(lessons: readonly ReadableLesson[], query: string): Hit[] {
  const sources = wordsOf(query).map((word) => patternOf(word));
  if (sources.length === 0) {
    return [];
  }
  const patterns = sources.map((source) => new RegExp(source, "iu"));
  const phrase = new RegExp(sources.join(String.raw`\s+`), "iu");
  const hasAll = (text: string) => patterns.every((pattern) => pattern.test(text));
  const hasAny = (text: string) => patterns.some((pattern) => pattern.test(text));

  const ranked = lessons.flatMap(({ courseId, topicId, courseTitle, title, chapters }) => {
    const shared = { courseTitle, lessonTitle: title };
    const key = `${courseId}/${topicId}`;
    const found = chapters.flatMap((chapter, index) => {
      const own = [chapter.title, ...chapter.passages].join("\n");
      if (!hasAny(own) || !hasAll(`${title}\n${own}`)) {
        return [];
      }
      const bodyRank = phrase.test(own) ? RANK.phrase : RANK.words;
      return [
        {
          rank: hasAll(chapter.title) ? RANK.chapterTitle : bodyRank,
          hit: {
            ...shared,
            key: `${key}/${index}`,
            place: { courseId, topicId, chapter: ChapterIndexSchema.parse(index) },
            chapterTitle: chapter.title,
            excerpt: excerptOf(chapter.passages, patterns),
          },
        },
      ];
    });
    const whole = {
      rank: RANK.lessonTitle,
      hit: {
        ...shared,
        key,
        place: { courseId, topicId, chapter: undefined },
        chapterTitle: "",
        excerpt: "",
      },
    };
    return hasAll(title) ? [whole, ...found] : found;
  });
  return ranked.toSorted((a, b) => a.rank - b.rank).map(({ hit }) => hit);
}

export function splitMatches(text: string, query: string) {
  const sources = wordsOf(query)
    .toSorted((a, b) => b.length - a.length)
    .map((word) => patternOf(word));
  if (sources.length === 0) {
    return [{ text, isMatch: false }];
  }
  return text
    .split(new RegExp(`(${sources.join("|")})`, "iu"))
    .map((part, index) => ({ text: part, isMatch: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
