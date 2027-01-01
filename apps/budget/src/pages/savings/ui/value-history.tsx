import {
  Button,
  MoneyField,
  formatDkk,
  formatDkkSigned,
  formatIsoDate,
  showActionToast,
} from "@martins-monorepo/ui-lib";

import {
  DkkSchema,
  deleteAssetValue,
  moveAssetValue,
  recordAssetValue,
  taxRateOf,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type { Asset, AssetValue, IsoDate } from "../../../entities/budget/index.ts";
import type { DepositMade } from "../model/deposits-made.ts";
import type { PriceLevel } from "../model/prices.ts";
import { VALUE_PROBLEM } from "../model/recorded-value.ts";
import { valueHistory } from "../model/value-history.ts";
import { EntryDateCell, NewEntryRow } from "./history-entry.tsx";

const ADD_VALUE_HOTKEY = "Mod+Enter";

export function ValueHistory({
  asset,
  values,
  deposits,
  today,
  prices,
}: {
  asset: Asset;
  values: readonly AssetValue[];
  deposits: readonly DepositMade[];
  today: IsoDate;
  prices: PriceLevel | undefined;
}) {
  const collections = useBudgetCollections();
  const { rows, total } = valueHistory({ asset, values, deposits, prices, today });
  const showsPresentValue = prices !== undefined;
  const showsTax = taxRateOf(asset) > 0;
  const numberHead = "py-1.5 pr-3 text-right font-normal";
  const numberCell = "py-1 pr-3 text-right";
  const totalCell = "py-2 pr-3 text-right";
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-medium">Value measurements</h3>
      <div className="overflow-x-auto">
        <table
          aria-label="Value measurements"
          className="w-full border-collapse text-sm whitespace-nowrap tabular-nums"
        >
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-3 font-normal">Date</th>
              <th className="py-1.5 pr-3 font-normal">Value then, kr</th>
              {showsPresentValue ? <th className={numberHead}>Present value</th> : undefined}
              <th className={numberHead}>Deposited</th>
              <th className={numberHead}>Appreciation</th>
              {showsTax ? <th className={numberHead}>Tax</th> : undefined}
              <th className="py-1.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <NewEntryRow
              dateLabel="Date of the new value"
              amountLabel="New value"
              amountProblem={VALUE_PROBLEM}
              addLabel="Add value"
              hotkey={ADD_VALUE_HOTKEY}
              today={today}
              emptyColumns={2 + Number(showsPresentValue) + Number(showsTax)}
              onAdd={({ date, amount }) => {
                recordAssetValue({ collections, asset, date, value: amount });
              }}
            />
            {rows.toReversed().map(({ assetValue, shown, change }) => {
              const dateText = formatIsoDate(assetValue.date);
              return (
                <tr key={assetValue.id} className="border-b border-border/50">
                  <EntryDateCell
                    label={`Date of the value on ${dateText}`}
                    date={assetValue.date}
                    today={today}
                    onDateChange={(date) => {
                      if (!moveAssetValue({ collections, asset, assetValue, date })) {
                        showActionToast({
                          title: `${asset.name} already has a value on ${formatIsoDate(date)}.`,
                        });
                      }
                    }}
                  />
                  <td className="py-1 pr-3">
                    <MoneyField
                      size="sm"
                      className="w-32"
                      aria-label={`Value on ${dateText}`}
                      value={assetValue.value}
                      onValueChange={(value) => {
                        recordAssetValue({
                          collections,
                          asset,
                          date: assetValue.date,
                          value: DkkSchema.parse(value),
                        });
                      }}
                    />
                  </td>
                  {showsPresentValue ? (
                    <td className={numberCell}>{formatDkk(shown)}</td>
                  ) : undefined}
                  <td className={numberCell}>
                    {change === undefined ? "–" : formatDkk(change.deposits)}
                  </td>
                  <td className={numberCell}>
                    {change === undefined ? "–" : formatDkkSigned(change.appreciation)}
                  </td>
                  {showsTax ? (
                    <td className={numberCell}>
                      {change === undefined ? "–" : formatDkk(change.tax)}
                    </td>
                  ) : undefined}
                  <td className="py-1 text-right">
                    <Button
                      size="xs"
                      variant="destructive-outline"
                      aria-label={`Delete value on ${dateText}`}
                      onClick={() => {
                        deleteAssetValue({ collections, asset, assetValue });
                      }}
                    >
                      Delete
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          {rows.length > 1 ? (
            <tfoot>
              <tr className="font-medium">
                <td className="py-2 pr-3" colSpan={showsPresentValue ? 3 : 2}>
                  Total since {formatIsoDate(rows[0]?.assetValue.date ?? today)}
                </td>
                <td className={totalCell}>{formatDkk(total.deposits)}</td>
                <td className={totalCell}>{formatDkkSigned(total.appreciation)}</td>
                {showsTax ? <td className={totalCell}>{formatDkk(total.tax)}</td> : undefined}
              </tr>
            </tfoot>
          ) : undefined}
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Deposited is the sum of the deposits below since the previous value; appreciation is the
        rest of the change.
        {showsPresentValue
          ? " Both are in today’s kroner, so appreciation is what is left after inflation."
          : ""}
        {showsTax
          ? " Tax is the rate times the gain in kroner at the time, before inflation; a loss counts as negative tax."
          : ""}
      </p>
    </section>
  );
}
