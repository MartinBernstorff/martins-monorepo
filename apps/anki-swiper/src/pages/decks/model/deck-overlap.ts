import type { Deck } from "@/shared/api";

export type Overlap = { relation: "inside" | "contains"; other: Deck };

export function overlapIn(deck: Deck, selected: readonly Deck[]): Overlap | null {
  for (const other of selected) {
    if (other.id !== deck.id) {
      if (deck.name.startsWith(`${other.name}::`)) return { relation: "inside", other };
      if (other.name.startsWith(`${deck.name}::`)) return { relation: "contains", other };
    }
  }
  return null;
}
