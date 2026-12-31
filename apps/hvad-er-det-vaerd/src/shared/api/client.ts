import { z } from "zod";

import type { HostPassword } from "../lib/storage.ts";
import {
  GameCodeSchema,
  GameSummarySchema,
  ImageIdSchema,
  PresenterNoteSchema,
  QuizSchema,
  SearchHitSchema,
  TeamSessionSchema,
} from "./contract.ts";
import type {
  Bid,
  Play,
  GameCode,
  HostCommand,
  ImageId,
  NewTeam,
  QuizChange,
  QuizId,
  QuizTitle,
  SearchQuery,
  TeamId,
} from "./contract.ts";

const ErrorSchema = z.object({ message: z.string() });
const NothingSchema = z.object({});

async function request<Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  init: RequestInit = {},
): Promise<z.infer<Schema>> {
  const response = await fetch(`/api${path}`, init);
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = ErrorSchema.safeParse(body);
    throw new Error(error.success ? error.data.message : "Ingen forbindelse. Prøv igen.");
  }
  return schema.parse(body);
}

const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const imageUrl = (id: ImageId) => `/api/images/${id}`;

export const playerApi = {
  findGame: (code: GameCode) => request(`/games/${code}`, z.object({ code: GameCodeSchema })),
  join: (code: GameCode, team: NewTeam) =>
    request(`/games/${code}/teams`, TeamSessionSchema, post(team)),
  play: (code: GameCode, play: Play) => request(`/games/${code}/plays`, NothingSchema, post(play)),
  bid: (code: GameCode, bid: Bid) => request(`/games/${code}/bids`, NothingSchema, post(bid)),
};

export function createHostApi(password: HostPassword) {
  const hostRequest = <Schema extends z.ZodType>(
    path: string,
    schema: Schema,
    init: RequestInit = {},
  ) =>
    request(`/host${path}`, schema, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${password}` },
    });
  return {
    quizzes: () => hostRequest("/quizzes", z.array(QuizSchema)),
    createQuiz: (title: QuizTitle) => hostRequest("/quizzes", QuizSchema, post({ title })),
    deleteQuiz: (id: QuizId) => hostRequest(`/quizzes/${id}`, NothingSchema, { method: "DELETE" }),
    changeQuiz: (id: QuizId, change: QuizChange) =>
      hostRequest(`/quizzes/${id}/changes`, QuizSchema, post(change)),
    importListing: (id: QuizId, url: string) =>
      hostRequest(`/quizzes/${id}/imports`, QuizSchema, post({ url })),
    search: (query: SearchQuery) =>
      hostRequest(`/search?q=${encodeURIComponent(query)}`, z.array(SearchHitSchema)),
    uploadImage: (image: Blob) =>
      hostRequest("/images", ImageIdSchema, {
        method: "POST",
        body: image,
        headers: { "Content-Type": image.type },
      }),
    games: () => hostRequest("/games", z.array(GameSummarySchema)),
    createGame: (quizId: QuizId) =>
      hostRequest("/games", z.object({ code: GameCodeSchema }), post({ quizId })),
    presenterNotes: (code: GameCode) =>
      hostRequest(`/games/${code}/notes`, z.array(PresenterNoteSchema)),
    command: (code: GameCode, command: HostCommand) =>
      hostRequest(`/games/${code}/commands`, NothingSchema, post(command)),
    removeTeam: (code: GameCode, teamId: TeamId) =>
      hostRequest(`/games/${code}/teams/${teamId}`, NothingSchema, { method: "DELETE" }),
  };
}
export type HostApi = ReturnType<typeof createHostApi>;
