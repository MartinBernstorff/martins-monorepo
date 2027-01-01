import { DepositSchema, TaxRateSchema } from "./schemas.ts";
import type { Asset, Category, Deposit } from "./schemas.ts";

const NO_DEPOSIT = DepositSchema.parse({ kind: "fixed", monthlyAmount: 0 });

export function depositOf(asset: Pick<Asset, "deposit">): Deposit {
  return asset.deposit ?? NO_DEPOSIT;
}

const UNTAXED = TaxRateSchema.parse(0);

export function taxRateOf(asset: Pick<Asset, "taxRate">) {
  return asset.taxRate ?? UNTAXED;
}

export type MonthlyDeposit =
  | { kind: "fixed"; amount: number }
  | { kind: "category"; amount: number; category: Category }
  | { kind: "missing-category"; amount: 0 };

export function monthlyDeposit(
  asset: Pick<Asset, "deposit" | "owner">,
  categories: readonly Category[],
): MonthlyDeposit {
  const deposit = depositOf(asset);
  if (deposit.kind === "fixed") {
    return { kind: "fixed", amount: deposit.monthlyAmount };
  }
  const category = categories.find(({ id }) => id === deposit.categoryId);
  if (category === undefined) {
    return { kind: "missing-category", amount: 0 };
  }
  const { martin, vibeke } = category.budgets;
  const budget = { martin, vibeke, joint: martin + vibeke }[asset.owner];
  return { kind: "category", amount: category.archived ? 0 : budget, category };
}
