import { Button, HotkeyButton, cn } from "@martins-monorepo/ui-lib";
import type { ReactNode } from "react";

import { digitHotkey } from "../../../shared/lib/index.ts";
import { InlineText } from "./prose.tsx";

export type ExerciseProps<T> = { exercise: T; active: boolean; onDone: () => void };

export type ChoiceMark = "none" | "selected" | "right" | "wrong";

const MARKS: Record<ChoiceMark, string> = {
  none: "",
  selected: "border-primary bg-accent inset-ring inset-ring-primary dark:bg-accent",
  right: "border-success bg-success/10 inset-ring inset-ring-success dark:bg-success/16",
  wrong: "border-destructive bg-destructive/8 dark:bg-destructive/16",
};

export function ExerciseCard({ prompt, children }: { prompt: string; children: ReactNode }) {
  return (
    <section
      aria-label="Exercise"
      className="flex min-w-0 flex-col gap-3 rounded-xl border bg-card p-4 shadow-card sm:p-5"
    >
      <p className="max-w-[65ch] font-semibold">
        <InlineText text={prompt} />
      </p>
      {children}
    </section>
  );
}

export function ChoiceButton({
  text,
  index,
  mark,
  active,
  disabled = false,
  compact = false,
  onClick,
}: {
  text: string;
  index: number;
  mark: ChoiceMark;
  active: boolean;
  disabled?: boolean;
  compact?: boolean;
  onClick: () => void;
}) {
  const hotkey = digitHotkey(index);
  const props = {
    variant: "outline",
    disabled,
    onClick,
    "aria-pressed": mark !== "none",
    className: cn(
      "h-auto whitespace-normal text-left font-normal disabled:opacity-100 sm:h-auto",
      compact ? "justify-start py-1" : "w-full justify-between py-2 sm:text-base",
      MARKS[mark],
    ),
    children: (
      <span>
        <InlineText text={text} />
      </span>
    ),
  } as const;
  return hotkey === undefined ? (
    <Button {...props} />
  ) : (
    <HotkeyButton {...props} hotkey={hotkey} hotkeyEnabled={active} />
  );
}

export function Feedback({
  verdict,
  children,
}: {
  verdict?: boolean | undefined;
  children?: ReactNode;
}) {
  return (
    <div
      aria-live="polite"
      className={cn(
        "flex min-h-6 max-w-[65ch] flex-col gap-1",
        verdict !== undefined && "rounded-lg px-4 py-3",
        verdict === true && "bg-success/10",
        verdict === false && "bg-destructive/8",
      )}
    >
      {verdict === undefined ? undefined : (
        <strong className={verdict ? "text-success-foreground" : "text-destructive-foreground"}>
          {verdict ? "Correct." : "Not quite."}
        </strong>
      )}
      {children}
    </div>
  );
}
