// oxlint-disable jsx-a11y/no-noninteractive-element-interactions -- only watches whether focus is inside
import { HotkeyButton, cn } from "@martins-monorepo/ui-lib";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, Ref, RefObject } from "react";

export type ComposerHandle = {
  settle: () => boolean;
  refocus: (startAt: ComposerStart) => void;
};
export type ComposerStart = "title" | "snooze";

export type ComposerFields = {
  message: string;
  title: RefObject<HTMLInputElement | null>;
  snooze: RefObject<HTMLInputElement | null>;
};

const isTabStop = (element: Element): element is HTMLElement =>
  element instanceof HTMLElement && element.tabIndex >= 0 && !element.matches(":disabled");

function WrapTab({ formRef }: { formRef: RefObject<HTMLFormElement | null> }) {
  const stops = () =>
    [...(formRef.current?.elements ?? [])].filter((element) => isTabStop(element));
  const options = (edge: 0 | -1) => ({
    ignoreInputs: false,
    enabled: () => document.activeElement === stops().at(edge),
  });
  useHotkey("Tab", () => stops().at(0)?.focus(), options(-1));
  useHotkey("Shift+Tab", () => stops().at(-1)?.focus(), options(0));
  return null;
}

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

function TakeFocus({ target }: { target: RefObject<HTMLInputElement | null> }) {
  useLayoutEffect(() => {
    const previous = document.activeElement;
    target.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [target]);
  return null;
}

export function Composer({
  ref,
  label,
  submitLabel,
  startAt,
  isTouched,
  problem,
  hint,
  children,
  onSave,
  onClose,
}: {
  ref: Ref<ComposerHandle>;
  label: string;
  submitLabel: string;
  startAt: ComposerStart;
  isTouched: boolean;
  problem: string | undefined;
  hint?: string | undefined;
  children: (fields: ComposerFields) => ReactNode;
  onSave: () => void;
  onClose: () => void;
}) {
  const [hasFocus, setHasFocus] = useState(true);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLInputElement>(null);
  const snooze = useRef<HTMLInputElement>(null);
  const message = useId();
  const shownProblem = isSubmitted ? problem : undefined;

  const save = () => {
    setIsSubmitted(true);
    if (problem !== undefined) {
      return false;
    }
    onSave();
    return true;
  };
  const refocus = (start: ComposerStart) => {
    const target = start === "snooze" ? snooze : title;
    target.current?.focus();
  };
  useImperativeHandle(ref, () => ({
    settle: () => {
      const isSettled = !isTouched || save();
      if (!isSettled) {
        refocus("title");
      }
      return isSettled;
    },
    refocus,
  }));

  return (
    <HotkeysProvider scope="composer" exclusive={hasFocus}>
      <WrapTab formRef={formRef} />
      <SubmitAnywhere formRef={formRef} />
      <dialog
        open
        aria-label={label}
        data-docked-bottom
        className="fixed inset-x-0 top-auto bottom-0 z-50 m-0 w-full max-w-none rounded-t-2xl border-t bg-popover text-popover-foreground shadow-2xl sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-[32rem] sm:-translate-x-1/2 sm:rounded-2xl sm:border"
        onFocus={() => {
          setHasFocus(true);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setHasFocus(false);
          }
        }}
      >
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-2 p-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (save()) {
              onClose();
            }
          }}
        >
          {children({ message, title, snooze })}
          <div className="flex items-center gap-2">
            <p
              id={message}
              aria-live="polite"
              className={cn(
                "me-auto line-clamp-2 min-h-4 min-w-0 px-1 text-xs",
                shownProblem === undefined
                  ? "text-muted-foreground"
                  : "text-destructive-foreground",
              )}
            >
              {shownProblem ?? hint}
            </p>
            <HotkeyButton type="button" variant="outline" hotkey="Escape" onClick={onClose}>
              Cancel
            </HotkeyButton>
            <HotkeyButton type="submit" hotkey="Enter">
              {submitLabel}
            </HotkeyButton>
          </div>
          <TakeFocus target={startAt === "snooze" ? snooze : title} />
        </form>
      </dialog>
    </HotkeysProvider>
  );
}
