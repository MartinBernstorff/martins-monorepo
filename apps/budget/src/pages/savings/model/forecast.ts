import { IsoDateSchema, monthlyDeposit, ownerWeight } from "../../../entities/budget/index.ts";
import type {
  AnnualReturn,
  Asset,
  AssetValue,
  Category,
  IsoDate,
  Scope,
} from "../../../entities/budget/index.ts";

import { presentValue } from "./prices.ts";
import type { PriceLevel } from "./prices.ts";

const DAY_MS = 86_400_000;
const DAYS_PER_YEAR = 365.25;
const MONTHS_PER_YEAR = 12;
const MAX_STEPS = 72;
const SAME_RATE_TOLERANCE = 1e-9;

type RecordedValue = Pick<AssetValue, "date" | "value">;

const daysBetween = (from: IsoDate, to: IsoDate) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

const sortedByDate = <Row extends RecordedValue>(values: readonly Row[]) =>
  values.toSorted((a, b) => a.date.localeCompare(b.date));

export type Deposits = {
  monthlyToday: number;
  inflation: number;
  today: IsoDate;
};

function depositsWithGrowth({
  deposits: { monthlyToday, inflation, today },
  expectedReturn,
  from,
  years,
}: {
  deposits: Deposits;
  expectedReturn: AnnualReturn;
  from: IsoDate;
  years: number;
}) {
  const yearsToToday = daysBetween(from, today) / DAYS_PER_YEAR;
  const firstMonthly = monthlyToday * (1 + inflation) ** -yearsToToday;
  const growth = (1 + expectedReturn) ** (1 / MONTHS_PER_YEAR);
  const rise = (1 + inflation) ** (1 / MONTHS_PER_YEAR);
  const months = years * MONTHS_PER_YEAR;
  const isSameRate = Math.abs(growth - rise) < SAME_RATE_TOLERANCE;
  return (
    firstMonthly *
    (isSameRate
      ? months * growth ** months
      : (rise * (growth ** months - rise ** months)) / (growth - rise))
  );
}

export function valueAt({
  values,
  expectedReturn,
  deposits,
  date,
}: {
  values: readonly RecordedValue[];
  expectedReturn: AnnualReturn;
  deposits?: Deposits;
  date: IsoDate;
}) {
  const sorted = sortedByDate(values);
  const before = sorted.findLast((recorded) => recorded.date <= date);
  if (before === undefined) {
    return;
  }
  const after = sorted.find((recorded) => recorded.date > date);
  const elapsed = daysBetween(before.date, date);
  if (after === undefined) {
    const years = elapsed / DAYS_PER_YEAR;
    const grown =
      before.value * (1 + expectedReturn) ** years +
      (deposits === undefined
        ? 0
        : depositsWithGrowth({ deposits, expectedReturn, from: before.date, years }));
    const hasCrossedZero = Math.sign(grown) === -Math.sign(before.value);
    return hasCrossedZero ? 0 : grown;
  }
  return (
    before.value + (after.value - before.value) * (elapsed / daysBetween(before.date, after.date))
  );
}

export function addMonths(date: IsoDate, months: number) {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const lastDayOfMonth = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return IsoDateSchema.parse(
    new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDayOfMonth)))
      .toISOString()
      .slice(0, 10),
  );
}

function timelineDates({
  recorded,
  today,
  end,
}: {
  recorded: readonly IsoDate[];
  today: IsoDate;
  end: IsoDate;
}) {
  const start = [today, ...recorded].toSorted()[0] ?? today;
  const months = Math.ceil((daysBetween(start, end) / DAYS_PER_YEAR) * MONTHS_PER_YEAR);
  const stepMonths = Math.ceil(months / MAX_STEPS);
  const steps = Array.from({ length: Math.ceil(months / stepMonths) }, (_, index) =>
    addMonths(start, index * stepMonths),
  );
  return [...new Set([...steps, ...recorded, today, end])].filter((date) => date <= end).toSorted();
}

const sum = (amounts: readonly (number | undefined)[]) =>
  amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);

export function forecastSavings({
  assets,
  values,
  categories,
  scope,
  today,
  years,
  inflation,
  prices,
}: {
  assets: readonly Asset[];
  values: readonly AssetValue[];
  categories: readonly Category[];
  scope: Scope;
  today: IsoDate;
  years: number;
  inflation: number;
  prices: PriceLevel | undefined;
}) {
  const end = addMonths(today, years * MONTHS_PER_YEAR);
  const owned = assets.flatMap((asset) => {
    const weight = ownerWeight(asset.owner, scope);
    return weight === 0
      ? []
      : [
          {
            asset,
            weight,
            recorded: sortedByDate(values.filter(({ assetId }) => assetId === asset.id)),
          },
        ];
  });
  const dates = timelineDates({
    recorded: owned.flatMap(({ recorded }) => recorded.map(({ date }) => date)),
    today,
    end,
  });
  const rows = owned.map(({ asset, weight, recorded }) => {
    const deposit = monthlyDeposit(asset, categories);
    const at = (date: IsoDate) => {
      const value = valueAt({
        values: recorded,
        expectedReturn: asset.expectedReturn,
        deposits: { monthlyToday: deposit.amount, inflation, today },
        date,
      });
      return value === undefined
        ? undefined
        : presentValue({ amount: value * weight, date, today, prices });
    };
    return {
      asset,
      weight,
      deposit,
      latest: recorded.at(-1),
      points: dates.map((date) => at(date)),
      now: at(today),
      later: at(end),
    };
  });
  return {
    dates,
    end,
    rows,
    total: {
      points: dates.map((_, index) => sum(rows.map(({ points }) => points[index]))),
      deposit: sum(rows.map(({ deposit, weight }) => deposit.amount * weight)),
      now: sum(rows.map(({ now }) => now)),
      later: sum(rows.map(({ later }) => later)),
    },
  };
}

export type SavingsForecast = ReturnType<typeof forecastSavings>;
