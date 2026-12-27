import { Copy } from "lucide-react";
import { formatDebugEntry, useDebugLog } from "@/shared/lib/debug-log";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import type { ReviewSession } from "../model/review-session";

export function DebugPane({
  open,
  onOpenChange,
  session,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: ReviewSession;
}) {
  const log = useDebugLog();
  const state = JSON.stringify(
    {
      card: session.card?.cardId ?? null,
      error: session.error?.message ?? null,
      done: session.step !== null,
      ...session.debug,
    },
    null,
    2,
  );
  const lines = log.map((entry) => formatDebugEntry(entry));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-2 data-[side=right]:sm:max-w-lg">
        <SheetHeader className="pb-0">
          <SheetTitle>Debug</SheetTitle>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          <HotkeyButton
            hotkey="C"
            variant="outline"
            size="sm"
            className="self-start"
            onClick={() => {
              void navigator.clipboard.writeText(`${state}\n\n${lines.join("\n")}`);
            }}
          >
            <Copy aria-hidden />
            Copy
          </HotkeyButton>
          <section>
            <h3 className="mb-1 text-xs font-medium text-muted-foreground">State</h3>
            <pre className="rounded-lg bg-muted p-2 font-mono text-[11px] leading-snug whitespace-pre-wrap">
              {state}
            </pre>
          </section>
          <section>
            <h3 className="mb-1 text-xs font-medium text-muted-foreground">Log (newest first)</h3>
            <pre className="rounded-lg bg-muted p-2 font-mono text-[11px] leading-snug whitespace-pre-wrap">
              {lines.toReversed().join("\n")}
            </pre>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
