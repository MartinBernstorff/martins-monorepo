import { tableMarkdown } from "@martins-monorepo/course-format";
import { Button, HotkeyButton } from "@martins-monorepo/ui-lib";
import { createContext, use, useEffect, useState } from "react";

import { copyText } from "../../../shared/lib/index.ts";
import type { TableHotkeys } from "../model/table-hotkeys.ts";

const LABELS = {
  idle: "Copy as Markdown",
  copied: "Copied",
  failed: "Couldn't copy",
} as const;

export const TableHotkeysContext = createContext<TableHotkeys>(new Map());

export function CopyTableButton({
  head,
  rows,
}: {
  head: readonly string[];
  rows: readonly (readonly string[])[];
}) {
  const hotkey = use(TableHotkeysContext).get(head);
  const [result, setResult] = useState<{ status: "copied" | "failed" }>();

  useEffect(() => {
    if (result === undefined) {
      return;
    }
    const timer = setTimeout(() => {
      setResult(undefined);
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [result]);

  const copy = async () => {
    try {
      await copyText(tableMarkdown({ head, rows }));
      setResult({ status: "copied" });
    } catch {
      setResult({ status: "failed" });
    }
  };
  const props = {
    variant: "ghost",
    size: "xs",
    className: "-ml-0.5 self-start text-muted-foreground",
    onClick: () => {
      void copy();
    },
    children: (
      <span aria-live="polite" className="min-w-[8.75em] text-left">
        {LABELS[result?.status ?? "idle"]}
      </span>
    ),
  } as const;
  return hotkey === undefined ? <Button {...props} /> : <HotkeyButton {...props} hotkey={hotkey} />;
}
