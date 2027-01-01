import { expect, test } from "vitest";

import {
  TagGroupsSchema,
  chooseInGroup,
  findTag,
  groupWithSeveral,
  newTagId,
  tagGroupsFromText,
  tagGroupsToText,
  tagsOf,
} from "./tag.ts";

const TEXT = "Where: Errand, Call\nPriority: High, Low";
const GROUPS = TagGroupsSchema.parse(tagGroupsFromText(TEXT, []));
const [WHERE, PRIORITY] = GROUPS;
if (WHERE === undefined || PRIORITY === undefined) {
  throw new Error("The groups could not be read");
}

function idOf(title: string) {
  const tag = findTag(GROUPS, title);
  if (tag === undefined) {
    throw new Error(`There is no tag ${title}`);
  }
  return tag.id;
}

test("groups are written as text, and read back as the same tags", () => {
  expect(tagGroupsToText(GROUPS)).toBe(TEXT);
  expect(tagGroupsFromText(TEXT, GROUPS)).toStrictEqual(GROUPS);
  expect(tagGroupsFromText("", GROUPS)).toStrictEqual([]);
  const moved = TagGroupsSchema.parse(tagGroupsFromText("New: call ,, Other;", GROUPS));
  expect(findTag(moved, "Call")).toStrictEqual({
    id: idOf("Call"),
    title: "call",
    color: "gray",
  });
});

test.each(["Errand, Call", ": Errand", "Where:", "A: x, X", "A: x; B: X", "A: x; a: y"])(
  "the groups %j are refused",
  (text) => {
    expect(tagGroupsFromText(text, [])).toBeNull();
  },
);

test("a tag keeps its color when the groups are written anew", () => {
  const colored = GROUPS.map((group) => ({
    id: group.id,
    title: group.title,
    tags: group.tags.map(({ id, title }) => ({ id, title, color: "blue" as const })),
  }));
  const again = TagGroupsSchema.parse(tagGroupsFromText("Where: Errand, New", colored));
  expect(again[0]?.tags.map(({ color }) => color)).toStrictEqual(["blue", "gray"]);
});

test("choosing a tag replaces the one from its group, and keeps the others", () => {
  const unknown = newTagId();
  const start = [idOf("Errand"), idOf("High"), unknown];
  const called = chooseInGroup(WHERE, start, idOf("Call"));
  expect(called).toStrictEqual([idOf("High"), unknown, idOf("Call")]);
  expect(tagsOf(GROUPS, called).map(({ title }) => title)).toStrictEqual(["Call", "High"]);
  expect(chooseInGroup(PRIORITY, called, null)).toStrictEqual([unknown, idOf("Call")]);
});

test("finds the group that has several of the tags", () => {
  expect(groupWithSeveral(GROUPS, [idOf("Errand"), idOf("High")])).toBeUndefined();
  expect(groupWithSeveral(GROUPS, [idOf("Errand"), idOf("Call")])).toBe(WHERE);
});
