import { createCollection, useLiveQuery } from "@tanstack/react-db";
import { useState } from "react";

import { CheerSchema, GameViewSchema, TimestampSchema } from "./contract.ts";
import type { Cheer, Emoji, GameCode, GameView, TeamToken, Timestamp } from "./contract.ts";

const PING_INTERVAL_MS = 10_000;
const RETRY_DELAY_MS = 1000;
const CHEER_INTERVAL_MS = 200;
const RELOAD_INTERVAL_MS = 30_000;
const RELOADED_KEY = "reloaded-at";

export type LiveGame = GameView & {
  closesAt: Timestamp | null;
  stripteaseAt: Timestamp | null;
  hourglassAt: Timestamp | null;
};
type CheerListener = (emoji: Emoji, count: Cheer["count"]) => void;

const fromNow = (ms: number | null) =>
  ms === null ? null : TimestampSchema.parse(Date.now() + ms);

function reloadOutdatedPage() {
  const reloadedAt = Number(sessionStorage.getItem(RELOADED_KEY) ?? 0);
  if (Date.now() - reloadedAt > RELOAD_INTERVAL_MS) {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    window.location.reload();
  }
}

function openLiveGame(
  code: GameCode,
  token: TeamToken | null,
  onGame: (game: LiveGame) => void,
  onCheer: CheerListener,
) {
  const url = new URL(`/api/games/${code}/live`, window.location.href);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  if (token !== null) {
    url.searchParams.set("token", token);
  }
  let socket: WebSocket | null = null;
  let isAnswered = true;
  let retry: number | undefined;

  const connect = () => {
    window.clearTimeout(retry);
    socket?.close();
    const opened = new WebSocket(url);
    socket = opened;
    isAnswered = true;
    opened.addEventListener("message", ({ data }) => {
      isAnswered = true;
      if (typeof data !== "string" || data === "pong" || socket !== opened) {
        return;
      }
      const message: unknown = JSON.parse(data);
      const cheer = CheerSchema.safeParse(message);
      if (cheer.success) {
        onCheer(cheer.data.cheer, cheer.data.count);
        return;
      }
      const parsed = GameViewSchema.safeParse(message);
      if (!parsed.success) {
        reloadOutdatedPage();
        return;
      }
      const game = parsed.data;
      onGame({
        ...game,
        closesAt: fromNow(game.closesInMs),
        stripteaseAt:
          game.biddingMs === null || !game.mechanics.includes("striptease")
            ? null
            : fromNow(-game.biddingMs),
        hourglassAt: game.hourglassMs === null ? null : fromNow(-game.hourglassMs),
      });
    });
    opened.addEventListener("close", () => {
      if (socket === opened) {
        retry = window.setTimeout(connect, RETRY_DELAY_MS);
      }
    });
  };
  const reconnectWhenVisible = () => {
    if (document.visibilityState === "visible") {
      connect();
    }
  };
  const ping = window.setInterval(() => {
    if (socket?.readyState !== WebSocket.OPEN) {
      return;
    }
    if (isAnswered) {
      isAnswered = false;
      socket.send("ping");
    } else {
      connect();
    }
  }, PING_INTERVAL_MS);
  document.addEventListener("visibilitychange", reconnectWhenVisible);
  connect();

  const close = () => {
    window.clearInterval(ping);
    window.clearTimeout(retry);
    document.removeEventListener("visibilitychange", reconnectWhenVisible);
    const last = socket;
    socket = null;
    last?.close();
  };
  const cheer = () => {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send("cheer");
    }
  };
  return { close, cheer };
}

function connectToGame(code: GameCode, token: TeamToken | null) {
  const listeners = new Set<CheerListener>();
  let sendCheer: (() => void) | null = null;
  let lastCheer = 0;
  const collection = createCollection<LiveGame, GameCode>({
    id: `game:${code}:${token ?? "watching"}`,
    getKey: (game) => game.code,
    sync: {
      rowUpdateMode: "full",
      sync: ({ begin, write, commit, markReady }) => {
        let hasGame = false;
        const live = openLiveGame(
          code,
          token,
          (game) => {
            begin();
            write({ type: hasGame ? "update" : "insert", value: game });
            commit();
            hasGame = true;
            markReady();
          },
          (emoji, count) => {
            for (const listener of listeners) {
              listener(emoji, count);
            }
          },
        );
        sendCheer = live.cheer;
        return live.close;
      },
    },
  });
  return {
    collection,
    cheer: () => {
      const now = Date.now();
      if (now - lastCheer >= CHEER_INTERVAL_MS) {
        lastCheer = now;
        sendCheer?.();
      }
    },
    onCheer: (listener: CheerListener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type GameConnection = ReturnType<typeof connectToGame>;

export function useLiveGame(code: GameCode, token: TeamToken | null) {
  const [connection] = useState(() => connectToGame(code, token));
  const { data } = useLiveQuery((query) => query.from({ game: connection.collection }));
  return { game: data[0] ?? null, connection };
}
