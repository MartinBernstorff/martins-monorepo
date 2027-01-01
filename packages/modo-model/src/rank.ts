import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { z } from "zod";

export const RankSchema = z.string().min(1).brand<"Rank">();
export type Rank = z.infer<typeof RankSchema>;

type Ranked<Id> = { readonly id: Id; readonly rank: Rank };

export function compareRanks(a: Rank, b: Rank) {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}

export function byRank<T extends { readonly rank: Rank }>(items: readonly T[]) {
  return items.toSorted((a, b) => compareRanks(a.rank, b.rank));
}

export function rankAfter<Id>(items: readonly Ranked<Id>[], afterId: Id | null): Rank | null {
  const sorted = byRank(items);
  const index = afterId === null ? -1 : sorted.findIndex(({ id }) => id === afterId);
  if (afterId !== null && index === -1) {
    return null;
  }
  const previous = index === -1 ? null : (sorted[index]?.rank ?? null);
  return RankSchema.parse(generateKeyBetween(previous, sorted[index + 1]?.rank ?? null));
}

export function ranksAtEnd<Id>(items: readonly Ranked<Id>[], count: number): readonly Rank[] {
  const last = byRank(items).at(-1)?.rank ?? null;
  return generateNKeysBetween(last, null, count).map((rank) => RankSchema.parse(rank));
}

export function lastId<Id>(items: readonly Ranked<Id>[]): Id | null {
  return byRank(items).at(-1)?.id ?? null;
}

export function idBefore<Id>(items: readonly Ranked<Id>[], rank: Rank): Id | null {
  return lastId(items.filter((item) => compareRanks(item.rank, rank) < 0));
}
