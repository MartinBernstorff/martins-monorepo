import { formatForDisplay, useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";
import { useRef, useState, type ComponentProps } from "react";
import { cn } from "@/shared/lib/utils";
import { Button } from "./button";
import { Kbd } from "./kbd";

const POPUP_SELECTOR = "[role=listbox], [role=menu], [role=dialog], [role=alertdialog]";

function isBehindFocusedPopup(button: HTMLButtonElement | null): boolean {
  const focused = document.activeElement;
  const popup = focused instanceof Element ? focused.closest(POPUP_SELECTOR) : null;
  return popup !== null && (button === null || !popup.contains(button));
}

type HotkeyButtonProps = ComponentProps<typeof Button> & {
  hotkey: Hotkey;
  alternativeHotkeys?: readonly Hotkey[];
  kbdClassName?: string;
  showHotkeyHint?: boolean;
  ignoreInputs?: boolean;
  hotkeyEnabled?: boolean;
};

const NO_HOTKEYS: readonly Hotkey[] = [];

export function HotkeyButton({
  hotkey,
  alternativeHotkeys = NO_HOTKEYS,
  kbdClassName,
  showHotkeyHint = true,
  ignoreInputs,
  hotkeyEnabled = true,
  className,
  children,
  disabled,
  ref: forwardedRef,
  ...props
}: HotkeyButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [pressed, setPressed] = useState(false);
  const enabled = disabled !== true && hotkeyEnabled;
  const hotkeys = [hotkey, ...alternativeHotkeys];
  const inputOptions = ignoreInputs === undefined ? {} : { ignoreInputs };

  useHotkeys(
    hotkeys.map((key) => ({
      hotkey: key,
      callback: () => {
        if (isBehindFocusedPopup(ref.current)) return;
        setPressed(true);
      },
    })),
    { enabled, ...inputOptions, requireReset: true, conflictBehavior: "allow" },
  );
  useHotkeys(
    hotkeys.map((key) => ({
      hotkey: key,
      callback: () => {
        if (!pressed) return;
        setPressed(false);
        ref.current?.click();
      },
    })),
    { enabled, ...inputOptions, eventType: "keyup", conflictBehavior: "allow" },
  );

  return (
    <Button
      ref={(node) => {
        ref.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      disabled={disabled}
      data-hotkey-pressed={pressed ? "" : undefined}
      className={cn(
        "data-hotkey-pressed:translate-y-px data-hotkey-pressed:brightness-90",
        className,
      )}
      {...props}
    >
      {children}
      {showHotkeyHint && <Kbd className={kbdClassName}>{formatForDisplay(hotkey)}</Kbd>}
    </Button>
  );
}
