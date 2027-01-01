import { describe, expect, test } from "vitest";

import { RankSchema, byRank, idBefore, rankAfter, ranksAtEnd } from "./index.ts";
import type { Rank } from "./index.ts";

type Card = { id: string; rank: Rank };

const column = (...ids: readonly string[]): Card[] => {
  const ranks = ranksAtEnd([], ids.length);
  return ids.flatMap((id, index) => {
    const rank = ranks[index];
    return rank === undefined ? [] : [{ id, rank }];
  });
};

const move = (cards: readonly Card[], id: string, afterId: string | null) => {
  const others = cards.filter((card) => card.id !== id);
  const rank = rankAfter(others, afterId);
  if (rank === null) {
    throw new Error(`${afterId} is not in the column`);
  }
  return [...others, { id, rank }];
};

const order = (cards: readonly Card[]) =>
  byRank(cards)
    .map(({ id }) => id)
    .join("");

describe("moving a card", () => {
  test("to the top, the middle and the bottom", () => {
    const cards = column("a", "b", "c", "d");
    expect(order(move(cards, "c", null))).toBe("cabd");
    expect(order(move(cards, "a", "b"))).toBe("bacd");
    expect(order(move(cards, "a", "d"))).toBe("bcda");
    expect(order(move([], "a", null))).toBe("a");
  });

  test("many times to the same place keeps every rank unique", () => {
    let cards = column("x", "y");
    for (let index = 0; index < 500; index += 1) {
      cards = move(cards, `card${index}`, "x");
    }
    expect(new Set(cards.map(({ rank }) => rank)).size).toBe(502);
    expect(byRank(cards).at(0)?.id).toBe("x");
    expect(byRank(cards).at(1)?.id).toBe("card499");
    expect(byRank(cards).at(-1)?.id).toBe("y");
  });

  test("has no rank after a card that is not in the column", () => {
    expect(rankAfter(column("a"), "gone")).toBeNull();
  });
});

test("ranks sort by character code, as SQLite does", () => {
  const cards = move(column("a", "b"), "b", null);
  expect(byRank(cards).map(({ rank }) => rank)).toStrictEqual(["Zz", "a0"]);
});

test("finds the card before a rank, also when that rank is free", () => {
  const cards = column("a", "b", "c");
  const rank = RankSchema.parse("a1");
  expect(idBefore(cards, rank)).toBe("a");
  expect(idBefore(cards.slice(1), rank)).toBeNull();
});
