import { RotateCw, ShoppingCart } from "lucide-react";
import type { EntityId, SyncShoppingList } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/shared/ui/select";

export function ShoppingListPicker({
  lists,
  chosen,
  onChoose,
  failed,
  onRetry,
}: {
  lists: readonly SyncShoppingList[];
  chosen: SyncShoppingList | null;
  onChoose: (id: EntityId) => void;
  failed: boolean;
  onRetry: () => void;
}) {
  if (failed && chosen === null) {
    return (
      <HotkeyButton
        hotkey="L"
        variant="outline"
        size="sm"
        className="max-w-48 min-w-0 text-destructive"
        onClick={onRetry}
      >
        <RotateCw aria-hidden />
        <span className="truncate">Lists failed · Retry</span>
      </HotkeyButton>
    );
  }
  const sorted = lists.toSorted((a, b) => a.Position - b.Position);
  return (
    <Select
      value={chosen?.Id ?? null}
      onValueChange={(id) => {
        const list = lists.find((candidate) => candidate.Id === id);
        if (list) onChoose(list.Id);
      }}
    >
      <SelectTrigger
        aria-label="Shopping list"
        disabled={chosen === null}
        render={
          <HotkeyButton hotkey="L" variant="outline" size="sm" className="max-w-48 min-w-0" />
        }
      >
        <ShoppingCart aria-hidden />
        <span className="truncate">{chosen?.Name ?? "Lists…"}</span>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false} align="end">
        {sorted.map((list) => (
          <SelectItem key={list.Id} value={list.Id}>
            {list.Name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
