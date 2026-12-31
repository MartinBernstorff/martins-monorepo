import { expect, test } from "vitest";

import { roman } from "./roman.ts";

test.each([
  [1, "I"],
  [4, "IV"],
  [9, "IX"],
  [14, "XIV"],
  [28, "XXVIII"],
])("%d is %s", (number, text) => {
  expect(roman(number)).toBe(text);
});
