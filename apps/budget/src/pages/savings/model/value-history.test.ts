import { expect, test } from "vitest";

import {
  AssetDepositSchema,
  AssetSchema,
  AssetValueSchema,
  CategorySchema,
  IsoDateSchema,
  TransactionSchema,
} from "../../../entities/budget/index.ts";
import { depositsMade } from "./deposits-made.ts";
import { createPriceLevel } from "./prices.ts";
import { valueHistory } from "./value-history.ts";

const today = IsoDateSchema.parse("2026-01-01");

const savings = CategorySchema.parse({
  id: "savings",
  name: "Månedsopsparing",
  parent: "Opsparing",
  type: "saving",
  horizon: "1m",
  budgets: { martin: 100, vibeke: 0 },
  sheetOrder: 0,
});

const linked = AssetSchema.parse({
  id: "stocks",
  name: "Aktier",
  owner: "martin",
  expectedReturn: 0.07,
  deposit: { kind: "category", categoryId: "savings" },
  taxRate: 0.25,
});
const unlinked = AssetSchema.parse({
  ...linked,
  deposit: { kind: "fixed", monthlyAmount: 100 },
});

const value = (date: string, amount: number) =>
  AssetValueSchema.parse({ id: date, assetId: "stocks", date, value: amount });

const deposit = (date: string, amount: number, assetId = "stocks") =>
  AssetDepositSchema.parse({ id: `${assetId}-${date}`, assetId, date, amount });

const paid = (date: string, shares: Record<string, number>, categoryId = "savings") =>
  TransactionSchema.parse({
    id: `${date}-${categoryId}`,
    date,
    description: "Til opsparing",
    amount: 0,
    categoryId,
    accountId: "a",
    counterpartAccountId: null,
    shares,
  });

const historyOf = (overrides: Partial<Parameters<typeof valueHistory>[0]>) =>
  valueHistory({
    asset: unlinked,
    values: [value("2025-01-01", 1000), value("2026-01-01", 2000)],
    deposits: [],
    today,
    prices: undefined,
    ...overrides,
  });

test("deposits are the entered ones plus the owner's part of the linked category's transactions", () => {
  const sources = {
    assetDeposits: [deposit("2025-02-01", 500), deposit("2025-02-01", 9, "other")],
    categories: [savings],
    transactions: [
      paid("2025-03-01", { martin: 300, vibeke: 70 }),
      paid("2025-12-31", { joint: 200 }),
      paid("2025-04-01", { vibeke: 50 }),
      paid("2025-06-01", { martin: 999 }, "groceries"),
    ],
  };

  expect(depositsMade({ asset: linked, ...sources })).toMatchObject([
    { kind: "entered", date: "2025-02-01", amount: 500 },
    { kind: "linked", date: "2025-03-01", amount: 300 },
    { kind: "linked", date: "2025-12-31", amount: 100 },
  ]);
  expect(depositsMade({ asset: unlinked, ...sources })).toMatchObject([{ amount: 500 }]);
});

test("a deposit counts towards the first value on or after its date, and the rest is appreciation", () => {
  const { rows, total } = historyOf({
    values: [value("2025-01-01", 1000), value("2025-07-01", 1500), value("2026-01-01", 2000)],
    deposits: [
      deposit("2025-01-01", 7),
      deposit("2025-07-01", 400),
      deposit("2025-07-02", 300),
      deposit("2025-12-01", -100),
    ],
  });

  expect(rows.map(({ change }) => change)).toEqual([
    undefined,
    { deposits: 400, appreciation: 100, tax: 25 },
    { deposits: 200, appreciation: 300, tax: 75 },
  ]);
  expect(total).toEqual({ deposits: 600, appreciation: 400, tax: 100 });
});

test("a loss counts as negative tax", () => {
  const { total } = historyOf({
    values: [value("2025-01-01", 1000), value("2026-01-01", 800)],
  });

  expect(total.tax).toBe(-50);
});

test("in present value, appreciation is after inflation while tax is on the gain in kroner", () => {
  const { total } = historyOf({
    values: [value("2022-01-01", 1000), value("2026-01-01", 1500)],
    deposits: [deposit("2022-01-02", 100)],
    prices: createPriceLevel({ history: [], inflation: 0.02 }),
  });

  expect(total.deposits).toBeCloseTo(100 * 1.02 ** 4, 1);
  expect(total.appreciation).toBeCloseTo(1500 - 1100 * 1.02 ** 4, 1);
  expect(total.tax).toBe(100);
});
