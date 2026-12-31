import { expect, it } from "vitest";

import { parseInline, parseProse, tableMarkdown } from "./prose.ts";

it("reads lists with nested items", () => {
  expect(parseProse(["1. First", "2. Second:", "   - inner", "", "After"])).toStrictEqual([
    {
      type: "list",
      ordered: true,
      items: [
        { text: "First", children: [] },
        { text: "Second:", children: ["inner"] },
      ],
    },
    { type: "paragraph", text: "After" },
  ]);
});

it("reads headings below the chapter level", () => {
  expect(parseProse(["### Try it", "Now."])).toStrictEqual([
    { type: "heading", text: "Try it" },
    { type: "paragraph", text: "Now." },
  ]);
});

it("reads tables without their divider row", () => {
  expect(parseProse(["| A | B |", "| --- | :-: |", "| 1 | |"])).toStrictEqual([
    { type: "table", head: ["A", "B"], rows: [["1", ""]] },
  ]);
});

it("writes a table that reads back the same, with its markup", () => {
  const table = { head: ["A", "**B**"], rows: [["`1`", ""]] };
  const markdown = tableMarkdown(table);
  expect(markdown).toBe("| A | **B** |\n| --- | --- |\n| `1` |  |");
  expect(parseProse(markdown.split("\n"))).toStrictEqual([{ type: "table", ...table }]);
});

it("keeps markup inside code literal", () => {
  expect(parseProse(["```", "- **a**", "```"])).toStrictEqual([{ type: "code", text: "- **a**" }]);
  expect(parseInline("a **b `c*`** *d*")).toStrictEqual([
    { type: "text", text: "a " },
    {
      type: "strong",
      children: [
        { type: "text", text: "b " },
        { type: "code", text: "c*" },
      ],
    },
    { type: "text", text: " " },
    { type: "emphasis", children: [{ type: "text", text: "d" }] },
  ]);
});
