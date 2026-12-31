import type { Item } from "../../../shared/api/index.ts";

function mentions({ title, description }: Item, value: number) {
  const text = `${title} ${description}`.replaceAll(/(?<=\d)[.\s](?=\d{3}(?!\d))/gu, "");
  return new RegExp(`(?<!\\d)${String(value).replace(".", "[.,]")}(?!\\d)`, "u").test(text);
}

export const mentionsPrice = (item: Item) => mentions(item, item.price);

export const mentionsAnswer = (item: Item) =>
  item.sideQuests.some(({ answer }) => mentions(item, answer));
