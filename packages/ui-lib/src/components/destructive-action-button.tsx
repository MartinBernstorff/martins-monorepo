import { useState } from "react";

import { HotkeyButton } from "#ui/components/hotkey-button.tsx";
import type { HotkeyButtonProps } from "#ui/components/hotkey-button.tsx";
import { DestructiveActionDialog } from "#ui/components/destructive-action-dialog.tsx";
import type { DestructiveActionDialogProps } from "#ui/components/destructive-action-dialog.tsx";

export type DestructiveActionButtonProps = Omit<HotkeyButtonProps, "variant" | "onClick"> &
  Omit<DestructiveActionDialogProps, "open" | "onOpenChange"> & {
    variant?: "destructive" | "destructive-ghost";
  };

export function DestructiveActionButton({
  confirmTitle,
  confirmDescription,
  confirmLabel,
  onConfirm,
  variant = "destructive",
  ...props
}: DestructiveActionButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <HotkeyButton
        variant={variant}
        onClick={() => {
          setIsOpen(true);
        }}
        {...props}
      />
      <DestructiveActionDialog
        open={isOpen}
        onOpenChange={setIsOpen}
        confirmTitle={confirmTitle}
        confirmDescription={confirmDescription}
        confirmLabel={confirmLabel}
        onConfirm={onConfirm}
      />
    </>
  );
}
