import type { Asset, CategoryId } from "../../../entities/budget/index.ts";

const drawsOnSameBudget = (a: Asset, b: Asset) =>
  a.owner === b.owner || a.owner === "joint" || b.owner === "joint";

export function categoriesCountedTwice(assets: readonly Asset[]) {
  const linked = new Map<CategoryId, Asset[]>();
  for (const asset of assets) {
    if (asset.deposit?.kind === "category") {
      const { categoryId } = asset.deposit;
      linked.set(categoryId, [...(linked.get(categoryId) ?? []), asset]);
    }
  }
  return [...linked].flatMap(([categoryId, users]) => {
    const overlapping = users.filter((user) =>
      users.some((other) => other.id !== user.id && drawsOnSameBudget(user, other)),
    );
    return overlapping.length === 0 ? [] : [{ categoryId, assets: overlapping }];
  });
}
