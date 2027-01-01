import { parseDkkInput } from "@martins-monorepo/ui-lib";

import { DkkSchema } from "../../../entities/budget/index.ts";
import type { IsoDate } from "../../../entities/budget/index.ts";

export function dateProblem(date: IsoDate | undefined, today: IsoDate) {
  if (date === undefined) {
    return "Enter a date.";
  }
  return date > today ? "Enter today or an earlier date." : undefined;
}

export function parseValueText(text: string) {
  return DkkSchema.safeParse(parseDkkInput(text)).data;
}

export const VALUE_PROBLEM = "Enter a value in kr, such as 250.000.";
export const DEPOSITED_PROBLEM =
  "Enter the deposit in kr, such as 5.000, or a negative amount for a withdrawal.";
export const DEPOSIT_PROBLEM = "Enter the monthly deposit in kr, or 0 for none.";
