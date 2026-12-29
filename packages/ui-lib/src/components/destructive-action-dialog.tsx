import { HotkeysProvider } from "@tanstack/react-hotkeys";
import type { ReactNode } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "#ui/components/ui/alert-dialog.tsx";

export type DestructiveActionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  confirmTitle: ReactNode;
  confirmDescription: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: () => void;
};

export function DestructiveActionDialog({
  open,
  onOpenChange,
  confirmTitle,
  confirmDescription,
  confirmLabel,
  onConfirm,
}: DestructiveActionDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogPopup>
        <HotkeysProvider
          scope="destructive-action-confirmation"
          exclusive
          defaultOptions={{ hotkey: { ignoreInputs: false } }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{confirmDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <HotkeyButton
              hotkey="Escape"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </HotkeyButton>
            <HotkeyButton
              hotkey="Enter"
              variant="destructive"
              onClick={() => {
                onOpenChange(false);
                onConfirm();
              }}
            >
              {confirmLabel}
            </HotkeyButton>
          </AlertDialogFooter>
        </HotkeysProvider>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
