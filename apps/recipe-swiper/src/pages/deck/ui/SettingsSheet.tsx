import type { Hotkey } from "@tanstack/react-hotkeys";
import { Minus, Plus, Settings } from "lucide-react";
import type { EntityId, SyncShoppingList, UserName } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import {
  MAX_WEEKS,
  MIN_WEEKS,
  saveCooldownSettings,
  WeeksSchema,
  type CooldownSettings,
  type Weeks,
} from "../model/cooldowns";
import { ShoppingListPicker } from "@/entities/shopping-list";
import { saveGroceriesOnPick, type GroceriesOnPick } from "../model/groceries-setting";
import {
  saveRemoveAfterGroceries,
  type RemoveAfterGroceries,
} from "../model/remove-after-groceries-setting";
import { saveShuffleRandomness, type ShuffleRandomness } from "../model/shuffle-setting";
import { AiViewSettings } from "./AiViewSettings";
import { AnthropicKeyField } from "./AnthropicKeyField";
import { CleanPromptField } from "./CleanPromptField";

const GROCERIES_OPTIONS = [
  { value: "ask", label: "Ask", hotkey: "5" },
  { value: "always", label: "Always", hotkey: "6" },
  { value: "never", label: "Never", hotkey: "7" },
] as const satisfies readonly {
  value: GroceriesOnPick;
  label: Capitalize<GroceriesOnPick>;
  hotkey: Hotkey;
}[];

const REMOVE_AFTER_GROCERIES_OPTIONS = [
  { value: "ask", label: "Ask", hotkey: "Shift+5" },
  { value: "always", label: "Always", hotkey: "Shift+6" },
  { value: "never", label: "Never", hotkey: "Shift+7" },
] as const satisfies readonly {
  value: RemoveAfterGroceries;
  label: Capitalize<RemoveAfterGroceries>;
  hotkey: Hotkey;
}[];

const SHUFFLE_OPTIONS = [
  { value: "none", label: "None", hotkey: "Shift+1" },
  { value: "low", label: "Low", hotkey: "Shift+2" },
  { value: "medium", label: "Medium", hotkey: "Shift+3" },
  { value: "high", label: "High", hotkey: "Shift+4" },
] as const satisfies readonly {
  value: ShuffleRandomness;
  label: Capitalize<ShuffleRandomness>;
  hotkey: Hotkey;
}[];

export function SettingsSheet({
  userName,
  settings,
  groceriesOnPick,
  removeAfterGroceries,
  shuffleRandomness,
  shoppingList,
  open,
  onOpenChange,
  disabled,
}: {
  userName: UserName;
  settings: CooldownSettings;
  groceriesOnPick: GroceriesOnPick;
  removeAfterGroceries: RemoveAfterGroceries;
  shuffleRandomness: ShuffleRandomness;
  shoppingList: {
    lists: readonly SyncShoppingList[];
    chosen: SyncShoppingList | null;
    onChoose: (id: EntityId) => void;
    failed: boolean;
    onRetry: () => void;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled: boolean;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <HotkeyButton
        hotkey="S"
        variant="ghost"
        size="sm"
        aria-label="Settings"
        disabled={disabled}
        onClick={() => {
          onOpenChange(true);
        }}
      >
        <Settings aria-hidden />
      </HotkeyButton>
      <SheetContent
        side="bottom"
        className="mx-auto max-h-[90dvh] max-w-md overflow-y-auto rounded-t-3xl"
      >
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>
            Where picked recipes' ingredients go and when, how long recipes stay out of the deck,
            how it is shuffled, and your key and prompt for the AI features.
          </SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-3 px-4 pb-6">
          <div className="flex items-center justify-between gap-3">
            <span className="font-medium">Shopping list</span>
            <ShoppingListPicker {...shoppingList} />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            How long a recipe stays out of the deck after you skip it, or after the day it is
            planned for in the meal plan.
          </p>
          <WeeksStepper
            label="After No"
            weeks={settings.noWeeks}
            decreaseHotkey="1"
            increaseHotkey="2"
            onChange={(noWeeks) => {
              saveCooldownSettings({ ...settings, noWeeks });
            }}
          />
          <WeeksStepper
            label="After a meal"
            weeks={settings.yesWeeks}
            decreaseHotkey="3"
            increaseHotkey="4"
            onChange={(yesWeeks) => {
              saveCooldownSettings({ ...settings, yesWeeks });
            }}
          />
          <fieldset>
            <legend className="mb-2 font-medium">Add groceries when you pick a recipe</legend>
            <div className="flex gap-2">
              {GROCERIES_OPTIONS.map((option) => (
                <HotkeyButton
                  key={option.value}
                  hotkey={option.hotkey}
                  variant={option.value === groceriesOnPick ? "default" : "outline"}
                  size="sm"
                  className="flex-1"
                  aria-pressed={option.value === groceriesOnPick}
                  onClick={() => {
                    saveGroceriesOnPick(option.value);
                  }}
                >
                  {option.label}
                </HotkeyButton>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 font-medium">
              Remove a picked recipe from the meal plan when you add its groceries
            </legend>
            <div className="flex gap-2">
              {REMOVE_AFTER_GROCERIES_OPTIONS.map((option) => (
                <HotkeyButton
                  key={option.value}
                  hotkey={option.hotkey}
                  ignoreInputs
                  variant={option.value === removeAfterGroceries ? "default" : "outline"}
                  size="sm"
                  className="flex-1"
                  aria-pressed={option.value === removeAfterGroceries}
                  onClick={() => {
                    saveRemoveAfterGroceries(option.value);
                  }}
                >
                  {option.label}
                </HotkeyButton>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-2 font-medium">Randomness in the deck's order</legend>
            <p className="mb-2 text-sm text-muted-foreground">
              None puts higher rated recipes first. The more randomness, the less a rating moves a
              recipe up.
            </p>
            <div className="flex gap-2">
              {SHUFFLE_OPTIONS.map((option) => (
                <HotkeyButton
                  key={option.value}
                  hotkey={option.hotkey}
                  ignoreInputs
                  variant={option.value === shuffleRandomness ? "default" : "outline"}
                  size="sm"
                  className="flex-1"
                  aria-pressed={option.value === shuffleRandomness}
                  onClick={() => {
                    saveShuffleRandomness(option.value);
                  }}
                >
                  {option.label}
                </HotkeyButton>
              ))}
            </div>
          </fieldset>
          <AnthropicKeyField userName={userName} />
          <AiViewSettings />
          <CleanPromptField />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function WeeksStepper({
  label,
  weeks,
  decreaseHotkey,
  increaseHotkey,
  onChange,
}: {
  label: string;
  weeks: Weeks;
  decreaseHotkey: Hotkey;
  increaseHotkey: Hotkey;
  onChange: (weeks: Weeks) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="font-medium">{label}</span>
      <div className="flex items-center gap-2">
        <HotkeyButton
          hotkey={decreaseHotkey}
          variant="outline"
          size="sm"
          aria-label={`${label}: fewer weeks`}
          disabled={weeks <= MIN_WEEKS}
          onClick={() => {
            onChange(WeeksSchema.parse(weeks - 1));
          }}
        >
          <Minus aria-hidden />
        </HotkeyButton>
        <span className="w-20 text-center tabular-nums">
          {weeks} {weeks === 1 ? "week" : "weeks"}
        </span>
        <HotkeyButton
          hotkey={increaseHotkey}
          variant="outline"
          size="sm"
          aria-label={`${label}: more weeks`}
          disabled={weeks >= MAX_WEEKS}
          onClick={() => {
            onChange(WeeksSchema.parse(weeks + 1));
          }}
        >
          <Plus aria-hidden />
        </HotkeyButton>
      </div>
    </div>
  );
}
