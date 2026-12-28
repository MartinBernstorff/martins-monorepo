const GROUPED = /^-?\d{1,3}(?:[.,]\d{3})+$/u;
const DECIMAL = /^-?\d+(?:[.,]\d+)?$/u;
const TOLERANCE = 0.05;

export function readNumber(text: string): readonly number[] {
  const compact = text.replaceAll(/\s/gu, "");
  return [
    ...(GROUPED.test(compact) ? [Number(compact.replaceAll(/[.,]/gu, ""))] : []),
    ...(DECIMAL.test(compact) ? [Number(compact.replace(",", "."))] : []),
  ];
}

export function isCloseEnough(readings: readonly number[], answer: number) {
  return readings.some((reading) => Math.abs(reading - answer) <= Math.abs(answer) * TOLERANCE);
}

export function shuffle<T>(items: readonly T[]): T[] {
  return [
    ...items.filter((_item, index) => index % 2 === 1),
    ...items.filter((_item, index) => index % 2 === 0),
  ];
}

export function swap<T>(items: readonly T[], from: number, to: number): T[] {
  return items.map((item, index) => {
    if (index === from) {
      return items[to] ?? item;
    }
    return index === to ? (items[from] ?? item) : item;
  });
}
