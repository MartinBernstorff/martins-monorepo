import { toSnoozedUntil } from "@martins-monorepo/modo-model";
import { expect, test } from "vitest";

import { delayUntilNext, parseSnoozeText, snoozeText, tomorrowMorning } from "./snooze-time.ts";

const NEW_YEAR = new Date(2027, 0, 1, 15, 30, 20);

const parsed = (text: string) => {
  const until = parseSnoozeText(text, NEW_YEAR);
  return until === null ? null : snoozeText(until);
};

test.each([
  ["monday 9am", "2027-01-04 09:00"],
  ["+1d 8am", "2027-01-02 08:00"],
  ["+1d", "2027-01-02 08:00"],
  ["tomorrow", "2027-01-02 08:00"],
  ["friday", "2027-01-08 08:00"],
  ["tomorrow evening", "2027-01-02 20:00"],
  ["in 2 hours", "2027-01-01 17:30"],
  ["17:00", "2027-01-01 17:00"],
  ["9am", "2027-01-02 09:00"],
  ["10/2", "2027-02-10 08:00"],
  ["2027-03-04 14:00", "2027-03-04 14:00"],
  ["nonsense", null],
])("reads %j as %s", (text, expected) => {
  expect(parsed(text)).toBe(expected);
});

test("tomorrow morning is at 08:00, also at the end of a month", () => {
  expect(snoozeText(tomorrowMorning(new Date(2027, 0, 31, 23, 59)))).toBe("2027-02-01 08:00");
});

test("waits for the first time still to come, and no longer than a timer can", () => {
  const at = (minutes: number) => toSnoozedUntil(new Date(NEW_YEAR.getTime() + minutes * 60_000));
  expect(delayUntilNext([at(5), null, at(-5), at(2)], NEW_YEAR)).toBe(120_000);
  expect(delayUntilNext([at(-5), null], NEW_YEAR)).toBeNull();
  expect(delayUntilNext([at(60 * 24 * 365)], NEW_YEAR)).toBe(2_147_483_647);
});
