import { SelectCombobox } from "@martins-monorepo/ui-lib";

import { useCategories } from "../../../entities/budget/index.ts";
import type { CategoryId } from "../../../entities/budget/index.ts";

const FIXED = "#fixed";

export function DepositSourceSelect({
  categoryId,
  onCategoryChange,
  size = "default",
}: {
  categoryId: CategoryId | undefined;
  onCategoryChange: (categoryId: CategoryId | undefined) => void;
  size?: "sm" | "default";
}) {
  const categories = useCategories();
  const linkable = categories
    .filter(
      ({ id, type, archived }) =>
        id === categoryId || (!archived && type !== "income" && type !== "transfer"),
    )
    .toSorted(
      (a, b) =>
        Number(b.type === "saving") - Number(a.type === "saving") ||
        a.parent.localeCompare(b.parent, "da"),
    );
  return (
    <SelectCombobox
      aria-label="Monthly deposit from"
      size={size}
      options={[
        { value: FIXED, label: "Fixed amount" },
        ...linkable.map(({ id, name, parent }) => ({ value: id, label: name, group: parent })),
      ]}
      value={categoryId ?? FIXED}
      onValueChange={(next) => {
        onCategoryChange(categories.find(({ id }) => id === next)?.id);
      }}
    />
  );
}
