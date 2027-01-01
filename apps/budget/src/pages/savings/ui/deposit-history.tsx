import { Button, MoneyField, formatDkk, formatIsoDate } from "@martins-monorepo/ui-lib";

import {
  DkkSchema,
  addAssetDeposit,
  deleteAssetDeposit,
  editAssetDeposit,
  useBudgetCollections,
} from "../../../entities/budget/index.ts";
import type { Asset, AssetDeposit, IsoDate } from "../../../entities/budget/index.ts";
import type { DepositMade } from "../model/deposits-made.ts";
import { DEPOSITED_PROBLEM } from "../model/recorded-value.ts";
import { EntryDateCell, NewEntryRow } from "./history-entry.tsx";

const ADD_DEPOSIT_HOTKEY = "Mod+Shift+Enter";

export function DepositHistory({
  asset,
  deposits,
  today,
}: {
  asset: Asset;
  deposits: readonly DepositMade[];
  today: IsoDate;
}) {
  const collections = useBudgetCollections();
  return (
    <section className="flex flex-col gap-2">
      <h3 className="font-medium">Deposits</h3>
      <div className="overflow-x-auto">
        <table
          aria-label="Deposits"
          className="w-full border-collapse text-sm whitespace-nowrap tabular-nums"
        >
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-3 font-normal">Date</th>
              <th className="py-1.5 pr-3 font-normal">Amount then, kr</th>
              <th className="py-1.5 pr-3 text-right font-normal">Source</th>
              <th className="py-1.5">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <NewEntryRow
              dateLabel="Date of the new deposit"
              amountLabel="New deposit"
              amountProblem={DEPOSITED_PROBLEM}
              addLabel="Add deposit"
              hotkey={ADD_DEPOSIT_HOTKEY}
              today={today}
              emptyColumns={1}
              onAdd={({ date, amount }) => {
                addAssetDeposit({ collections, asset, date, amount });
              }}
            />
            {deposits.toReversed().map((deposit) =>
              deposit.kind === "entered" ? (
                <EnteredDepositRow
                  key={deposit.id}
                  asset={asset}
                  assetDeposit={deposit.assetDeposit}
                  today={today}
                />
              ) : (
                <tr key={deposit.id} className="border-b border-border/50">
                  <td className="py-1.5 pr-3 pl-2.5">{formatIsoDate(deposit.date)}</td>
                  <td className="py-1.5 pr-3 pl-2.5">{formatDkk(deposit.amount)}</td>
                  <td className="py-1.5 pr-3 text-right text-muted-foreground">
                    Transaction in {deposit.category.name}
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        A deposit counts towards the first value measured on or after its date. Enter a withdrawal
        as a negative amount. If a category is linked, its transactions are included automatically,
        so only add what isn’t among them.
      </p>
    </section>
  );
}

function EnteredDepositRow({
  asset,
  assetDeposit,
  today,
}: {
  asset: Asset;
  assetDeposit: AssetDeposit;
  today: IsoDate;
}) {
  const collections = useBudgetCollections();
  const dateText = formatIsoDate(assetDeposit.date);
  return (
    <tr className="border-b border-border/50">
      <EntryDateCell
        label={`Date of the deposit on ${dateText}`}
        date={assetDeposit.date}
        today={today}
        onDateChange={(date) => {
          editAssetDeposit({ collections, asset, assetDeposit, changes: { date } });
        }}
      />
      <td className="py-1 pr-3">
        <MoneyField
          size="sm"
          className="w-32"
          aria-label={`Deposit on ${dateText}`}
          value={assetDeposit.amount}
          onValueChange={(amount) => {
            editAssetDeposit({
              collections,
              asset,
              assetDeposit,
              changes: { amount: DkkSchema.parse(amount) },
            });
          }}
        />
      </td>
      <td className="py-1 pr-3 text-right text-muted-foreground">Entered</td>
      <td className="py-1 text-right">
        <Button
          size="xs"
          variant="destructive-outline"
          aria-label={`Delete deposit on ${dateText}`}
          onClick={() => {
            deleteAssetDeposit({ collections, asset, assetDeposit });
          }}
        >
          Delete
        </Button>
      </td>
    </tr>
  );
}
