import type { TopicTitle } from "@martins-monorepo/course-format";

export function confirmation(title: TopicTitle) {
  return {
    confirmTitle: `Delete the lesson “${title}”?`,
    confirmDescription:
      "The text is gone for good, and so are the ideas on the map that only this lesson suggested. Your progress and your other lessons stay.",
    confirmLabel: "Delete lesson",
  };
}
