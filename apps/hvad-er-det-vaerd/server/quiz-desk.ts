import type { ListingUrl, QuizChange, QuizId, QuizTitle } from "../src/shared/api/contract.ts";
import { fetchImage, fetchListing } from "./dba.ts";
import { applyQuizChange, newQuiz } from "./quiz.ts";
import type { Store } from "./store.ts";

export function createQuizDesk(store: Store) {
  const change = (quizId: QuizId, quizChange: QuizChange) =>
    store.saveQuiz(applyQuizChange(store.quiz(quizId), quizChange));
  return {
    list: store.quizzes,
    get: store.quiz,
    delete: store.deleteQuiz,
    create: (title: QuizTitle) => store.saveQuiz(newQuiz(title)),
    change,
    importListing: async (quizId: QuizId, sourceUrl: ListingUrl) => {
      store.quiz(quizId);
      const { imageUrls, ...listing } = await fetchListing(sourceUrl);
      const downloads = await Promise.all(imageUrls.map((url) => fetchImage(url)));
      const images = downloads.flatMap((image) =>
        image === null ? [] : [store.saveImage(image.type, image.bytes)],
      );
      return change(quizId, {
        type: "add-item",
        item: { ...listing, images, video: null, sourceUrl, sideQuests: [], mechanics: [] },
      });
    },
  };
}
export type QuizDesk = ReturnType<typeof createQuizDesk>;
