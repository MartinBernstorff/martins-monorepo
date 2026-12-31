import { z } from "zod";

import { ImageIdSchema, QuizSchema } from "../src/shared/api/contract.ts";
import type { GameCode, ImageId, Quiz, QuizId } from "../src/shared/api/contract.ts";
import { UserError } from "./errors.ts";
import { GameSchema } from "./game.ts";
import type { Game } from "./game.ts";

const MAX_IMAGE_BYTES = 1_900_000;
const ImageTypeSchema = z.enum(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const JsonRowSchema = z.object({ json: z.string().transform((json): unknown => JSON.parse(json)) });
const ImageRowSchema = z.object({ type: ImageTypeSchema, bytes: z.instanceof(ArrayBuffer) });

const rows = (cursor: Iterable<unknown>) =>
  Array.from(cursor, (row) => JsonRowSchema.parse(row).json);

export function createStore(sql: SqlStorage) {
  sql.exec("CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, json TEXT NOT NULL)");
  sql.exec("CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, json TEXT NOT NULL)");
  sql.exec(
    "CREATE TABLE IF NOT EXISTS images (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes BLOB NOT NULL)",
  );

  const findGame = (code: GameCode): Game | null => {
    const [row] = rows(sql.exec("SELECT json FROM games WHERE id = ?", code));
    return row === undefined ? null : GameSchema.parse(row);
  };

  return {
    quizzes: (): Quiz[] =>
      rows(sql.exec("SELECT json FROM quizzes"))
        .map((row) => QuizSchema.parse(row))
        .toSorted((a, b) => b.createdAt - a.createdAt),
    quiz: (id: QuizId): Quiz => {
      const [row] = rows(sql.exec("SELECT json FROM quizzes WHERE id = ?", id));
      if (row === undefined) {
        throw new UserError("Quizzen findes ikke.", 404);
      }
      return QuizSchema.parse(row);
    },
    saveQuiz: (quiz: Quiz): Quiz => {
      sql.exec(
        "INSERT OR REPLACE INTO quizzes (id, json) VALUES (?, ?)",
        quiz.id,
        JSON.stringify(quiz),
      );
      return quiz;
    },
    deleteQuiz: (id: QuizId) => {
      sql.exec("DELETE FROM quizzes WHERE id = ?", id);
    },
    games: (): Game[] =>
      rows(sql.exec("SELECT json FROM games"))
        .map((row) => GameSchema.parse(row))
        .toSorted((a, b) => b.createdAt - a.createdAt),
    findGame,
    game: (code: GameCode): Game => {
      const game = findGame(code);
      if (game === null) {
        throw new UserError("Der er ikke noget spil med den kode.", 404);
      }
      return game;
    },
    saveGame: (game: Game) => {
      sql.exec(
        "INSERT OR REPLACE INTO games (id, json) VALUES (?, ?)",
        game.code,
        JSON.stringify(game),
      );
    },
    saveImage: (type: string, bytes: ArrayBuffer): ImageId => {
      const parsedType = ImageTypeSchema.safeParse(type);
      if (!parsedType.success) {
        throw new UserError("Billedet skal være JPEG, PNG, WebP eller AVIF.", 415);
      }
      if (bytes.byteLength > MAX_IMAGE_BYTES) {
        throw new UserError("Billedet er for stort.", 413);
      }
      const id = ImageIdSchema.parse(crypto.randomUUID());
      sql.exec("INSERT INTO images (id, type, bytes) VALUES (?, ?, ?)", id, parsedType.data, bytes);
      return id;
    },
    image: (id: ImageId) => {
      const [row] = sql.exec("SELECT type, bytes FROM images WHERE id = ?", id);
      if (row === undefined) {
        throw new UserError("Billedet findes ikke.", 404);
      }
      return ImageRowSchema.parse(row);
    },
  };
}
export type Store = ReturnType<typeof createStore>;
