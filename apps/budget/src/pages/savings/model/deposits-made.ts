import { amountInScope, flowSign, monthlyDeposit } from "../../../entities/budget/index.ts";
import type { Asset, AssetDeposit, Category, Transaction } from "../../../entities/budget/index.ts";

export function depositsMade({
  asset,
  assetDeposits,
  categories,
  transactions,
}: {
  asset: Asset;
  assetDeposits: readonly AssetDeposit[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
}) {
  const entered = assetDeposits
    .filter(({ assetId }) => assetId === asset.id)
    .map((assetDeposit) => ({
      kind: "entered" as const,
      id: assetDeposit.id,
      date: assetDeposit.date,
      amount: assetDeposit.amount,
      assetDeposit,
    }));
  const monthly = monthlyDeposit(asset, categories);
  if (monthly.kind !== "category") {
    return entered.toSorted((a, b) => a.date.localeCompare(b.date));
  }
  const { category } = monthly;
  const scope = asset.owner === "joint" ? "all" : asset.owner;
  const linked = transactions
    .filter(({ categoryId }) => categoryId === category.id)
    .map((transaction) => ({
      kind: "linked" as const,
      id: transaction.id,
      date: transaction.date,
      amount: (amountInScope(transaction, scope) ?? 0) * flowSign(category.type),
      category,
    }))
    .filter(({ amount }) => amount !== 0);
  return [...entered, ...linked].toSorted((a, b) => a.date.localeCompare(b.date));
}

export type DepositMade = ReturnType<typeof depositsMade>[number];
