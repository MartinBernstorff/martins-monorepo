import {
  HotkeysProvider,
  useFormatForAria,
  useFormatForDisplay,
  useHotkey,
} from "@tanstack/react-hotkeys";
import type { HotkeyChord } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import type { ComponentProps } from "react";

import { ContextMenuItem, ContextMenuPopup } from "#ui/components/ui/context-menu.tsx";
import { Kbd } from "#ui/components/ui/kbd.tsx";
import { useIsMobile } from "#ui/hooks/use-is-mobile.ts";

export function HotkeyContextMenuPopup({
  children,
  ...props
}: ComponentProps<typeof ContextMenuPopup>) {
  return (
    <ContextMenuPopup {...props}>
      <HotkeysProvider scope="context-menu" exclusive>
        {children}
      </HotkeysProvider>
    </ContextMenuPopup>
  );
}

export type HotkeyContextMenuItemProps = Omit<ComponentProps<typeof ContextMenuItem>, "ref"> & {
  hotkey: HotkeyChord;
};

export function HotkeyContextMenuItem({ hotkey, children, ...props }: HotkeyContextMenuItemProps) {
  const ref = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const formatForDisplay = useFormatForDisplay();
  const formatForAria = useFormatForAria();
  useHotkey(
    hotkey,
    () => {
      ref.current?.click();
    },
    { requireReset: true, capture: true, ignoreInputs: false },
  );
  return (
    <ContextMenuItem ref={ref} aria-keyshortcuts={formatForAria(hotkey)} {...props}>
      {children}
      {isMobile ? undefined : (
        <Kbd aria-hidden="true" className="ms-auto">
          {formatForDisplay(hotkey)}
        </Kbd>
      )}
    </ContextMenuItem>
  );
}
