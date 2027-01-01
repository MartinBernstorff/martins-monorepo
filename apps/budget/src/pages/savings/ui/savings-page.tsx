import { useHotkey } from "@tanstack/react-hotkeys";
import {
  HotkeyButton,
  Kbd,
  SegmentedControl,
  cn,
  formatDkk,
  formatDkkSigned,
  formatIsoDate,
  showActionToast,
  useIsMobile,
} from "@martins-monorepo/ui-lib";
import { useState } from "react";

import {
  OwnerTag,
  SCOPE_LABELS,
  useAssetValues,
  useAssets,
  useBudgetCollections,
  useCategories,
  useInflation,
  setInflation,
  usePriceIndex,
  useToday,
} from "../../../entities/budget/index.ts";
import type { AssetId, IsoDate, Scope } from "../../../entities/budget/index.ts";
import { CommitField } from "../../../features/formula-editor/index.ts";
import { categoriesCountedTwice } from "../model/shared-deposits.ts";
import { forecastSavings } from "../model/forecast.ts";
import type { SavingsForecast } from "../model/forecast.ts";
import { INFLATION_PROBLEM, parseInflationPercent, percentText } from "../model/percent-text.ts";
import {
  DEFAULT_FORECAST_LENGTH,
  FORECAST_YEARS,
  ForecastLengthSchema,
  nextForecastLength,
} from "../model/view.ts";
import type { AmountBasis, ForecastLength, SavingsView } from "../model/view.ts";
import { createPriceLevel } from "../model/prices.ts";
import { PriceHistoryImport } from "./price-history-import.tsx";
import { AddAssetDialog } from "./add-asset-dialog.tsx";
import { TOTAL_COLOR, assetColor } from "./asset-colors.ts";
import type { SeriesColor } from "./asset-colors.ts";
import { depositSourceText } from "./deposit-source-text.ts";
import { AssetDetailDialog } from "./asset-detail-dialog.tsx";
import { SavingsChart } from "./savings-chart.tsx";

const ADD_HOTKEY = "N";
const FORECAST_HOTKEY = "F";

const AMOUNTS_HOTKEY = "V";

const AMOUNT_OPTIONS = [
  { value: "present", label: "Present value" },
  { value: "nominal", label: "Nominal" },
] as const satisfies readonly { value: AmountBasis; label: string }[];

const FORECAST_OPTIONS = ForecastLengthSchema.options.map((length) => ({
  value: length,
  label: `${FORECAST_YEARS[length]} years`,
}));

export function SavingsPage({
  scope,
  view,
  onViewChange,
  openAssetId,
  onOpenAssetChange,
}: {
  scope: Scope;
  view: SavingsView;
  onViewChange: (view: SavingsView) => void;
  openAssetId: AssetId | undefined;
  onOpenAssetChange: (assetId?: AssetId) => void;
}) {
  const assets = useAssets();
  const values = useAssetValues();
  const categories = useCategories();
  const today = useToday();
  const isMobile = useIsMobile();
  const [isAdding, setIsAdding] = useState(false);
  const length = view.forecast ?? DEFAULT_FORECAST_LENGTH;
  const years = FORECAST_YEARS[length];
  const setLength = (next: ForecastLength) => {
    onViewChange({ ...view, forecast: next === DEFAULT_FORECAST_LENGTH ? undefined : next });
  };
  useHotkey(FORECAST_HOTKEY, () => {
    setLength(nextForecastLength(length));
  });

  const collections = useBudgetCollections();
  const inflationRate = useInflation();
  const amounts = view.amounts ?? "present";
  const history = usePriceIndex();
  const prices =
    amounts === "present" ? createPriceLevel({ history, inflation: inflationRate }) : undefined;
  const setAmounts = (next: AmountBasis) => {
    onViewChange({ ...view, amounts: next === "present" ? undefined : next });
  };
  useHotkey(AMOUNTS_HOTKEY, () => {
    setAmounts(amounts === "present" ? "nominal" : "present");
  });

  const forecast = forecastSavings({
    assets,
    values,
    categories,
    scope,
    today,
    years,
    inflation: inflationRate,
    prices,
  });
  const { rows, total } = forecast;
  const colorOf = (assetId: AssetId) => assetColor(assets, assetId);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-base font-semibold">Savings · {SCOPE_LABELS[scope]}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedControl
            aria-label="Amounts"
            options={AMOUNT_OPTIONS}
            value={amounts}
            onValueChange={setAmounts}
          />
          {isMobile ? undefined : <Kbd aria-hidden="true">{AMOUNTS_HOTKEY}</Kbd>}
          <SegmentedControl
            aria-label="Forecast length"
            options={FORECAST_OPTIONS}
            value={length}
            onValueChange={setLength}
          />
          {isMobile ? undefined : <Kbd aria-hidden="true">{FORECAST_HOTKEY}</Kbd>}
          <HotkeyButton
            hotkey={ADD_HOTKEY}
            size="sm"
            onClick={() => {
              setIsAdding(true);
            }}
          >
            Add asset
          </HotkeyButton>
        </div>
      </header>
      {rows.length === 0 ? (
        <p className="rounded-xl border bg-card px-3 py-10 text-center text-sm text-muted-foreground">
          {assets.length === 0
            ? "No assets yet. Add stocks, savings, home equity or anything else you own."
            : `${SCOPE_LABELS[scope]} owns no assets yet.`}
        </p>
      ) : (
        <>
          <section className="rounded-xl border bg-card p-4">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-x-10 gap-y-2">
              <dl className="flex flex-wrap gap-x-10 gap-y-2">
                <Figure label="Now" amount={total.now} />
                <Figure
                  label={`In ${years} years`}
                  amount={total.later}
                  note={formatDkkSigned(total.later - total.now)}
                />
              </dl>
              <div className="flex flex-col items-end gap-1.5 max-sm:items-start">
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  Expected inflation
                  <CommitField
                    className="w-16 text-right"
                    aria-label="Expected inflation"
                    value={percentText(inflationRate)}
                    onCommit={(text) => {
                      const rate = parseInflationPercent(text);
                      if (rate === undefined) {
                        showActionToast({ title: INFLATION_PROBLEM });
                        return;
                      }
                      setInflation({ collections, rate });
                    }}
                  />
                  % per year
                </div>
                <PriceHistoryImport history={history} />
              </div>
            </div>
            <SavingsChart
              label="Value of savings"
              dates={forecast.dates}
              today={today}
              series={[
                ...rows.map(({ asset, points, latest }) => ({
                  key: asset.id,
                  label: asset.name,
                  color: colorOf(asset.id),
                  points,
                  forecastFrom: latest?.date ?? today,
                })),
                ...(rows.length > 1
                  ? [
                      {
                        key: "total",
                        label: "Total",
                        color: TOTAL_COLOR,
                        points: total.points,
                        forecastFrom: today,
                        isEmphasized: true,
                      },
                    ]
                  : []),
              ]}
            />
          </section>
          <AssetTable
            forecast={forecast}
            today={today}
            years={years}
            colorOf={colorOf}
            onOpenAsset={onOpenAssetChange}
          />
        </>
      )}
      {categoriesCountedTwice(assets).map(({ categoryId, assets: users }) => (
        <p key={categoryId} className="text-sm text-warning-foreground">
          {users.map(({ name }) => name).join(" and ")} each get the full budget of{" "}
          {categories.find(({ id }) => id === categoryId)?.name ?? "a missing category"}, so it is
          counted more than once. Use fixed amounts to split it.
        </p>
      ))}
      <p className="text-xs text-muted-foreground">
        From its last recorded value, each asset grows by its expected return, compounded yearly,
        plus its monthly deposit, which rises with the expected inflation. Tax is not included.
        {amounts === "nominal"
          ? ""
          : history.length === 0
            ? " Amounts are in today’s kroner, using the expected inflation for past years too."
            : " Amounts are in today’s kroner, using actual consumer prices for the past."}
        {scope === "all" ? "" : " Joint assets count half."}
      </p>
      <AddAssetDialog
        open={isAdding}
        onClose={() => {
          setIsAdding(false);
        }}
      />
      <AssetDetailDialog
        assetId={openAssetId}
        years={years}
        prices={prices}
        onClose={() => {
          onOpenAssetChange();
        }}
      />
    </div>
  );
}

function Figure({ label, amount, note }: { label: string; amount: number; note?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-2xl font-semibold tabular-nums">
        {formatDkk(amount)}
        {note === undefined ? undefined : (
          <span className="ml-2 text-sm font-normal text-muted-foreground">{note}</span>
        )}
      </dd>
    </div>
  );
}

function Swatch({ color }: { color: SeriesColor }) {
  return <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-xs", color.swatch)} />;
}

function AssetTable({
  forecast: { rows, total },
  today,
  years,
  colorOf,
  onOpenAsset,
}: {
  forecast: SavingsForecast;
  today: IsoDate;
  years: number;
  colorOf: (assetId: AssetId) => SeriesColor;
  onOpenAsset: (assetId: AssetId) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card px-3 py-2">
      <table aria-label="Assets" className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="text-left text-xs whitespace-nowrap text-muted-foreground">
            <th className="py-1.5 pr-3 font-normal">Asset</th>
            <th className="py-1.5 pr-3 font-normal">Owner</th>
            <th className="py-1.5 pr-3 text-right font-normal">Expected return</th>
            <th className="py-1.5 pr-3 text-right font-normal">Deposit per month</th>
            <th className="py-1.5 pr-3 text-right font-normal">Now</th>
            <th className="py-1.5 pr-3 text-right font-normal">In {years} years</th>
            <th className="py-1.5 text-right font-normal">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ asset, weight, deposit, latest, now, later }) => (
            <tr
              key={asset.id}
              className="cursor-pointer border-t align-top hover:bg-muted/50"
              onClick={() => {
                onOpenAsset(asset.id);
              }}
            >
              <td className="py-2 pr-3">
                <span className="flex items-center gap-2">
                  <Swatch color={colorOf(asset.id)} />
                  <button
                    type="button"
                    className="cursor-pointer rounded-sm text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {asset.name}
                  </button>
                </span>
              </td>
              <td className="py-2 pr-3">
                <OwnerTag owner={asset.owner} />
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">
                {percentText(asset.expectedReturn)} %
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">
                {formatDkk(deposit.amount * weight)}
                <div className="text-xs text-muted-foreground">{depositSourceText(deposit)}</div>
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">
                {now === undefined ? "–" : formatDkk(now)}
                <div className="text-xs text-muted-foreground">
                  {latest === undefined
                    ? "No values"
                    : latest.date === today
                      ? "Recorded today"
                      : `${formatDkk(latest.value * weight)} on ${formatIsoDate(latest.date)}`}
                </div>
              </td>
              <td className="py-2 pr-3 text-right whitespace-nowrap">
                {later === undefined ? "–" : formatDkk(later)}
              </td>
              <td className="py-2 text-right whitespace-nowrap">
                {now === undefined || later === undefined ? "–" : formatDkkSigned(later - now)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 font-medium whitespace-nowrap">
            <td className="py-2 pr-3" colSpan={3}>
              <span className="flex items-center gap-2">
                <Swatch color={TOTAL_COLOR} />
                Total
              </span>
            </td>
            <td className="py-2 pr-3 text-right">{formatDkk(total.deposit)}</td>
            <td className="py-2 pr-3 text-right">{formatDkk(total.now)}</td>
            <td className="py-2 pr-3 text-right">{formatDkk(total.later)}</td>
            <td className="py-2 text-right">{formatDkkSigned(total.later - total.now)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
