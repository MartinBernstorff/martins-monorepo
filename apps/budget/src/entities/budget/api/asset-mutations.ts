import { formatDkk, formatIsoDate, runUndoable } from "@martins-monorepo/ui-lib";

import type { RowEdit } from "../model/row-change.ts";
import { depositOf, taxRateOf } from "../model/deposit.ts";
import { AssetDepositIdSchema, AssetIdSchema, AssetValueIdSchema } from "../model/schemas.ts";
import type {
  AnnualReturn,
  Asset,
  AssetDeposit,
  AssetId,
  AssetName,
  AssetValue,
  Deposit,
  Dkk,
  IsoDate,
  Owner,
} from "../model/schemas.ts";
import type { BudgetCollections } from "./collections.ts";
import { applyRowEdits, reversed } from "./row-edits.ts";

const assetKey = (asset: Asset) => asset.id;
const assetValueKey = (assetValue: AssetValue) => assetValue.id;
const assetDepositKey = (assetDeposit: AssetDeposit) => assetDeposit.id;

function runUndoableAssetEdit({
  collections,
  message,
  assets = [],
  values = [],
  deposits = [],
}: {
  collections: BudgetCollections;
  message: string;
  assets?: readonly RowEdit<Asset>[];
  values?: readonly RowEdit<AssetValue>[];
  deposits?: readonly RowEdit<AssetDeposit>[];
}) {
  runUndoable({
    message,
    apply: () => {
      applyRowEdits(collections.assets, assets, assetKey);
      applyRowEdits(collections.assetValues, values, assetValueKey);
      applyRowEdits(collections.assetDeposits, deposits, assetDepositKey);
    },
    revert: () => {
      applyRowEdits(collections.assetDeposits, reversed(deposits), assetDepositKey);
      applyRowEdits(collections.assetValues, reversed(values), assetValueKey);
      applyRowEdits(collections.assets, reversed(assets), assetKey);
    },
  });
}

export function assetNameProblem(assets: readonly Asset[], name: string, renamingId?: AssetId) {
  if (name.trim() === "") {
    return "Enter a name.";
  }
  const taken = assets.find(
    (asset) => asset.id !== renamingId && asset.name.toLowerCase() === name.trim().toLowerCase(),
  );
  return taken === undefined ? undefined : `${taken.name} already exists.`;
}

const newAssetValue = (fields: Omit<AssetValue, "id">): AssetValue => ({
  id: AssetValueIdSchema.parse(crypto.randomUUID()),
  ...fields,
});

export function addAsset({
  collections,
  name,
  owner,
  expectedReturn,
  deposit,
  date,
  value,
}: {
  collections: BudgetCollections;
  name: AssetName;
  owner: Owner;
  expectedReturn: AnnualReturn;
  deposit: Deposit;
  date: IsoDate;
  value: Dkk;
}) {
  const asset: Asset = {
    id: AssetIdSchema.parse(crypto.randomUUID()),
    name,
    owner,
    expectedReturn,
    deposit,
  };
  runUndoableAssetEdit({
    collections,
    message: `Added ${name}`,
    assets: [{ after: asset }],
    values: [{ after: newAssetValue({ assetId: asset.id, date, value }) }],
  });
  return asset;
}

export function editAsset({
  collections,
  asset,
  changes,
}: {
  collections: BudgetCollections;
  asset: Asset;
  changes: Partial<Omit<Asset, "id">>;
}) {
  const before = { ...asset, deposit: depositOf(asset), taxRate: taxRateOf(asset) };
  const after = { ...before, ...changes };
  if (JSON.stringify(after) === JSON.stringify(before)) {
    return;
  }
  runUndoableAssetEdit({
    collections,
    message:
      after.name === asset.name
        ? `${asset.name} changed`
        : `${asset.name} renamed to ${after.name}`,
    assets: [{ before, after }],
  });
}

export function deleteAsset({
  collections,
  asset,
}: {
  collections: BudgetCollections;
  asset: Asset;
}) {
  runUndoableAssetEdit({
    collections,
    message: `Deleted ${asset.name}`,
    assets: [{ before: asset }],
    values: [...collections.assetValues.values()]
      .filter(({ assetId }) => assetId === asset.id)
      .map((assetValue) => ({ before: assetValue })),
    deposits: [...collections.assetDeposits.values()]
      .filter(({ assetId }) => assetId === asset.id)
      .map((assetDeposit) => ({ before: assetDeposit })),
  });
}

export function recordAssetValue({
  collections,
  asset,
  date,
  value,
}: {
  collections: BudgetCollections;
  asset: Asset;
  date: IsoDate;
  value: Dkk;
}) {
  const before = [...collections.assetValues.values()].find(
    (assetValue) => assetValue.assetId === asset.id && assetValue.date === date,
  );
  if (before?.value === value) {
    return;
  }
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · ${formatDkk(value)} on ${formatIsoDate(date)}`,
    values: [
      before === undefined
        ? { after: newAssetValue({ assetId: asset.id, date, value }) }
        : { before, after: { ...before, value } },
    ],
  });
}

export function deleteAssetValue({
  collections,
  asset,
  assetValue,
}: {
  collections: BudgetCollections;
  asset: Asset;
  assetValue: AssetValue;
}) {
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · deleted the value on ${formatIsoDate(assetValue.date)}`,
    values: [{ before: assetValue }],
  });
}

export function moveAssetValue({
  collections,
  asset,
  assetValue,
  date,
}: {
  collections: BudgetCollections;
  asset: Asset;
  assetValue: AssetValue;
  date: IsoDate;
}) {
  if (assetValue.date === date) {
    return true;
  }
  const isTaken = [...collections.assetValues.values()].some(
    (other) => other.assetId === asset.id && other.date === date,
  );
  if (isTaken) {
    return false;
  }
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · moved a value to ${formatIsoDate(date)}`,
    values: [{ before: assetValue, after: { ...assetValue, date } }],
  });
  return true;
}

export function addAssetDeposit({
  collections,
  asset,
  date,
  amount,
}: {
  collections: BudgetCollections;
  asset: Asset;
  date: IsoDate;
  amount: Dkk;
}) {
  const id = AssetDepositIdSchema.parse(crypto.randomUUID());
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · deposited ${formatDkk(amount)} on ${formatIsoDate(date)}`,
    deposits: [{ after: { id, assetId: asset.id, date, amount } }],
  });
}

export function editAssetDeposit({
  collections,
  asset,
  assetDeposit,
  changes,
}: {
  collections: BudgetCollections;
  asset: Asset;
  assetDeposit: AssetDeposit;
  changes: Partial<Pick<AssetDeposit, "date" | "amount">>;
}) {
  const after = { ...assetDeposit, ...changes };
  if (after.date === assetDeposit.date && after.amount === assetDeposit.amount) {
    return;
  }
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · deposit changed to ${formatDkk(after.amount)} on ${formatIsoDate(after.date)}`,
    deposits: [{ before: assetDeposit, after }],
  });
}

export function deleteAssetDeposit({
  collections,
  asset,
  assetDeposit,
}: {
  collections: BudgetCollections;
  asset: Asset;
  assetDeposit: AssetDeposit;
}) {
  runUndoableAssetEdit({
    collections,
    message: `${asset.name} · deleted the deposit on ${formatIsoDate(assetDeposit.date)}`,
    deposits: [{ before: assetDeposit }],
  });
}
