import { taxRateOf } from "../../../entities/budget/index.ts";
import type { Asset, AssetValue, IsoDate } from "../../../entities/budget/index.ts";
import type { DepositMade } from "./deposits-made.ts";
import { presentValue } from "./prices.ts";
import type { PriceLevel } from "./prices.ts";

const sumOf = (amounts: readonly number[]) => amounts.reduce((sum, amount) => sum + amount, 0);

export function valueHistory({
  asset,
  values,
  deposits,
  prices,
  today,
}: {
  asset: Asset;
  values: readonly AssetValue[];
  deposits: readonly Pick<DepositMade, "date" | "amount">[];
  today: IsoDate;
  prices: PriceLevel | undefined;
}) {
  const sorted = values.toSorted((a, b) => a.date.localeCompare(b.date));
  const shownAt = (amount: number, date: IsoDate) => presentValue({ amount, date, today, prices });
  const rows = sorted.map((assetValue, index) => {
    const { date, value } = assetValue;
    const shown = shownAt(value, date);
    const previous = sorted[index - 1];
    if (previous === undefined) {
      return { assetValue, shown, change: undefined };
    }
    const made = deposits.filter((deposit) => deposit.date > previous.date && deposit.date <= date);
    const shownDeposits = sumOf(made.map((deposit) => shownAt(deposit.amount, deposit.date)));
    const gain = value - previous.value - sumOf(made.map(({ amount }) => amount));
    return {
      assetValue,
      shown,
      change: {
        deposits: shownDeposits,
        appreciation: shown - shownAt(previous.value, previous.date) - shownDeposits,
        tax: shownAt(gain * taxRateOf(asset), date),
      },
    };
  });
  const total = (part: "deposits" | "appreciation" | "tax") =>
    sumOf(rows.map(({ change }) => change?.[part] ?? 0));
  return {
    rows,
    total: {
      deposits: total("deposits"),
      appreciation: total("appreciation"),
      tax: total("tax"),
    },
  };
}
