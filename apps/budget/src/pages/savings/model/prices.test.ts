import { expect, test } from "vitest";

import { IsoDateSchema } from "../../../entities/budget/index.ts";
import { PriceIndexSchema } from "../../../shared/api/index.ts";
import { createPriceLevel, presentValue } from "./prices.ts";

const date = (text: string) => IsoDateSchema.parse(text);

const prices = createPriceLevel({
  history: [
    { month: "2022M01", index: 100 },
    { month: "2022M03", index: 110 },
  ].map((row) => PriceIndexSchema.parse(row)),
  inflation: 0.02,
});

test("imported months are used as they are, and in between on a straight line", () => {
  expect(prices(date("2022-01-15"))).toBe(100);
  expect(prices(date("2022-03-15"))).toBe(110);
  expect(prices(date("2022-02-14"))).toBeCloseTo(105, 0);
});

test("outside the imported months prices follow the expected inflation", () => {
  expect(prices(date("2026-03-15"))).toBeCloseTo(110 * 1.02 ** 4, 6);
  expect(prices(date("2018-01-15"))).toBeCloseTo(100 / 1.02 ** 4, 6);
});

test("present value is what an amount buys today, or the amount itself when nominal", () => {
  const then = { amount: 1000, date: date("2022-01-15"), today: date("2022-03-15") };
  expect(presentValue({ ...then, prices })).toBeCloseTo(1100, 6);
  expect(presentValue({ ...then, prices: undefined })).toBe(1000);
});
