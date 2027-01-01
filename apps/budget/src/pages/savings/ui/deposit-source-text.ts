import type { MonthlyDeposit } from "../../../entities/budget/index.ts";

export function depositSourceText(deposit: MonthlyDeposit) {
  switch (deposit.kind) {
    case "fixed":
      return;
    case "missing-category":
      return "Category no longer exists";
    case "category":
      return deposit.category.archived
        ? `${deposit.category.name} is archived`
        : deposit.category.name;
  }
}
