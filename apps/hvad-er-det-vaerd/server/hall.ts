import { Hono } from "hono";
import { z } from "zod";

import {
  EmojiSchema,
  BidSchema,
  GameCodeSchema,
  HostCommandSchema,
  ImageIdSchema,
  NewTeamSchema,
  PlaySchema,
  QuizChangeSchema,
  QuizIdSchema,
  QuizTitleSchema,
  SearchQuerySchema,
  TeamIdSchema,
  TeamTokenSchema,
  TimestampSchema,
} from "../src/shared/api/contract.ts";
import type { GameCode, TeamId } from "../src/shared/api/contract.ts";
import { listingUrl, searchDba } from "./dba.ts";
import { emojisForTap } from "./cheers.ts";
import { UserError } from "./errors.ts";
import {
  addTeam,
  applyHostCommand,
  closeIfExpired,
  newGame,
  placeBid,
  playToken,
  randomCode,
  removeTeam,
  viewGame,
} from "./game.ts";
import type { Game } from "./game.ts";
import { createMcp } from "./mcp.ts";
import { createQuizDesk } from "./quiz-desk.ts";
import { createStore } from "./store.ts";
import type { Store } from "./store.ts";

export type Env = { HALL: DurableObjectNamespace; HOST_PASSWORD?: string };

const AttachmentSchema = z.object({
  teamId: TeamIdSchema.nullable(),
  emoji: EmojiSchema.nullable().default(null),
});

const currentTime = () => TimestampSchema.parse(Date.now());

function sha256(text: string) {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
}

async function isHost(authorization: string | undefined, password: string | undefined) {
  if (password === undefined || password === "" || authorization === undefined) {
    return false;
  }
  return crypto.subtle.timingSafeEqual(
    await sha256(authorization),
    await sha256(`Bearer ${password}`),
  );
}

const MIN_CHEER_INTERVAL_MS = 100;
const CHEER_CHAIN_MS = 1000;

export class Hall implements DurableObject {
  readonly #state: DurableObjectState;
  readonly #store: Store;
  readonly #app: Hono;
  readonly #cheers = new Map<TeamId, { at: number; chain: number }>();

  constructor(state: DurableObjectState, env: Env) {
    this.#state = state;
    this.#store = createStore(state.storage.sql);
    this.#app = this.#routes(env);
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  fetch(request: Request) {
    return this.#app.fetch(request);
  }

  async alarm() {
    for (const game of this.#store.games()) {
      const closed = closeIfExpired(game, currentTime());
      if (closed !== game) {
        this.#publish(closed);
      }
    }
    await this.#scheduleAlarm();
  }

  webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    const { teamId, emoji } = AttachmentSchema.parse(socket.deserializeAttachment());
    const [code] = this.#state.getTags(socket);
    const now = Date.now();
    if (message !== "cheer" || teamId === null || emoji === null || code === undefined) {
      return;
    }
    const last = this.#cheers.get(teamId) ?? { at: 0, chain: 0 };
    if (now - last.at < MIN_CHEER_INTERVAL_MS) {
      return;
    }
    const chain = now - last.at <= CHEER_CHAIN_MS ? last.chain + 1 : 1;
    this.#cheers.set(teamId, { at: now, chain });
    const count = emojisForTap(chain);
    for (const watcher of this.#state.getWebSockets(code)) {
      if (AttachmentSchema.parse(watcher.deserializeAttachment()).teamId === null) {
        try {
          watcher.send(JSON.stringify({ cheer: emoji, count }));
        } catch {
          watcher.close();
        }
      }
    }
  }

  webSocketClose(socket: WebSocket) {
    socket.close();
  }

  #game(code: GameCode) {
    return closeIfExpired(this.#store.game(code), currentTime());
  }

  #publish(game: Game) {
    this.#store.saveGame(game);
    for (const socket of this.#state.getWebSockets(game.code)) {
      const { teamId } = AttachmentSchema.parse(socket.deserializeAttachment());
      try {
        socket.send(JSON.stringify(viewGame(game, teamId, currentTime())));
      } catch {
        socket.close();
      }
    }
  }

  async #scheduleAlarm() {
    const deadlines = this.#store.games().flatMap(({ closesAt }) => closesAt ?? []);
    if (deadlines.length > 0) {
      await this.#state.storage.setAlarm(Math.min(...deadlines));
    }
  }

  #connect(code: GameCode, token: string | undefined) {
    const game = this.#game(code);
    const parsedToken = TeamTokenSchema.safeParse(token);
    const team = game.teams.find((other) => other.token === parsedToken.data);
    const pair = new WebSocketPair();
    this.#state.acceptWebSocket(pair[1], [code]);
    pair[1].serializeAttachment({ teamId: team?.id ?? null, emoji: team?.emoji ?? null });
    pair[1].send(JSON.stringify(viewGame(game, team?.id ?? null, currentTime())));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  #routes(env: Env) {
    const app = new Hono();
    const store = this.#store;
    const desk = createQuizDesk(store);
    const mcp = createMcp(desk);

    app.onError((error, context) => {
      if (error instanceof UserError) {
        return context.json({ message: error.message }, error.status);
      }
      if (error instanceof z.ZodError) {
        return context.json({ message: error.issues[0]?.message ?? "Ugyldige data." }, 400);
      }
      console.error(error);
      return context.json({ message: "Noget gik galt. Prøv igen." }, 500);
    });

    for (const path of ["/api/host/*", "/mcp"]) {
      app.use(path, async (context, next) => {
        if (!(await isHost(context.req.header("Authorization"), env.HOST_PASSWORD))) {
          return context.json({ message: "Forkert kodeord." }, 401);
        }
        return next();
      });
    }

    app.post("/mcp", async (context) => {
      const reply = await mcp(await context.req.json());
      return reply === null ? context.body(null, 202) : context.json(reply);
    });
    app.all("/mcp", (context) => context.body(null, 405));

    app.get("/api/host/quizzes", (context) => context.json(desk.list()));
    app.post("/api/host/quizzes", async (context) => {
      const { title } = z.object({ title: QuizTitleSchema }).parse(await context.req.json());
      return context.json(desk.create(title));
    });
    app.delete("/api/host/quizzes/:id", (context) => {
      desk.delete(QuizIdSchema.parse(context.req.param("id")));
      return context.json({});
    });
    app.post("/api/host/quizzes/:id/changes", async (context) => {
      const id = QuizIdSchema.parse(context.req.param("id"));
      return context.json(desk.change(id, QuizChangeSchema.parse(await context.req.json())));
    });
    app.post("/api/host/quizzes/:id/imports", async (context) => {
      const id = QuizIdSchema.parse(context.req.param("id"));
      const { url } = z.object({ url: z.string() }).parse(await context.req.json());
      return context.json(await desk.importListing(id, listingUrl(url)));
    });
    app.get("/api/host/search", async (context) =>
      context.json(await searchDba(SearchQuerySchema.parse(context.req.query("q")))),
    );
    app.post("/api/host/images", async (context) =>
      context.json(
        store.saveImage(context.req.header("Content-Type") ?? "", await context.req.arrayBuffer()),
      ),
    );
    app.get("/api/host/games", (context) =>
      context.json(
        store.games().map((game) => ({
          code: game.code,
          quizTitle: game.quizTitle,
          phase: game.phase,
          teamCount: game.teams.length,
          createdAt: game.createdAt,
        })),
      ),
    );
    app.post("/api/host/games", async (context) => {
      const { quizId } = z.object({ quizId: QuizIdSchema }).parse(await context.req.json());
      let code = randomCode();
      while (store.findGame(code) !== null) {
        code = randomCode();
      }
      store.saveGame(newGame(store.quiz(quizId), code, currentTime()));
      return context.json({ code });
    });
    app.get("/api/host/games/:code/notes", (context) => {
      const { items } = this.#game(GameCodeSchema.parse(context.req.param("code")));
      return context.json(
        items.map(({ description }, index) => ({ itemNumber: index + 1, description })),
      );
    });
    app.post("/api/host/games/:code/commands", async (context) => {
      const command = HostCommandSchema.parse(await context.req.json());
      const game = this.#game(GameCodeSchema.parse(context.req.param("code")));
      this.#publish(applyHostCommand(game, command, currentTime()));
      await this.#scheduleAlarm();
      return context.json({});
    });
    app.delete("/api/host/games/:code/teams/:teamId", (context) => {
      const game = this.#game(GameCodeSchema.parse(context.req.param("code")));
      this.#publish(removeTeam(game, TeamIdSchema.parse(context.req.param("teamId"))));
      return context.json({});
    });

    app.get("/api/images/:id", (context) => {
      const { type, bytes } = store.image(ImageIdSchema.parse(context.req.param("id")));
      return context.body(bytes, 200, {
        "Content-Type": type,
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      });
    });
    app.get("/api/games/:code", (context) => {
      const { code } = this.#game(GameCodeSchema.parse(context.req.param("code")));
      return context.json({ code });
    });
    app.get("/api/games/:code/live", (context) => {
      if (context.req.header("Upgrade") !== "websocket") {
        throw new UserError("Kræver en WebSocket.", 426);
      }
      return this.#connect(
        GameCodeSchema.parse(context.req.param("code")),
        context.req.query("token"),
      );
    });
    app.post("/api/games/:code/teams", async (context) => {
      const newTeam = NewTeamSchema.parse(await context.req.json());
      const { game, team } = addTeam(
        this.#game(GameCodeSchema.parse(context.req.param("code"))),
        newTeam,
      );
      this.#publish(game);
      return context.json({ teamId: team.id, token: team.token });
    });
    app.post("/api/games/:code/bids", async (context) => {
      const bid = BidSchema.parse(await context.req.json());
      const game = this.#game(GameCodeSchema.parse(context.req.param("code")));
      this.#publish(placeBid(game, bid, currentTime()));
      return context.json({});
    });
    app.post("/api/games/:code/plays", async (context) => {
      const play = PlaySchema.parse(await context.req.json());
      const game = this.#game(GameCodeSchema.parse(context.req.param("code")));
      this.#publish(playToken(game, play));
      return context.json({});
    });
    return app;
  }
}
