import { expect, test } from "vitest";

import {
  AssetSchema,
  AssetValueSchema,
  CategorySchema,
  IsoDateSchema,
} from "../../../entities/budget/index.ts";
import { categoriesCountedTwice } from "./shared-deposits.ts";
import { createPriceLevel } from "./prices.ts";
import { addMonths, forecastSavings, valueAt } from "./forecast.ts";

const date = (text: string) => IsoDateSchema.parse(text);

const asset = (id: string, owner: string, expectedReturn: number) =>
  AssetSchema.parse({ id, name: id, owner, expectedReturn });

const recorded = (assetId: string, on: string, value: number) =>
  AssetValueSchema.parse({ id: `${assetId}-${on}`, assetId, date: on, value });

const stocks = asset("stocks", "martin", 0.1);
const stockValues = [recorded("stocks", "2026-01-01", 200), recorded("stocks", "2025-01-01", 100)];

const stocksAt = (on: string) =>
  valueAt({ values: stockValues, expectedReturn: stocks.expectedReturn, date: date(on) });

test("an asset has no value before its first recorded one", () => {
  expect(stocksAt("2024-12-31")).toBeUndefined();
});

test("between recorded values an asset moves in a straight line, whatever its return", () => {
  expect(stocksAt("2025-01-01")).toBe(100);
  expect(stocksAt("2025-07-02")).toBeCloseTo(150, 0);
});

test("after the last recorded value an asset compounds at its expected return", () => {
  expect(stocksAt("2026-01-01")).toBe(200);
  expect(stocksAt("2030-01-01")).toBeCloseTo(200 * 1.1 ** 4, 6);
});

test("a negative return shrinks the asset without going below zero", () => {
  const car = asset("car", "joint", -0.5);
  const values = [recorded("car", "2026-01-01", 1600)];
  expect(
    valueAt({ values, expectedReturn: car.expectedReturn, date: date("2030-01-01") }),
  ).toBeCloseTo(100, 6);
});

test("adding months keeps to the end of shorter months", () => {
  expect(addMonths(date("2026-01-31"), 1)).toBe("2026-02-28");
  expect(addMonths(date("2024-02-29"), 12)).toBe("2025-02-28");
  expect(addMonths(date("2026-11-15"), 2)).toBe("2027-01-15");
});

test("a person's savings are their own assets plus half of joint ones", () => {
  const assets = [stocks, asset("home", "joint", 0), asset("hers", "vibeke", 0)];
  const values = [
    ...stockValues,
    recorded("home", "2026-01-01", 1000),
    recorded("hers", "2026-01-01", 30),
  ];
  const nowIn = (scope: "martin" | "vibeke" | "all") =>
    forecastSavings({
      assets,
      values,
      categories: [],
      scope,
      today: date("2026-01-01"),
      years: 5,
      inflation: 0,
      prices: undefined,
    }).total.now;

  expect(nowIn("martin")).toBe(700);
  expect(nowIn("vibeke")).toBe(530);
  expect(nowIn("all")).toBe(1230);
});

test("the timeline includes every recorded date, today and the end", () => {
  const { dates, end } = forecastSavings({
    assets: [stocks],
    values: [...stockValues, recorded("stocks", "2025-03-17", 120)],
    categories: [],
    scope: "all",
    today: date("2026-02-10"),
    years: 30,
    inflation: 0,
    prices: undefined,
  });

  expect(end).toBe("2056-02-10");
  expect(dates).toEqual(expect.arrayContaining(["2025-01-01", "2025-03-17", "2026-02-10", end]));
  expect(dates).toEqual([...new Set(dates)].toSorted());
});

const grown = (value: number, expectedReturn: number, monthlyToday: number, inflation = 0) =>
  valueAt({
    values: [recorded("x", "2026-01-01", value)],
    expectedReturn: asset("x", "martin", expectedReturn).expectedReturn,
    deposits: { monthlyToday, inflation, today: date("2026-01-01") },
    date: date("2030-01-01"),
  });

test("monthly deposits add up, and earn the expected return from the month they are made", () => {
  let balance = 1000;
  for (let month = 0; month < 48; month += 1) {
    balance = balance * 1.07 ** (1 / 12) + 100;
  }
  expect(grown(1000, 0, 100)).toBeCloseTo(1000 + 48 * 100, 6);
  expect(grown(1000, 0.07, 100)).toBeCloseTo(balance, 6);
});

test("a loan that is paid off, or savings that run out, stay at zero", () => {
  expect(grown(-1000, 0.04, 100)).toBe(0);
  expect(grown(1000, 0.04, -100)).toBe(0);
  expect(grown(0, 0, 100)).toBe(4800);
});

const savings = CategorySchema.parse({
  id: "savings",
  name: "Månedsopsparing",
  parent: "Opsparing",
  type: "saving",
  horizon: "1m",
  budgets: { martin: 4000, vibeke: 3000 },
  sheetOrder: 0,
});

const linkedTo = (owner: string, id = owner) =>
  AssetSchema.parse({
    ...asset(id, owner, 0),
    deposit: { kind: "category", categoryId: "savings" },
  });

test.each([
  ["martin", 4000],
  ["vibeke", 3000],
  ["joint", 7000],
])("an asset owned by %s gets their part of the linked budget: %d", (owner, expected) => {
  const depositWith = (categories: (typeof savings)[]) =>
    forecastSavings({
      assets: [linkedTo(owner)],
      values: [],
      categories,
      scope: "all",
      today: date("2026-01-01"),
      years: 5,
      inflation: 0,
      prices: undefined,
    }).total.deposit;

  expect(depositWith([savings])).toBe(expected);
  expect(depositWith([{ ...savings, archived: true }])).toBe(0);
  expect(depositWith([])).toBe(0);
});

test("a budget is counted twice only when linked assets draw on the same person's part", () => {
  expect(categoriesCountedTwice([linkedTo("martin"), linkedTo("vibeke")])).toEqual([]);
  expect(
    categoriesCountedTwice([linkedTo("martin"), linkedTo("martin", "b")])[0]?.assets,
  ).toHaveLength(2);
  expect(categoriesCountedTwice([linkedTo("martin"), linkedTo("joint")])[0]?.assets).toHaveLength(
    2,
  );
});

test("present value discounts the future, lifts the past and leaves today alone", () => {
  const { dates, rows, total } = forecastSavings({
    assets: [asset("cash", "martin", 0.02)],
    values: [recorded("cash", "2022-01-01", 1000), recorded("cash", "2026-01-01", 1000)],
    categories: [],
    scope: "all",
    today: date("2026-01-01"),
    years: 10,
    inflation: 0.02,
    prices: createPriceLevel({ history: [], inflation: 0.02 }),
  });

  expect(dates[0]).toBe("2022-01-01");
  expect(rows[0]?.points[0]).toBeCloseTo(1000 * 1.02 ** 4, 6);
  expect(total.now).toBe(1000);
  expect(total.later).toBeCloseTo(1000, 6);
});

test.each([0.07, 0.03])("deposits rise with inflation while earning a return of %d", (rate) => {
  let balance = 1000;
  let deposit = 100;
  for (let month = 0; month < 48; month += 1) {
    deposit *= 1.03 ** (1 / 12);
    balance = balance * (1 + rate) ** (1 / 12) + deposit;
  }
  expect(grown(1000, rate, 100, 0.03)).toBeCloseTo(balance, 6);
});

const depositedSince2022 = (today: string) =>
  valueAt({
    values: [recorded("x", "2022-01-01", 0)],
    expectedReturn: asset("x", "martin", 0).expectedReturn,
    deposits: { monthlyToday: 100, inflation: 0.03, today: date(today) },
    date: date("2026-01-01"),
  });

test("the deposit is the entered amount today, and was lower when the last value was recorded", () => {
  const enteredAtTheStart = Number(depositedSince2022("2022-01-01"));

  expect(depositedSince2022("2026-01-01")).toBeCloseTo(enteredAtTheStart / 1.03 ** 4, 6);
});
