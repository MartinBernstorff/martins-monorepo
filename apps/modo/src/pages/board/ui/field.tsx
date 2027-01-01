import { useId } from "react";
import type { ReactNode } from "react";

export type FieldControl = {
  id: string;
  "aria-describedby": string;
  "aria-invalid": true | undefined;
};

export function Field({
  label,
  problem,
  hint,
  children,
}: {
  label: string;
  problem?: string | undefined;
  hint?: string | undefined;
  children: (control: FieldControl) => ReactNode;
}) {
  const id = useId();
  const messageId = `${id}-message`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium text-sm">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": messageId,
        "aria-invalid": problem === undefined ? undefined : true,
      })}
      <p
        id={messageId}
        aria-live="polite"
        className={`min-h-4 text-xs ${problem === undefined ? "text-muted-foreground" : "text-destructive-foreground"}`}
      >
        {problem ?? hint}
      </p>
    </div>
  );
}
