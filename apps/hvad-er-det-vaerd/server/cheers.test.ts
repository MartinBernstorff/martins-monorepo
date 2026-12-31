import { expect, test } from "vitest";

import { emojisForTap } from "./cheers.ts";

test("a chain of taps grows like the Fibonacci sequence and stops at 21", () => {
  const taps = Array.from({ length: 10 }, (_, index) => emojisForTap(index + 1));
  expect(taps).toStrictEqual([1, 1, 2, 3, 5, 8, 13, 21, 21, 21]);
});
