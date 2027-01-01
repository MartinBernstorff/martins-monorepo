import type { IsoDate } from "../../../entities/budget/index.ts";
import type { PriceIndex, PriceMonth } from "../../../shared/api/index.ts";

const YEAR_MS = 365.25 * 86_400_000;
const MID_MONTH = 15;

export type PriceLevel = (date: IsoDate) => number;

const midMonth = (month: PriceMonth) =>
  Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, MID_MONTH);

export function createPriceLevel({
  history,
  inflation,
}: {
  history: readonly PriceIndex[];
  inflation: number;
}): PriceLevel {
  const points = history
    .map(({ month, index }) => ({ time: midMonth(month), index: Number(index) }))
    .toSorted((a, b) => a.time - b.time);
  const assumedFrom = (point: { time: number; index: number }, time: number) =>
    point.index * (1 + inflation) ** ((time - point.time) / YEAR_MS);
  return (date) => {
    const time = Date.parse(date);
    const before = points.findLast((point) => point.time <= time);
    const after = points.find((point) => point.time > time);
    if (before === undefined || after === undefined) {
      return assumedFrom(before ?? after ?? { time: 0, index: 1 }, time);
    }
    const progress = (time - before.time) / (after.time - before.time);
    return before.index + (after.index - before.index) * progress;
  };
}

export function presentValue({
  amount,
  date,
  today,
  prices,
}: {
  amount: number;
  date: IsoDate;
  today: IsoDate;
  prices: PriceLevel | undefined;
}) {
  return prices === undefined ? amount : (amount * prices(today)) / prices(date);
}
