import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActionToastProvider } from "@martins-monorepo/ui-lib";
import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";

import {
  AssetSchema,
  AssetValueSchema,
  DkkSchema,
  addAssetDeposit,
  deleteAsset,
  CategorySchema,
  BudgetCollectionsProvider,
  BudgetDatabaseNameSchema,
  IsoDateSchema,
  TodayProvider,
  createBudgetCollections,
  moveAssetValue,
  recordAssetValue,
  openBudgetDatabase,
  seedSampleDataIfEmpty,
} from "../../../entities/budget/index.ts";
import type { AssetId, Scope } from "../../../entities/budget/index.ts";
import { PriceMonthSchema } from "../../../shared/api/index.ts";
import type { SavingsView } from "../model/view.ts";
import { SavingsPage } from "./savings-page.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const home = AssetSchema.parse({ id: "home", name: "Bolig", owner: "joint", expectedReturn: 0 });
const homeValue = AssetValueSchema.parse({
  id: "v1",
  assetId: "home",
  date: "2026-12-01",
  value: 1_000_000,
});

const savings = CategorySchema.parse({
  id: "savings",
  name: "Månedsopsparing",
  parent: "Opsparing",
  type: "saving",
  horizon: "1m",
  budgets: { martin: 4000, vibeke: 3000 },
  sheetOrder: 0,
});

function PageWithOpenAsset({ scope }: { scope: Scope }) {
  const [openAssetId, setOpenAssetId] = useState<AssetId>();
  const [view, setView] = useState<SavingsView>({});
  return (
    <SavingsPage
      scope={scope}
      view={view}
      onViewChange={setView}
      openAssetId={openAssetId}
      onOpenAssetChange={setOpenAssetId}
    />
  );
}

async function setup({ scope = "all", isEmpty = false }: { scope?: Scope; isEmpty?: boolean }) {
  const collections = createBudgetCollections({
    db: await openBudgetDatabase(BudgetDatabaseNameSchema.parse(crypto.randomUUID())),
  });
  await seedSampleDataIfEmpty(collections, {
    categories: [savings],
    accounts: [],
    transactions: [],
    assets: isEmpty ? [] : [home],
    assetValues: isEmpty ? [] : [homeValue],
  });
  render(
    <BudgetCollectionsProvider value={collections}>
      <TodayProvider value={IsoDateSchema.parse("2026-12-07")}>
        <ActionToastProvider>
          <PageWithOpenAsset scope={scope} />
        </ActionToastProvider>
      </TodayProvider>
    </BudgetCollectionsProvider>,
  );
  return { collections, user: userEvent.setup() };
}

const forecastFigure = () => screen.getAllByRole("definition")[1]?.textContent;

const rowText = async (name: string) =>
  (await screen.findByRole("button", { name })).closest("tr")?.textContent;

test("adding an asset puts it in the table with its forecast, and Undo removes it", async () => {
  const { user, collections } = await setup({ isEmpty: true });

  await user.click(await screen.findByRole("button", { name: /Add asset/u }));
  const dialog = await screen.findByRole("dialog", { name: "Add asset" });
  await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Aktier");
  await user.type(within(dialog).getByRole("textbox", { name: "Expected return" }), "10");
  await user.type(within(dialog).getByRole("textbox", { name: "Value" }), "100.000");
  await user.click(within(dialog).getByRole("button", { name: /Add asset/u }));

  const row = await rowText("Aktier");
  expect(row).toContain("kr 100.000");
  expect(row).toMatch(/kr 212\.\d{3}/u);

  await user.click(screen.getByRole("button", { name: /Undo/u }));
  await waitFor(() => {
    expect(collections.assets.size + collections.assetValues.size).toBe(0);
  });
});

test("an asset without a return can't be added", async () => {
  const { user, collections } = await setup({ isEmpty: true });

  await user.click(await screen.findByRole("button", { name: /Add asset/u }));
  const dialog = await screen.findByRole("dialog", { name: "Add asset" });
  await user.type(within(dialog).getByRole("textbox", { name: "Name" }), "Aktier");
  await user.click(within(dialog).getByRole("button", { name: /Add asset/u }));

  expect(within(dialog).getByText(/percent per year/u)).toBeDefined();
  expect(collections.assets.size).toBe(0);
});

test("a joint asset counts half for one person", async () => {
  await setup({ scope: "vibeke" });

  expect(await rowText("Bolig")).toContain("kr 500.000");
});

test("recording a value on a date that has one replaces it", async () => {
  const { user, collections } = await setup({});
  await user.click(await screen.findByRole("button", { name: "Bolig" }));
  const dialog = await screen.findByRole("dialog", { name: "Bolig" });
  const record = async (value: string) => {
    await user.type(within(dialog).getByRole("textbox", { name: "New value" }), `${value}{Enter}`);
  };

  await record("1.100.000");
  await record("1.200.000");

  await waitFor(() => {
    expect(
      [...collections.assetValues.values()]
        .toSorted((a, b) => a.date.localeCompare(b.date))
        .map(({ date, value }) => [date, value]),
    ).toEqual([
      ["2026-12-01", 1_000_000],
      ["2026-12-07", 1_200_000],
    ]);
  });
});

test("deleting an asset deletes its values, and Undo restores both", async () => {
  const { user, collections } = await setup({});
  await user.click(await screen.findByRole("button", { name: "Bolig" }));
  const dialog = await screen.findByRole("dialog", { name: "Bolig" });

  await user.click(within(dialog).getByRole("button", { name: /^Delete(?! value)/u }));
  const confirmation = await screen.findByRole("alertdialog");
  await user.click(within(confirmation).getByRole("button", { name: /Delete/u }));
  await waitFor(() => {
    expect(collections.assets.size + collections.assetValues.size).toBe(0);
  });

  await user.click(await screen.findByRole("button", { name: /Undo/u }));
  await waitFor(() => {
    expect([...collections.assets.values()]).toMatchObject([home]);
    expect([...collections.assetValues.values()]).toMatchObject([homeValue]);
  });
});

test("linking the deposit to a budget category follows its budget, and Undo unlinks it", async () => {
  const { user, collections } = await setup({});
  await user.click(await screen.findByRole("button", { name: "Bolig" }));
  const dialog = await screen.findByRole("dialog", { name: "Bolig" });

  await user.click(within(dialog).getByRole("combobox", { name: "Monthly deposit from" }));
  await user.click(await screen.findByRole("option", { name: "Månedsopsparing" }));

  await within(dialog).findByText("kr 7.000");
  collections.categories.update(savings.id, (draft) => {
    Object.assign(draft.budgets, { martin: 5000 });
  });
  await within(dialog).findByText("kr 8.000");

  await user.click(screen.getByRole("button", { name: /Undo/u }));
  expect(await within(dialog).findByRole("textbox", { name: "Monthly deposit" })).toHaveProperty(
    "value",
    "0",
  );
});

test("clicking anywhere on a row opens the asset", async () => {
  const { user } = await setup({});

  await user.click(await screen.findByText("0 %"));

  expect(await screen.findByRole("dialog", { name: "Bolig" })).toBeDefined();
});

test("amounts are in present value until switched to nominal, and follow the inflation", async () => {
  const { user, collections } = await setup({});
  await screen.findByRole("button", { name: "Bolig" });
  expect(forecastFigure()).toMatch(/^kr 820\.\d{3}/u);

  const inflation = screen.getByRole("textbox", { name: "Expected inflation" });
  await user.clear(inflation);
  await user.type(inflation, "3{Enter}");
  await waitFor(() => {
    expect(forecastFigure()).toMatch(/^kr 744\.\d{3}/u);
  });
  expect(collections.assumptions.get("inflation")?.rate).toBe(0.03);

  await user.click(screen.getByRole("button", { name: "Nominal" }));
  expect(forecastFigure()).toMatch(/^kr 1\.000\.000/u);
});

test("a value can't be moved to a date that already has one", async () => {
  const { collections } = await setup({});
  recordAssetValue({
    collections,
    asset: home,
    date: IsoDateSchema.parse("2026-12-03"),
    value: homeValue.value,
  });
  const move = (date: string) =>
    moveAssetValue({
      collections,
      asset: home,
      assetValue: homeValue,
      date: IsoDateSchema.parse(date),
    });

  expect(move("2026-12-03")).toBe(false);
  expect(move("2026-11-01")).toBe(true);
  expect(collections.assetValues.get(homeValue.id)?.date).toBe("2026-11-01");
});

const importHistory = async (response: Response) => {
  vi.stubGlobal("fetch", () => Promise.resolve(response));
  const context = await setup({});
  await context.user.click(await screen.findByRole("button", { name: /Import history/u }));
  return context;
};

test("importing historical inflation stores the months with a figure, and Undo removes them", async () => {
  const { user, collections } = await importHistory(
    new Response(
      "\uFEFFVAREGR;ENHED;TID;INDHOLD\r\nTotal;Index;2026M09;..\r\nTotal;Index;2026M10;100.5\r\nTotal;Index;2026M11;101.0\r\n",
    ),
  );

  await screen.findByText("Actual prices Oct 2026 – Nov 2026");
  expect(collections.priceIndex.get(PriceMonthSchema.parse("2026M11"))?.index).toBe(101);

  await user.click(screen.getByRole("button", { name: /Undo/u }));
  await screen.findByText("Past years use the same rate");
  expect(collections.priceIndex.size).toBe(0);
});

test("a failed import says why and changes nothing", async () => {
  const { collections } = await importHistory(new Response("", { status: 503 }));

  expect(await screen.findByText(/Couldn’t import.*503/u)).toBeDefined();
  expect(collections.priceIndex.size).toBe(0);
});

test("a deposit and a value are entered separately, and the appreciation and tax follow", async () => {
  const { user, collections } = await setup({});
  await user.click(await screen.findByRole("button", { name: "Bolig" }));
  const dialog = await screen.findByRole("dialog", { name: "Bolig" });
  await user.click(screen.getByRole("textbox", { name: "New deposit" }));
  await user.keyboard("20.000{Enter}");
  await user.click(screen.getByRole("textbox", { name: "New value" }));
  await user.keyboard("1.050.000{Enter}");
  const tax = within(dialog).getByRole("textbox", { name: "Tax on appreciation" });
  await user.clear(tax);
  await user.type(tax, "50{Enter}");

  const values = within(dialog).getByRole("table", { name: "Value measurements" });
  await within(values).findByRole("columnheader", { name: "Tax" });
  const total = within(values).getByRole("row", { name: /^Total since/u });
  expect(total.textContent).toMatch(/20\.0\d\d.*29\.\d{3}.*15\.000/u);

  await user.click(within(dialog).getByRole("button", { name: /^Delete deposit on/u }));
  await waitFor(() => {
    expect(collections.assetDeposits.size).toBe(0);
  });
  expect(collections.assetValues.size).toBe(2);
});

test("deleting an asset deletes its deposits", async () => {
  const { collections } = await setup({});
  addAssetDeposit({
    collections,
    asset: home,
    date: IsoDateSchema.parse("2026-12-02"),
    amount: DkkSchema.parse(500),
  });
  expect(collections.assetDeposits.size).toBe(1);

  deleteAsset({ collections, asset: home });

  expect(collections.assetDeposits.size).toBe(0);
});
