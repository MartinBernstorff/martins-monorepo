import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
  ACTION_TOAST_HOTKEY_SCOPE,
  Button,
  DateField,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
  Input,
  Kbd,
  SelectCombobox,
  formatDkk,
  useIsMobile,
} from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";

import {
  AssetNameSchema,
  addAsset,
  assetNameProblem,
  monthlyDeposit,
  useAssets,
  useCategories,
  useBudgetCollections,
  useToday,
} from "../../../entities/budget/index.ts";
import type { CategoryId, Deposit, IsoDate, Owner } from "../../../entities/budget/index.ts";
import {
  DEPOSIT_PROBLEM,
  VALUE_PROBLEM,
  dateProblem,
  parseValueText,
} from "../model/recorded-value.ts";
import { RETURN_PROBLEM, parseReturnPercent } from "../model/percent-text.ts";
import { DepositSourceSelect } from "./deposit-source-select.tsx";
import { OWNER_OPTIONS } from "./owner-options.ts";

const ADD_HOTKEY = "Mod+Enter";

export function AddAssetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
        }
      }}
    >
      {open ? <AddAssetForm onClose={onClose} /> : undefined}
    </Dialog>
  );
}

function AddAssetForm({ onClose }: { onClose: () => void }) {
  const collections = useBudgetCollections();
  const assets = useAssets();
  const today = useToday();
  const isMobile = useIsMobile();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [owner, setOwner] = useState<Owner>("joint");
  const [returnText, setReturnText] = useState("");
  const [depositCategoryId, setDepositCategoryId] = useState<CategoryId>();
  const [depositText, setDepositText] = useState("0");
  const [valueText, setValueText] = useState("");
  const [date, setDate] = useState<IsoDate | undefined>(today);
  const [isSubmitted, setIsSubmitted] = useState(false);

  const expectedReturn = parseReturnPercent(returnText);
  const value = parseValueText(valueText);
  const fixedDeposit = parseValueText(depositText);
  const deposit: Deposit | undefined =
    depositCategoryId === undefined
      ? fixedDeposit === undefined
        ? undefined
        : { kind: "fixed", monthlyAmount: fixedDeposit }
      : { kind: "category", categoryId: depositCategoryId };
  const categories = useCategories();
  const nameProblem = assetNameProblem(assets, name);
  const returnProblem = expectedReturn === undefined ? RETURN_PROBLEM : undefined;
  const valueProblem = value === undefined ? VALUE_PROBLEM : undefined;
  const depositProblem = deposit === undefined ? DEPOSIT_PROBLEM : undefined;
  const problem =
    nameProblem ?? returnProblem ?? depositProblem ?? valueProblem ?? dateProblem(date, today);
  const invalidAfterSubmit = (fieldProblem: string | undefined) =>
    isSubmitted && fieldProblem !== undefined ? true : undefined;

  return (
    <DialogPopup initialFocus={nameRef} showCloseButton={false}>
      <HotkeysProvider scope="add-asset" exclusive={{ allow: [ACTION_TOAST_HOTKEY_SCOPE] }}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            setIsSubmitted(true);
            if (
              problem !== undefined ||
              expectedReturn === undefined ||
              deposit === undefined ||
              value === undefined ||
              date === undefined
            ) {
              return;
            }
            addAsset({
              collections,
              name: AssetNameSchema.parse(name),
              owner,
              expectedReturn,
              deposit,
              value,
              date,
            });
            onClose();
          }}
        >
          <DialogHeader>
            <DialogTitle>Add asset</DialogTitle>
            <DialogDescription>
              Stocks, savings, home equity or anything else with a value. Add more values over time
              in its details.
            </DialogDescription>
          </DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 text-sm">
              Name
              <Input
                ref={nameRef}
                aria-label="Name"
                autoComplete="off"
                value={name}
                aria-invalid={invalidAfterSubmit(nameProblem)}
                onChange={(event) => {
                  setName(event.target.value);
                }}
              />
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Owner
              <SelectCombobox
                aria-label="Owner"
                options={OWNER_OPTIONS}
                value={owner}
                onValueChange={setOwner}
              />
            </div>
            <div className="flex flex-col gap-1 text-sm">
              Expected return, % per year
              <Input
                aria-label="Expected return"
                inputMode="text"
                autoComplete="off"
                placeholder="7 or -12"
                value={returnText}
                aria-invalid={invalidAfterSubmit(returnProblem)}
                onChange={(event) => {
                  setReturnText(event.target.value);
                }}
              />
            </div>
            <div className="grid grid-cols-2 items-end gap-3">
              <div className="flex flex-col gap-1 text-sm">
                Monthly deposit
                <DepositSourceSelect
                  categoryId={depositCategoryId}
                  onCategoryChange={setDepositCategoryId}
                />
              </div>
              {depositCategoryId === undefined ? (
                <Input
                  aria-label="Monthly deposit"
                  autoComplete="off"
                  value={depositText}
                  aria-invalid={invalidAfterSubmit(depositProblem)}
                  onChange={(event) => {
                    setDepositText(event.target.value);
                  }}
                />
              ) : (
                <p className="py-1.5 text-sm text-muted-foreground tabular-nums">
                  {formatDkk(monthlyDeposit({ owner, deposit }, categories).amount)} per month
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1 text-sm">
                Value, kr
                <Input
                  aria-label="Value"
                  autoComplete="off"
                  value={valueText}
                  aria-invalid={invalidAfterSubmit(valueProblem)}
                  onChange={(event) => {
                    setValueText(event.target.value);
                  }}
                />
              </div>
              <DateField label="On" value={date} onValueChange={setDate} today={today} />
            </div>
            <p role="alert" className="min-h-5 text-sm text-destructive-foreground">
              {isSubmitted ? problem : undefined}
            </p>
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" aria-keyshortcuts="Escape" onClick={onClose}>
              Cancel
              {isMobile ? undefined : <Kbd aria-hidden="true">Esc</Kbd>}
            </Button>
            <HotkeyButton type="submit" hotkey={ADD_HOTKEY}>
              Add asset
            </HotkeyButton>
          </DialogFooter>
        </form>
      </HotkeysProvider>
    </DialogPopup>
  );
}
