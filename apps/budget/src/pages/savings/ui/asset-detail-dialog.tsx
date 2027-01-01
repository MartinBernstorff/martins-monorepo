import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DestructiveActionButton,
  Dialog,
  DialogDescription,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  InlineTextForm,
  Kbd,
  MoneyField,
  SelectCombobox,
  formatDkk,
  showActionToast,
  useIsMobile,
} from "@martins-monorepo/ui-lib";
import { useState } from "react";

import {
  AssetNameSchema,
  DkkSchema,
  assetNameProblem,
  deleteAsset,
  depositOf,
  taxRateOf,
  editAsset,
  useAssetDeposits,
  useAssetValues,
  useAssets,
  useBudgetCollections,
  useCategories,
  useInflation,
  useToday,
  useTransactions,
} from "../../../entities/budget/index.ts";
import type { Asset, AssetId, MonthlyDeposit } from "../../../entities/budget/index.ts";
import { CommitField } from "../../../features/formula-editor/index.ts";
import { depositsMade } from "../model/deposits-made.ts";
import { forecastSavings } from "../model/forecast.ts";
import {
  RETURN_PROBLEM,
  TAX_PROBLEM,
  parseReturnPercent,
  parseTaxPercent,
  percentText,
} from "../model/percent-text.ts";
import type { PriceLevel } from "../model/prices.ts";
import { assetColor } from "./asset-colors.ts";
import { DepositHistory } from "./deposit-history.tsx";
import { DepositSourceSelect } from "./deposit-source-select.tsx";
import { depositSourceText } from "./deposit-source-text.ts";
import { OWNER_OPTIONS } from "./owner-options.ts";
import { SavingsChart } from "./savings-chart.tsx";
import { ValueHistory } from "./value-history.tsx";

const RENAME_HOTKEY = "R";
const DELETE_HOTKEY = "Mod+Backspace";

export function AssetDetailDialog({
  assetId,
  years,
  prices,
  onClose,
}: {
  assetId: AssetId | undefined;
  years: number;
  prices: PriceLevel | undefined;
  onClose: () => void;
}) {
  const asset = useAssets().find(({ id }) => id === assetId);
  const [shownAsset, setShownAsset] = useState(asset);
  if (asset !== undefined && asset !== shownAsset) {
    setShownAsset(asset);
  }
  return (
    <Dialog
      open={asset !== undefined}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogPopup showCloseButton={false} className="max-w-4xl">
        {shownAsset === undefined ? undefined : (
          <HotkeysProvider
            scope="asset-detail"
            exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}
            enabled={asset !== undefined}
          >
            <AssetDetail
              key={shownAsset.id}
              asset={shownAsset}
              years={years}
              prices={prices}
              onClose={onClose}
            />
          </HotkeysProvider>
        )}
      </DialogPopup>
    </Dialog>
  );
}

function AssetDetail({
  asset,
  years,
  prices,
  onClose,
}: {
  asset: Asset;
  years: number;
  prices: PriceLevel | undefined;
  onClose: () => void;
}) {
  const collections = useBudgetCollections();
  const assets = useAssets();
  const values = useAssetValues().filter(({ assetId }) => assetId === asset.id);
  const categories = useCategories();
  const deposits = depositsMade({
    asset,
    assetDeposits: useAssetDeposits(),
    categories,
    transactions: useTransactions(),
  });
  const today = useToday();
  const isMobile = useIsMobile();
  const [isRenaming, setIsRenaming] = useState(false);
  const { dates, rows } = forecastSavings({
    assets: [asset],
    values,
    categories,
    scope: "all",
    today,
    years,
    inflation: useInflation(),
    prices,
  });
  const row = rows[0];

  return (
    <>
      <header className="flex items-start justify-between gap-3 border-b px-6 pt-5 pb-4">
        <div>
          {isRenaming ? (
            <InlineTextForm
              label="Name"
              initialValue={asset.name}
              problem={(name) => assetNameProblem(assets, name, asset.id)}
              submitLabel={() => "Save name"}
              onSubmit={(name) => {
                editAsset({ collections, asset, changes: { name: AssetNameSchema.parse(name) } });
                setIsRenaming(false);
              }}
              onCancel={() => {
                setIsRenaming(false);
              }}
            />
          ) : (
            <DialogTitle className="text-2xl">{asset.name}</DialogTitle>
          )}
          <DialogDescription>
            {row?.now === undefined || row.later === undefined
              ? "No values recorded."
              : `${formatDkk(row.now)} now, ${formatDkk(row.later)} in ${years} years${prices === undefined ? "" : " (present value)"}`}
          </DialogDescription>
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1.5">
              Owner
              <SelectCombobox
                aria-label="Owner"
                size="sm"
                className="w-32"
                options={OWNER_OPTIONS}
                value={asset.owner}
                onValueChange={(owner) => {
                  editAsset({ collections, asset, changes: { owner } });
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              Expected return
              <CommitField
                className="w-20 text-right"
                aria-label="Expected return"
                value={percentText(asset.expectedReturn)}
                onCommit={(text) => {
                  const expectedReturn = parseReturnPercent(text);
                  if (expectedReturn === undefined) {
                    showActionToast({ title: RETURN_PROBLEM });
                    return;
                  }
                  editAsset({ collections, asset, changes: { expectedReturn } });
                }}
              />
              % per year
            </div>
            <div className="flex items-center gap-1.5">
              Tax on appreciation
              <CommitField
                className="w-16 text-right"
                aria-label="Tax on appreciation"
                value={percentText(taxRateOf(asset))}
                onCommit={(text) => {
                  const taxRate = parseTaxPercent(text);
                  if (taxRate === undefined) {
                    showActionToast({ title: TAX_PROBLEM });
                    return;
                  }
                  editAsset({ collections, asset, changes: { taxRate } });
                }}
              />
              %
            </div>
            {row === undefined ? undefined : <DepositFields asset={asset} resolved={row.deposit} />}
          </div>
          <div className="mt-3 flex gap-2">
            <HotkeyButton
              hotkey={RENAME_HOTKEY}
              size="xs"
              variant="outline"
              disabled={isRenaming}
              onClick={() => {
                setIsRenaming(true);
              }}
            >
              Rename
            </HotkeyButton>
            <DestructiveActionButton
              hotkey={DELETE_HOTKEY}
              size="xs"
              confirmTitle={`Delete ${asset.name}?`}
              confirmDescription="Its value measurements and entered deposits are deleted too."
              confirmLabel="Delete"
              onConfirm={() => {
                onClose();
                deleteAsset({ collections, asset });
              }}
            >
              Delete
            </DestructiveActionButton>
          </div>
        </div>
        <Button size="sm" variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
          Close
          {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
        </Button>
      </header>
      <DialogPanel className="flex flex-col gap-5">
        {row?.latest === undefined ? undefined : (
          <SavingsChart
            label={`Value of ${asset.name}`}
            dates={dates}
            today={today}
            series={[
              {
                key: asset.id,
                label: asset.name,
                color: assetColor(assets, asset.id),
                points: row.points,
                forecastFrom: row.latest.date,
                isEmphasized: true,
                recordedDates: new Set(values.map(({ date }) => date)),
              },
            ]}
          />
        )}
        <ValueHistory
          asset={asset}
          values={values}
          deposits={deposits}
          today={today}
          prices={prices}
        />
        <DepositHistory asset={asset} deposits={deposits} today={today} />
      </DialogPanel>
    </>
  );
}

function DepositFields({ asset, resolved }: { asset: Asset; resolved: MonthlyDeposit }) {
  const collections = useBudgetCollections();
  const deposit = depositOf(asset);
  const setFixed = (amount: number) => {
    editAsset({
      collections,
      asset,
      changes: { deposit: { kind: "fixed", monthlyAmount: DkkSchema.parse(amount) } },
    });
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      Expected monthly deposit
      <div className="w-48">
        <DepositSourceSelect
          size="sm"
          categoryId={deposit.kind === "category" ? deposit.categoryId : undefined}
          onCategoryChange={(categoryId) => {
            if (categoryId === undefined) {
              setFixed(resolved.amount);
            } else {
              editAsset({
                collections,
                asset,
                changes: { deposit: { kind: "category", categoryId } },
              });
            }
          }}
        />
      </div>
      {deposit.kind === "fixed" ? (
        <MoneyField
          size="sm"
          className="w-28 text-right"
          aria-label="Monthly deposit"
          value={deposit.monthlyAmount}
          onValueChange={setFixed}
        />
      ) : (
        <span className="text-foreground tabular-nums">{formatDkk(resolved.amount)}</span>
      )}
      {resolved.kind === "category" && !resolved.category.archived
        ? "per month, from the budget"
        : (depositSourceText(resolved) ?? "kr per month")}
    </div>
  );
}
