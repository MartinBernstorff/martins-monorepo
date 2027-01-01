import {
  createCollection,
  createIndexedDB,
  indexedDBCollectionOptions,
  useLiveQuery,
} from "@tanstack/react-db";
import { createContext, useContext } from "react";
import { z } from "zod";

import {
  AccountSchema,
  AssumptionSchema,
  AssetSchema,
  AssetDepositSchema,
  AssetValueSchema,
  BudgetLineSchema,
  CategorySchema,
  InputSchema,
  JointTransferSchema,
  TransactionSchema,
} from "../model/schemas.ts";
import type {
  Account,
  Asset,
  AssetDeposit,
  AssetValue,
  BudgetLine,
  Category,
  Input,
  JointTransfer,
  Transaction,
} from "../model/schemas.ts";
import { PriceIndexSchema } from "../../../shared/api/index.ts";
import { createSampleData } from "./sample-data.ts";
import {
  ledgerWriteHandlers,
  renameCategoriesInLedgers,
  sheetWriteHandlers,
} from "./sheet-writes.ts";
import type { SheetConnection } from "./sheet-writes.ts";
import { ScenarioSchema } from "../model/scenario.ts";
import {
  accountsTable,
  assetDepositsTable,
  assetValuesTable,
  assetsTable,
  assumptionsTable,
  budgetLinesTable,
  categoriesTable,
  inputsTable,
  jointTransfersTable,
  priceIndexTable,
  scenariosTable,
} from "./sheet-tables.ts";

export const BudgetDatabaseNameSchema = z.string().min(1).brand<"BudgetDatabaseName">();
export type BudgetDatabaseName = z.infer<typeof BudgetDatabaseNameSchema>;

const STORES = {
  categories: "categories",
  transactions: "ledger-transactions",
  accounts: "accounts",
  jointTransfers: "jointTransfers",
  inputs: "inputs",
  budgetLines: "budgetLines",
  scenarios: "scenarios",
  assets: "assets",
  assetValues: "assetValues",
  assetDeposits: "assetDeposits",
  assumptions: "assumptions",
  priceIndex: "priceIndex",
} as const;

const DATABASE_VERSION = 5;

export function openBudgetDatabase(name: BudgetDatabaseName, idbFactory?: IDBFactory) {
  return createIndexedDB({
    name,
    version: DATABASE_VERSION,
    stores: Object.values(STORES),
    ...(idbFactory === undefined ? {} : { idbFactory }),
  });
}

export type BudgetDatabase = Awaited<ReturnType<typeof openBudgetDatabase>>;

export function createBudgetCollections({
  db,
  sheet,
}: {
  db: BudgetDatabase;
  sheet?: SheetConnection;
}) {
  const categories = createCollection(
    indexedDBCollectionOptions({
      db,
      name: STORES.categories,
      schema: CategorySchema,
      getKey: (category) => category.id,
      ...sheetWriteHandlers(
        sheet,
        categoriesTable,
        renameCategoriesInLedgers((id): Transaction[] =>
          [...transactions.values()].filter((transaction) => transaction.categoryId === id),
        ),
      ),
    }),
  );
  const transactions = createCollection(
    indexedDBCollectionOptions({
      db,
      name: STORES.transactions,
      schema: TransactionSchema,
      getKey: (transaction) => transaction.id,
      ...ledgerWriteHandlers(sheet, (id) => categories.get(id)?.name),
    }),
  );
  return {
    categories,
    transactions,
    accounts: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.accounts,
        schema: AccountSchema,
        getKey: (account) => account.id,
        ...sheetWriteHandlers(sheet, accountsTable),
      }),
    ),
    jointTransfers: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.jointTransfers,
        schema: JointTransferSchema,
        getKey: (transfer) => transfer.owner,
        ...sheetWriteHandlers(sheet, jointTransfersTable),
      }),
    ),
    inputs: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.inputs,
        schema: InputSchema,
        getKey: (input) => input.id,
        ...sheetWriteHandlers(sheet, inputsTable),
      }),
    ),
    budgetLines: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.budgetLines,
        schema: BudgetLineSchema,
        getKey: (line) => line.id,
        ...sheetWriteHandlers(sheet, budgetLinesTable),
      }),
    ),
    scenarios: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.scenarios,
        schema: ScenarioSchema,
        getKey: (scenario) => scenario.id,
        ...sheetWriteHandlers(sheet, scenariosTable),
      }),
    ),
    assets: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.assets,
        schema: AssetSchema,
        getKey: (asset) => asset.id,
        ...sheetWriteHandlers(sheet, assetsTable),
      }),
    ),
    assetValues: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.assetValues,
        schema: AssetValueSchema,
        getKey: (assetValue) => assetValue.id,
        ...sheetWriteHandlers(sheet, assetValuesTable),
      }),
    ),
    assetDeposits: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.assetDeposits,
        schema: AssetDepositSchema,
        getKey: (assetDeposit) => assetDeposit.id,
        ...sheetWriteHandlers(sheet, assetDepositsTable),
      }),
    ),
    assumptions: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.assumptions,
        schema: AssumptionSchema,
        getKey: (assumption) => assumption.id,
        ...sheetWriteHandlers(sheet, assumptionsTable),
      }),
    ),
    priceIndex: createCollection(
      indexedDBCollectionOptions({
        db,
        name: STORES.priceIndex,
        schema: PriceIndexSchema,
        getKey: (row) => row.month,
        ...sheetWriteHandlers(sheet, priceIndexTable),
      }),
    ),
  };
}

export type BudgetCollections = ReturnType<typeof createBudgetCollections>;

type SeedData = {
  categories: Category[];
  accounts: Account[];
  transactions: Transaction[];
  jointTransfers?: JointTransfer[];
  inputs?: Input[];
  budgetLines?: BudgetLine[];
  assets?: Asset[];
  assetValues?: AssetValue[];
  assetDeposits?: AssetDeposit[];
};

export async function seedSampleDataIfEmpty(
  collections: BudgetCollections,
  sample: SeedData = createSampleData(),
) {
  await Promise.all([
    collections.categories.preload(),
    collections.accounts.preload(),
    collections.transactions.preload(),
    collections.jointTransfers.preload(),
    collections.inputs.preload(),
    collections.budgetLines.preload(),
    collections.assets.preload(),
    collections.assetValues.preload(),
    collections.assetDeposits.preload(),
  ]);
  if (collections.categories.size === 0) {
    collections.categories.insert(sample.categories);
  }
  if (collections.accounts.size === 0) {
    collections.accounts.insert(sample.accounts);
  }
  if (collections.transactions.size === 0) {
    collections.transactions.insert(sample.transactions);
  }
  if (collections.jointTransfers.size === 0 && sample.jointTransfers !== undefined) {
    collections.jointTransfers.insert(sample.jointTransfers);
  }
  if (collections.inputs.size === 0 && sample.inputs !== undefined) {
    collections.inputs.insert(sample.inputs);
  }
  if (collections.budgetLines.size === 0 && sample.budgetLines !== undefined) {
    collections.budgetLines.insert(sample.budgetLines);
  }
  if (collections.assets.size === 0 && sample.assets !== undefined) {
    collections.assets.insert(sample.assets);
    if (collections.assetValues.size === 0 && sample.assetValues !== undefined) {
      collections.assetValues.insert(sample.assetValues);
    }
    if (collections.assetDeposits.size === 0 && sample.assetDeposits !== undefined) {
      collections.assetDeposits.insert(sample.assetDeposits);
    }
  }
}

const BudgetCollectionsContext = createContext<BudgetCollections | null>(null);

export const BudgetCollectionsProvider = BudgetCollectionsContext.Provider;

export function useBudgetCollections() {
  const collections = useContext(BudgetCollectionsContext);
  if (collections === null) {
    throw new Error("useBudgetCollections must be used inside BudgetCollectionsProvider");
  }
  return collections;
}

export function useCategories() {
  const { categories } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ category: categories }).orderBy(({ category }) => category.sheetOrder),
  }).data;
}

export function useAccounts() {
  const { accounts } = useBudgetCollections();
  return useLiveQuery({ query: (q) => q.from({ account: accounts }) }).data;
}

export function useTransactions() {
  const { transactions } = useBudgetCollections();
  return useLiveQuery({
    query: (q) =>
      q
        .from({ transaction: transactions })
        .orderBy(({ transaction }) => transaction.date, "desc")
        .orderBy(({ transaction }) => transaction.id, "desc"),
  }).data;
}

export function useJointTransfers() {
  const { jointTransfers } = useBudgetCollections();
  return useLiveQuery({ query: (q) => q.from({ transfer: jointTransfers }) }).data;
}

export function useInputs() {
  const { inputs } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ input: inputs }).orderBy(({ input }) => input.name),
  }).data;
}

export function useBudgetLines() {
  const { budgetLines } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ line: budgetLines }).orderBy(({ line }) => line.order),
  }).data;
}

export function useScenarios() {
  const { scenarios } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ scenario: scenarios }).orderBy(({ scenario }) => scenario.name),
  }).data;
}

export function useAssets() {
  const { assets } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ asset: assets }).orderBy(({ asset }) => asset.name),
  }).data;
}

export function useAssetValues() {
  const { assetValues } = useBudgetCollections();
  return useLiveQuery({
    query: (q) => q.from({ assetValue: assetValues }).orderBy(({ assetValue }) => assetValue.date),
  }).data;
}

export function useAssetDeposits() {
  const { assetDeposits } = useBudgetCollections();
  return useLiveQuery({
    query: (q) =>
      q.from({ assetDeposit: assetDeposits }).orderBy(({ assetDeposit }) => assetDeposit.date),
  }).data;
}
