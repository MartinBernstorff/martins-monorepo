import { ChefHat } from "lucide-react";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/shared/ui/select";
import type { RecipeFilter, RecipeFilterOption } from "../model/recipe-filter";

export function RecipeFilterPicker({
  options,
  value,
  onChange,
  disabled,
}: {
  options: readonly RecipeFilterOption[];
  value: RecipeFilter;
  onChange: (filter: RecipeFilter) => void;
  disabled: boolean;
}) {
  const chosen = options.find((option) => option.value === value);
  return (
    <Select<RecipeFilter>
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <SelectTrigger
        aria-label="Show items of"
        disabled={disabled}
        render={
          <HotkeyButton
            hotkey="F"
            variant={value === "all" ? "outline" : "secondary"}
            size="sm"
            className="w-full min-w-0 justify-start"
          />
        }
      >
        <ChefHat aria-hidden />
        <span className="flex-1 truncate text-left">{chosen?.label ?? "All items"}</span>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="start">
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="flex-1 truncate">{option.label}</span>
            <span className="text-muted-foreground tabular-nums">{option.count}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
