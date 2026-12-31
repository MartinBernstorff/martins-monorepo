import { FactorSchema } from "./contract.ts";
import type { Factor, Timestamp } from "./contract.ts";

const STRIP_MS = 4000;
export const STRIP_COUNT = 10;
export const STRIPTEASE_MS = STRIP_MS * STRIP_COUNT;
const HOURGLASS_SECONDS = 20;

export function strippedCount(startedAt: Timestamp | null, now: Timestamp) {
  return startedAt === null
    ? STRIP_COUNT
    : Math.min(STRIP_COUNT, Math.max(0, Math.floor((now - startedAt) / STRIP_MS)));
}

export function bidWorth(
  started: { stripteaseAt: Timestamp | null; hourglassAt: Timestamp | null },
  now: Timestamp,
): Factor {
  const early = 2 * STRIP_COUNT - strippedCount(started.stripteaseAt, now);
  const lateSeconds =
    started.hourglassAt === null ? 0 : Math.max(0, Math.floor((now - started.hourglassAt) / 1000));
  const onTime = Math.max(0, HOURGLASS_SECONDS - lateSeconds);
  return FactorSchema.parse((early * onTime) / (STRIP_COUNT * HOURGLASS_SECONDS));
}
