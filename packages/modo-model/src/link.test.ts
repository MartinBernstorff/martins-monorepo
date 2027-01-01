import { expect, test } from "vitest";

import { TaskLinkSchema, UrlPatternSchema, taskDestination, withScheme } from "./index.ts";

const pattern = (text: string) => UrlPatternSchema.parse(text);
const id = "11111111-1111-4111-8111-111111111111";

test.each(["https://example.com/a", "obsidian://open?file=x", "mailto:someone@example.com"])(
  "accepts %s",
  (link) => {
    expect(TaskLinkSchema.safeParse(link).success).toBe(true);
  },
);

test.each([
  "javascript:alert(1)",
  " JavaScript:alert(1)",
  "java\nscript:alert(1)",
  "data:text/html,<b>",
  "vbscript:x",
  "not a link",
])("rejects %j", (link) => {
  expect(TaskLinkSchema.safeParse(link).success).toBe(false);
  expect(UrlPatternSchema.safeParse(link).success).toBe(false);
});

test.each([
  ["example.com/a", "https://example.com/a"],
  ["localhost:3000", "https://localhost:3000"],
  ["obsidian://open", "obsidian://open"],
  ["javascript:alert(1)", "javascript:alert(1)"],
  ["  ", ""],
])("completes %j as %j", (text, link) => {
  expect(withScheme(text)).toBe(link);
});

test("a task opens its own link, or else the board's pattern with its title", () => {
  const link = TaskLinkSchema.parse("https://example.com/");
  const obsidian = pattern("obsidian://open?file={title}");
  expect(taskDestination({ id, title: "A", link }, obsidian)).toBe("https://example.com/");
  expect(taskDestination({ id, title: "Q&A: $& 1/2", link: null }, obsidian)).toBe(
    "obsidian://open?file=Q%26A%3A%20%24%26%201%2F2",
  );
  expect(taskDestination({ id, title: "A", link: null }, pattern(""))).toBeNull();
});

test("a title cannot turn the pattern into a script", () => {
  const unsafe = { id, title: "javascript:alert(1)", link: null };
  expect(UrlPatternSchema.safeParse("{title}").success).toBe(false);
  expect(taskDestination(unsafe, pattern("https://{title}/"))).toBeNull();
});

test("a pattern can hold the task's id", () => {
  const task = { id, title: "{id}", link: null };
  expect(taskDestination(task, pattern("obsidian://adv-uri?uid={id}&name={title}"))).toBe(
    `obsidian://adv-uri?uid=${id}&name=%7Bid%7D`,
  );
});

test.each([
  ["v1.2 plan", "v1.2 plan"],
  ["Fix: is a/b #1 [done]?", "Fix is a b 1 done"],
  ["..hidden.", "hidden"],
  ["???", "Untitled"],
  ["æ".repeat(300), "æ".repeat(100)],
  [`a${"🎉".repeat(300)}`, `a${"🎉".repeat(49)}`],
])("the filename for %j is %j", (title, filename) => {
  expect(taskDestination({ id, title, link: null }, pattern("note:{filename}.md"))).toBe(
    `note:${encodeURIComponent(filename)}.md`,
  );
});
