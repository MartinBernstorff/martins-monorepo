import { describe, expect, it } from "vitest";

import { isCloseEnough, readNumber, shuffle } from "./answers.ts";

describe("readNumber", () => {
  it.each([
    ["5,000", 5000],
    ["5.000", 5000],
    ["2,5", 2.5],
    ["2.5", 2.5],
    ["1 000 000", 1_000_000],
    ["-3", -3],
  ])("reads %s as %d", (text, expected) => {
    expect(readNumber(text)).toContain(expected);
  });

  it.each(["", "ten", "1.2.3"])("rejects %o", (text) => {
    expect(readNumber(text)).toStrictEqual([]);
  });
});

describe("isCloseEnough", () => {
  it.each([
    [[95], 100, true],
    [[94], 100, false],
    [[-105], -100, true],
    [[], 0, false],
  ])("compares %o with %d", (readings, answer, expected) => {
    expect(isCloseEnough(readings, answer)).toBe(expected);
  });
});

describe("shuffle", () => {
  it("keeps every item but never the original order", () => {
    expect(shuffle(["a", "b"])).toStrictEqual(["b", "a"]);
    expect(shuffle(["a", "b", "c", "d"]).toSorted()).toStrictEqual(["a", "b", "c", "d"]);
  });
});
