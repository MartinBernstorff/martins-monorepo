import { expect, test } from "vitest";

import { AnnualReturnSchema } from "../../../entities/budget/index.ts";
import { parseReturnPercent, percentText } from "./percent-text.ts";

test.each([
  ["7", 0.07],
  ["7,5 %", 0.075],
  ["−12", -0.12],
  ["0", 0],
])("%s percent is a return of %d", (text, expected) => {
  expect(parseReturnPercent(text)).toBe(expected);
});

test.each(["", "abc", "-100", "-150"])("%j is not a return", (text) => {
  expect(parseReturnPercent(text)).toBeUndefined();
});

test("a return shows as the percent it was typed as", () => {
  expect(percentText(AnnualReturnSchema.parse(0.071))).toBe("7,1");
});
