const NUMERALS = [
  ["X", 10],
  ["IX", 9],
  ["V", 5],
  ["IV", 4],
  ["I", 1],
] as const;

export function roman(number: number): string {
  const numeral = NUMERALS.find(([, value]) => value <= number);
  return numeral === undefined ? "" : numeral[0] + roman(number - numeral[1]);
}
