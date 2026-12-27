import { Trash2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { clearAiCache, useAiCacheEntryCount } from "@/shared/lib/ai-cache";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import {
  saveAmountsInSteps,
  saveRewriteOnView,
  useAmountsInSteps,
  useRewriteOnView,
} from "@/widgets/recipe-detail";

export function AiViewSettings() {
  const rewriteOn = useRewriteOnView();
  const amountsOn = useAmountsInSteps();
  const cached = useAiCacheEntryCount();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">AI in the recipe view</legend>
      <Toggle
        hotkey="9"
        on={rewriteOn}
        title="Rewrite recipes with AI"
        description="Claude Sonnet rewrites the recipe you open with the AI clean prompt below. Kept on this device; the recipe is not changed."
        onChange={saveRewriteOnView}
      />
      <Toggle
        hotkey="0"
        on={amountsOn}
        title="Show amounts in steps"
        description="Claude Haiku finds the ingredients each step uses, and the step shows their amounts."
        onChange={saveAmountsInSteps}
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-muted-foreground">
          {cached === 0
            ? "No AI answers kept on this device."
            : `${cached} AI ${cached === 1 ? "answer" : "answers"} kept on this device.`}
        </span>
        <HotkeyButton
          type="button"
          hotkey="Shift+8"
          ignoreInputs
          variant="outline"
          size="sm"
          disabled={cached === 0}
          onClick={clearAiCache}
        >
          <Trash2 aria-hidden />
          Clear
        </HotkeyButton>
      </div>
    </fieldset>
  );
}

function Toggle({
  hotkey,
  on,
  title,
  description,
  onChange,
}: {
  hotkey: "9" | "0";
  on: boolean;
  title: string;
  description: string;
  onChange: (on: boolean) => void;
}) {
  return (
    <HotkeyButton
      type="button"
      hotkey={hotkey}
      variant="outline"
      role="switch"
      aria-checked={on}
      className="h-auto justify-start gap-3 rounded-xl px-3 py-2 text-left font-normal whitespace-normal"
      onClick={() => {
        onChange(!on);
      }}
    >
      <span className="flex flex-1 flex-col">
        <span className="font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{description}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-full transition-colors",
          on ? "bg-emerald-500" : "bg-muted-foreground/30",
        )}
      >
        <span
          className={cn(
            "absolute top-0.5 left-0.5 size-4 rounded-full bg-white transition-transform",
            on && "translate-x-4",
          )}
        />
      </span>
    </HotkeyButton>
  );
}
