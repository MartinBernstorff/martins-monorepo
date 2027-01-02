import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import type { ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import { ComboboxList } from "#ui/components/ui/combobox.tsx";
import { Dialog, DialogPopup, DialogTitle } from "#ui/components/ui/dialog.tsx";
import { Input } from "#ui/components/ui/input.tsx";

export type SearchDialogProps<Item extends { key: string }> = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  placeholder: string;
  query: string;
  onQueryChange: (query: string) => void;
  items: readonly Item[];
  onPick: (item: Item) => void;
  status: ReactNode;
  children: (item: Item) => ReactNode;
};

export function SearchDialog<Item extends { key: string }>({
  open,
  onOpenChange,
  title,
  placeholder,
  query,
  onQueryChange,
  items,
  onPick,
  status,
  children,
}: SearchDialogProps<Item>) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        initialFocus={inputRef}
        showCloseButton={false}
        className="h-[min(36rem,80dvh)] max-w-2xl"
      >
        <HotkeysProvider scope="search-dialog" exclusive>
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <ComboboxPrimitive.Root<Item>
            inline
            open
            autoHighlight
            items={items}
            filteredItems={items}
            value={null}
            inputValue={query}
            itemToStringLabel={({ key }) => key}
            isItemEqualToValue={(item, other) => item.key === other.key}
            onInputValueChange={(next, { reason }) => {
              if (reason === "input-change") {
                onQueryChange(next);
              }
            }}
            onValueChange={(item) => {
              if (item !== null) {
                onPick(item);
              }
            }}
          >
            <div className="flex items-center gap-2 border-b p-2">
              <ComboboxPrimitive.Input
                ref={inputRef}
                aria-label={title}
                placeholder={placeholder}
                render={
                  <Input nativeInput className="border-transparent shadow-none before:hidden" />
                }
              />
              <HotkeyButton
                variant="ghost"
                size="sm"
                hotkey="Escape"
                onClick={() => {
                  onOpenChange(false);
                }}
              >
                Close
              </HotkeyButton>
            </div>
            <div className="min-h-0 flex-1">
              <ComboboxList aria-label={title}>
                {(item: Item) => (
                  <ComboboxPrimitive.Item
                    key={item.key}
                    value={item}
                    className="wrap-anywhere cursor-pointer rounded-md px-3 py-2 outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    {children(item)}
                  </ComboboxPrimitive.Item>
                )}
              </ComboboxList>
            </div>
            <output className="block min-h-9 border-t px-4 py-2 text-muted-foreground text-sm">
              {status}
            </output>
          </ComboboxPrimitive.Root>
        </HotkeysProvider>
      </DialogPopup>
    </Dialog>
  );
}
