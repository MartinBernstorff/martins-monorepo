import { z } from "zod";
import {
  type CategoryItemName,
  type ShoppingListItemName,
  type SyncShoppingListCategoryItem,
} from "@/shared/api";
import { CountSchema, type Count } from "@/shared/lib/count";
import { withoutLeadingQuantity } from "./leading-quantity";
import { pluralize, WordSchema, type AppLanguageCode, type Word } from "./pluralize";

export { withoutLeadingQuantity } from "./leading-quantity";
export { AppLanguageCodeSchema, type AppLanguageCode } from "./pluralize";

const OrdinalKeySchema = z.string().brand<"OrdinalKey">();
type OrdinalKey = z.infer<typeof OrdinalKeySchema>;

type PreparedItem = {
  item: SyncShoppingListCategoryItem;
  words: readonly Word[];
  wordKeys: readonly OrdinalKey[];
  spaceWordCount: Count;
  nameLength: Count;
};

type CategoryIndex = {
  byName: ReadonlyMap<OrdinalKey, SyncShoppingListCategoryItem>;
  items: readonly PreparedItem[];
};

const IGNORE_CHARS = /[ ,.()'"/\\&+-]/u;
const ASCII = /^\p{ASCII}*$/u;
const NON_ASCII = /\P{ASCII}/u;

function upperOrdinal(text: string): string {
  if (ASCII.test(text)) return text.toUpperCase();
  let upper = "";
  for (const char of text) {
    const mapped = char.toUpperCase();
    const isSimple = mapped.length === char.length && !(NON_ASCII.test(char) && ASCII.test(mapped));
    upper += isSimple ? mapped : char;
  }
  return upper;
}

function ordinalKey(text: CategoryItemName | Word): OrdinalKey {
  return OrdinalKeySchema.parse(upperOrdinal(text));
}

function splitWords(name: CategoryItemName): Word[] {
  return name
    .split(IGNORE_CHARS)
    .filter((word) => word !== "")
    .map((word) => WordSchema.parse(word));
}

const preparedItems = new WeakMap<SyncShoppingListCategoryItem, PreparedItem>();

function prepare(item: SyncShoppingListCategoryItem): PreparedItem {
  const cached = preparedItems.get(item);
  if (cached !== undefined) return cached;
  const words = splitWords(item.Name);
  const prepared: PreparedItem = {
    item,
    words,
    wordKeys: words.map((word) => ordinalKey(word)),
    spaceWordCount: CountSchema.parse(item.Name.split(" ").filter((word) => word !== "").length),
    nameLength: CountSchema.parse(item.Name.length),
  };
  preparedItems.set(item, prepared);
  return prepared;
}

const indexes = new WeakMap<readonly SyncShoppingListCategoryItem[], CategoryIndex>();

function categoryIndex(items: readonly SyncShoppingListCategoryItem[]): CategoryIndex {
  const cached = indexes.get(items);
  if (cached !== undefined) return cached;
  const byName = new Map<OrdinalKey, SyncShoppingListCategoryItem>();
  const prepared = items.map((item) => {
    const preparedItem = prepare(item);
    const key = ordinalKey(item.Name);
    const best = byName.get(key);
    if (best === undefined || item.UsedCount > best.UsedCount) byName.set(key, item);
    return preparedItem;
  });
  const index: CategoryIndex = { byName, items: prepared };
  indexes.set(items, index);
  return index;
}

function exactMatch(
  index: CategoryIndex,
  name: CategoryItemName,
): SyncShoppingListCategoryItem | null {
  return index.byName.get(ordinalKey(name)) ?? null;
}

export function exactCategoryItem(
  name: ShoppingListItemName,
  items: readonly SyncShoppingListCategoryItem[],
): SyncShoppingListCategoryItem | null {
  return exactMatch(categoryIndex(items), withoutLeadingQuantity(name));
}

function isCharacterBased(language: AppLanguageCode): boolean {
  return language === "ja" || language === "zh-Hans" || language === "zh-Hant";
}

function itemMatcher(
  words: readonly Word[],
  language: AppLanguageCode,
): (item: PreparedItem) => boolean {
  if (isCharacterBased(language)) {
    return (item) => item.words.every((itemWord) => words.some((word) => word.includes(itemWord)));
  }
  const keys = new Set<OrdinalKey>();
  for (const word of words) {
    keys.add(ordinalKey(word));
    keys.add(ordinalKey(pluralize(word, language)));
  }
  return (item) => item.wordKeys.every((key) => keys.has(key));
}

function ranksAbove(a: PreparedItem, b: PreparedItem): boolean {
  if (a.spaceWordCount !== b.spaceWordCount) return a.spaceWordCount > b.spaceWordCount;
  if (a.nameLength !== b.nameLength) return a.nameLength > b.nameLength;
  return a.item.UsedCount > b.item.UsedCount;
}

export function nearestCategoryItem(
  name: ShoppingListItemName,
  items: readonly SyncShoppingListCategoryItem[],
  language: AppLanguageCode = "da",
): SyncShoppingListCategoryItem | null {
  const index = categoryIndex(items);
  const query = withoutLeadingQuantity(name);
  const exact = exactMatch(index, query);
  if (exact !== null) return exact;
  const matches = itemMatcher(splitWords(query), language);
  let best: PreparedItem | null = null;
  for (const item of index.items) {
    if (matches(item) && (best === null || ranksAbove(item, best))) best = item;
  }
  return best?.item ?? null;
}
