import { DateField, HotkeyButton, Input, showActionToast } from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";
import type { ComponentProps } from "react";

import type { Dkk, IsoDate } from "../../../entities/budget/index.ts";
import { dateProblem, parseValueText } from "../model/recorded-value.ts";

export function EntryDateCell({
  label,
  date,
  today,
  onDateChange,
}: {
  label: string;
  date: IsoDate;
  today: IsoDate;
  onDateChange: (date: IsoDate) => void;
}) {
  return (
    <td className="py-1 pr-3">
      <div className="w-36">
        <DateField
          size="sm"
          label={label}
          isLabelHidden
          value={date}
          today={today}
          onValueChange={(next) => {
            const problem = dateProblem(next, today);
            if (next === undefined || problem !== undefined) {
              showActionToast({ title: problem ?? "Enter a date." });
              return;
            }
            onDateChange(next);
          }}
        />
      </div>
    </td>
  );
}

export function NewEntryRow({
  dateLabel,
  amountLabel,
  amountProblem,
  addLabel,
  hotkey,
  today,
  emptyColumns,
  onAdd,
}: {
  dateLabel: string;
  amountLabel: string;
  amountProblem: string;
  addLabel: string;
  hotkey: ComponentProps<typeof HotkeyButton>["hotkey"];
  today: IsoDate;
  emptyColumns: number;
  onAdd: (entry: { date: IsoDate; amount: Dkk }) => void;
}) {
  const amountRef = useRef<HTMLInputElement>(null);
  const [date, setDate] = useState<IsoDate | undefined>(today);
  const [amountText, setAmountText] = useState("");
  const amount = parseValueText(amountText);
  const add = () => {
    const problem = amount === undefined ? amountProblem : dateProblem(date, today);
    if (problem !== undefined || amount === undefined || date === undefined) {
      showActionToast({ title: problem ?? amountProblem });
      amountRef.current?.focus();
      return;
    }
    onAdd({ date, amount });
    setAmountText("");
    amountRef.current?.focus();
  };
  return (
    <tr className="border-b bg-muted/40">
      <td className="py-1 pr-3">
        <div className="w-36">
          <DateField
            size="sm"
            label={dateLabel}
            isLabelHidden
            value={date}
            today={today}
            onValueChange={setDate}
          />
        </div>
      </td>
      <td className="py-1 pr-3">
        <Input
          ref={amountRef}
          size="sm"
          className="w-32"
          aria-label={amountLabel}
          autoComplete="off"
          placeholder={amountLabel}
          value={amountText}
          aria-invalid={amountText !== "" && amount === undefined ? true : undefined}
          onChange={(event) => {
            setAmountText(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
              add();
            }
          }}
        />
      </td>
      <td colSpan={emptyColumns} className="py-1 pr-3 text-right text-muted-foreground">
        –
      </td>
      <td className="py-1 text-right">
        <HotkeyButton size="xs" variant="outline" hotkey={hotkey} onClick={add}>
          {addLabel}
        </HotkeyButton>
      </td>
    </tr>
  );
}
