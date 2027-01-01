import { toSnoozedUntil } from "@martins-monorepo/modo-model";
import type { SnoozedUntil } from "@martins-monorepo/modo-model";
import { GB } from "chrono-node/en";

const MORNING_HOUR = 8;
const NOON_HOUR = 12;
const LONGEST_TIMER_MS = 2_147_483_647;

const displayFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const displayFormatWithYear = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

const pad = (value: number) => String(value).padStart(2, "0");

const isAt = (date: Date, hour: number, minute: number) =>
  date.getHours() === hour && date.getMinutes() === minute;

export function parseSnoozeText(text: string, now: Date): SnoozedUntil | null {
  const [result] = GB.parse(text, now, { forwardDate: true });
  if (result === undefined) {
    return null;
  }
  const date = result.start.date();
  const isGuessedTime =
    !result.start.isCertain("hour") &&
    (isAt(date, NOON_HOUR, 0) || isAt(date, now.getHours(), now.getMinutes()));
  if (isGuessedTime) {
    date.setHours(MORNING_HOUR, 0, 0, 0);
  } else {
    date.setSeconds(0, 0);
  }
  return toSnoozedUntil(date);
}

export function tomorrowMorning(now: Date): SnoozedUntil {
  return toSnoozedUntil(
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, MORNING_HOUR),
  );
}

export function snoozeText(until: SnoozedUntil) {
  const date = new Date(until);
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatSnooze(until: SnoozedUntil, now: Date) {
  const date = new Date(until);
  const format = date.getFullYear() === now.getFullYear() ? displayFormat : displayFormatWithYear;
  return format.format(date);
}

export function delayUntilNext(times: readonly (SnoozedUntil | null)[], now: Date) {
  const delays = times
    .map((time) => (time === null ? 0 : Date.parse(time) - now.getTime()))
    .filter((delay) => delay > 0);
  return delays.length === 0 ? null : Math.min(LONGEST_TIMER_MS, ...delays);
}
