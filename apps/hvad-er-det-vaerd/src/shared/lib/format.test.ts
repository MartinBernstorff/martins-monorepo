import { expect, test } from "vitest";

import { parseGuess } from "./format.ts";

test.each([
  ["6,5", 6.5],
  ["6.5", 6.5],
  ["1.250", 1250],
  ["1 250", 1250],
  ["1978", 1978],
  ["0", 0],
])("reads %s as %d", (text, value) => {
  expect(parseGuess(text)).toBe(value);
});

test.each(["", "-5", "ti", "1,2,3"])("refuses %j", (text) => {
  expect(parseGuess(text)).toBeNull();
});
