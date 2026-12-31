import { QueryClient } from "@tanstack/query-core";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection } from "@tanstack/react-db";
import { createContext, useContext } from "react";

import type { HostPassword } from "../lib/storage.ts";
import { createHostApi } from "./client.ts";
import type { GameCode, QuizChange, QuizId, QuizTitle } from "./contract.ts";

const REFRESH_INTERVAL_MS = 3000;

export function createHostData(password: HostPassword) {
  const api = createHostApi(password);
  const queryClient = new QueryClient();
  const quizzes = createCollection(
    queryCollectionOptions({
      id: "quizzes",
      queryKey: ["quizzes"],
      queryFn: api.quizzes,
      queryClient,
      getKey: (quiz) => quiz.id,
      refetchInterval: REFRESH_INTERVAL_MS,
      onDelete: async ({ transaction }) => {
        await Promise.all(transaction.mutations.map(({ original }) => api.deleteQuiz(original.id)));
      },
    }),
  );
  const games = createCollection(
    queryCollectionOptions({
      id: "games",
      queryKey: ["games"],
      queryFn: api.games,
      queryClient,
      getKey: (game) => game.code,
      refetchInterval: REFRESH_INTERVAL_MS,
    }),
  );
  return {
    api,
    quizzes,
    games,
    presenterNotes: (code: GameCode) =>
      createCollection(
        queryCollectionOptions({
          id: `notes:${code}`,
          queryKey: ["notes", code],
          queryFn: () => api.presenterNotes(code),
          queryClient,
          getKey: (note) => note.itemNumber,
        }),
      ),
    createQuiz: async (title: QuizTitle) => {
      const quiz = await api.createQuiz(title);
      await quizzes.utils.refetch();
      return quiz;
    },
    changeQuiz: async (id: QuizId, change: QuizChange) => {
      const quiz = await api.changeQuiz(id, change);
      await quizzes.utils.refetch();
      return quiz;
    },
    importListing: async (id: QuizId, url: string) => {
      const quiz = await api.importListing(id, url);
      await quizzes.utils.refetch();
      return quiz;
    },
  };
}
export type HostData = ReturnType<typeof createHostData>;

export const HostDataContext = createContext<HostData | null>(null);

export function useHostData() {
  const data = useContext(HostDataContext);
  if (data === null) {
    throw new Error("useHostData needs a HostDataContext");
  }
  return data;
}
