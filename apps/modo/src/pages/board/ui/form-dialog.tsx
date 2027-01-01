import {
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  HotkeyButton,
} from "@martins-monorepo/ui-lib";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { useRef } from "react";
import type { ReactNode, RefObject } from "react";

import { FocusAtOnce } from "./focus-at-once.tsx";

function SubmitAnywhere({ formRef }: { formRef: RefObject<HTMLFormElement | null> }) {
  useHotkey(
    "Mod+Enter",
    () => {
      formRef.current?.requestSubmit();
    },
    { requireReset: true },
  );
  return null;
}

export function FormDialog({
  title,
  submitLabel,
  isDestructive = false,
  initialFocus,
  extraAction,
  children,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  isDestructive?: boolean;
  initialFocus: RefObject<HTMLInputElement | null>;
  extraAction?: ReactNode;
  children: ReactNode;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) {
          onClose();
        }
      }}
    >
      <DialogPopup initialFocus={initialFocus} showCloseButton={false}>
        <HotkeysProvider scope="form-dialog" exclusive>
          <SubmitAnywhere formRef={formRef} />
          <form
            ref={formRef}
            noValidate
            className="flex min-h-0 flex-col"
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
            </DialogHeader>
            <DialogPanel className="flex flex-col gap-2">{children}</DialogPanel>
            <DialogFooter>
              {extraAction === undefined ? undefined : (
                <div className="sm:me-auto">{extraAction}</div>
              )}
              <HotkeyButton type="button" variant="outline" hotkey="Escape" onClick={onClose}>
                Cancel
              </HotkeyButton>
              <HotkeyButton
                type="submit"
                variant={isDestructive ? "destructive" : "default"}
                hotkey="Enter"
              >
                {submitLabel}
              </HotkeyButton>
            </DialogFooter>
            <FocusAtOnce target={initialFocus} />
          </form>
        </HotkeysProvider>
      </DialogPopup>
    </Dialog>
  );
}
