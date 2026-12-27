import { z } from "zod";
import type { DeckWithCounts } from "./decks-collection";

const SEPARATOR = "::";
const DEFAULT_DECK_ID = "1";

export const DeckLabelSchema = z.string().min(1).brand<"DeckLabel">();
export type DeckLabel = z.infer<typeof DeckLabelSchema>;

export const DeckDepthSchema = z.number().int().nonnegative().brand<"DeckDepth">();
export type DeckDepth = z.infer<typeof DeckDepthSchema>;

export type DeckRow = { item: DeckWithCounts; label: DeckLabel; depth: DeckDepth };

function compareSegments(a: readonly string[], b: readonly string[]): number {
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    const order = (a[index] ?? "").localeCompare(b[index] ?? "", undefined, {
      sensitivity: "base",
      numeric: true,
    });
    if (order !== 0) return order;
  }
  return a.length - b.length;
}

function hasSubdecks(item: DeckWithCounts, items: readonly DeckWithCounts[]): boolean {
  return items.some((other) => other.deck.name.startsWith(`${item.deck.name}${SEPARATOR}`));
}

function isHidden(item: DeckWithCounts, items: readonly DeckWithCounts[]): boolean {
  return (
    item.deck.id === DEFAULT_DECK_ID &&
    (item.counts === null || item.counts.total === 0) &&
    !hasSubdecks(item, items)
  );
}

export function deckTreeRows(items: readonly DeckWithCounts[]): DeckRow[] {
  return items
    .filter((item) => !isHidden(item, items))
    .map((item) => ({ item, segments: item.deck.name.split(SEPARATOR) }))
    .toSorted((a, b) => compareSegments(a.segments, b.segments))
    .map(({ item, segments }) => ({
      item,
      label: DeckLabelSchema.parse(segments.at(-1) || item.deck.name),
      depth: DeckDepthSchema.parse(segments.length - 1),
    }));
}
