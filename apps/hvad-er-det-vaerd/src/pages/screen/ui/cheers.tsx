import { useEffect, useState } from "react";

import type { Emoji, GameConnection } from "../../../shared/api/index.ts";

const FLIGHT_MS = 2600;
const BURST_MS = 700;
const MAX_FLYING = 400;

type FlyingEmoji = { id: number; emoji: Emoji; left: number; tilt: number; delay: number };

export function Cheers({ connection }: { connection: GameConnection }) {
  const [flying, setFlying] = useState<readonly FlyingEmoji[]>([]);
  useEffect(() => {
    let nextId = 0;
    return connection.onCheer((emoji, count) => {
      const burst = Array.from({ length: count }, () => {
        nextId += 1;
        return {
          id: nextId,
          emoji,
          left: Math.random() * 96,
          tilt: Math.random() * 60 - 30,
          delay: count === 1 ? 0 : Math.random() * BURST_MS,
        };
      });
      const ids = new Set(burst.map(({ id }) => id));
      setFlying((current) => [...current, ...burst].slice(-MAX_FLYING));
      window.setTimeout(() => {
        setFlying((current) => current.filter(({ id }) => !ids.has(id)));
      }, FLIGHT_MS + BURST_MS);
    });
  }, [connection]);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {flying.map(({ id, emoji, left, tilt, delay }) => (
        <span
          key={id}
          className="fly-up absolute -bottom-[8cqw] text-[5cqw] leading-none"
          style={{ left: `${left}%`, rotate: `${tilt}deg`, animationDelay: `${delay}ms` }}
        >
          {emoji}
        </span>
      ))}
    </div>
  );
}
