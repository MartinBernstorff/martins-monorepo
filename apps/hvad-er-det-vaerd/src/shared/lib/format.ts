import { GuessSchema } from "../api/contract.ts";
import type { Closeness, Guess, Kroner, Unit } from "../api/contract.ts";

const kronerFormat = new Intl.NumberFormat("da-DK", { maximumFractionDigits: 0 });

export function formatKroner(amount: Kroner) {
  return `${kronerFormat.format(amount)} kr.`;
}

export function formatDifference(bid: Kroner, price: Kroner) {
  const difference = bid - price;
  if (difference === 0) {
    return "Lige i øjet!";
  }
  const percent = kronerFormat.format((Math.abs(difference) / price) * 100);
  const amount = kronerFormat.format(Math.abs(difference));
  return `${amount} kr. for ${difference > 0 ? "højt" : "lavt"} (${percent} %)`;
}

export function formatCloseness(closeness: Closeness) {
  return `${kronerFormat.format(closeness * 100)} %`;
}

const guessFormat = new Intl.NumberFormat("da-DK", {
  maximumFractionDigits: 2,
  useGrouping: false,
});

export function formatGuess(guess: Guess, unit: Unit) {
  return `${guessFormat.format(guess)} ${unit}`.trim();
}

export function parseGuess(text: string): Guess | null {
  const compact = text.replaceAll(/\s/gu, "");
  const isGrouped = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(compact);
  const normalized = (isGrouped ? compact.replaceAll(".", "") : compact).replace(",", ".");
  return /^\d+(?:\.\d+)?$/u.test(normalized)
    ? (GuessSchema.safeParse(Number(normalized)).data ?? null)
    : null;
}
