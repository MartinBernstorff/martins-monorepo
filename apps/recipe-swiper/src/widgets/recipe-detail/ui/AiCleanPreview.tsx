import { Check, LoaderCircle, RotateCcw, Settings, Sparkles, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { RecipeText } from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import {
  replacesDirections,
  replacesIngredients,
  useCleanTarget,
  type AiCleanState,
  type CleanTarget,
} from "../model/ai-clean";
import { Directions, Ingredients, Section } from "@/entities/recipe";

type Version = "before" | "after";

export function AiCleanPreview({
  state,
  original,
  onRun,
  onDiscard,
  onCommit,
  onOpenSettings,
}: {
  state: Exclude<AiCleanState, { status: "closed" }>;
  original: { ingredients: RecipeText | null; directions: RecipeText | null };
  onRun: (target: CleanTarget) => void;
  onDiscard: () => void;
  onCommit: () => void;
  onOpenSettings: (() => void) | null;
}) {
  const target = useCleanTarget();
  const saving = state.status === "cleaned" && state.saving;
  const [version, setVersion] = useState<Version>("after");
  const cleaned = state.status === "cleaned";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <Sparkles className="size-5 text-primary" aria-hidden />
        <h2 className="flex-1 text-lg font-semibold">AI clean</h2>
        <fieldset className="flex gap-1">
          <legend className="sr-only">Version</legend>
          <VersionButton
            hotkey="B"
            selected={version === "before"}
            disabled={!cleaned || saving}
            onClick={() => {
              setVersion("before");
            }}
          >
            Before
          </VersionButton>
          <VersionButton
            hotkey="A"
            selected={version === "after"}
            disabled={!cleaned || saving}
            onClick={() => {
              setVersion("after");
            }}
          >
            After
          </VersionButton>
        </fieldset>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {state.status === "cleaned" ? (
          <Texts
            {...(version === "after"
              ? afterClean(original, state.cleaned, state.target)
              : original)}
          />
        ) : (
          <Status state={state} target={target} onRun={onRun} onOpenSettings={onOpenSettings} />
        )}
      </div>

      <footer className="flex shrink-0 gap-3 border-t px-4 pt-3 pb-6">
        <HotkeyButton
          hotkey="Escape"
          variant="outline"
          className="h-14 flex-1 rounded-2xl text-base"
          disabled={saving}
          onClick={onDiscard}
        >
          <X className="size-5" aria-hidden />
          Discard
        </HotkeyButton>
        <HotkeyButton
          hotkey="Enter"
          className="h-14 flex-1 rounded-2xl text-base"
          kbdClassName="bg-primary-foreground/20 text-primary-foreground"
          disabled={!cleaned || saving}
          onClick={onCommit}
        >
          {saving ? (
            <LoaderCircle className="size-5 animate-spin" aria-hidden />
          ) : (
            <Check className="size-5" aria-hidden />
          )}
          {saving ? "Saving…" : "Commit"}
        </HotkeyButton>
      </footer>
    </div>
  );
}

function VersionButton({
  hotkey,
  selected,
  disabled,
  onClick,
  children,
}: {
  hotkey: "A" | "B";
  selected: boolean;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <HotkeyButton
      hotkey={hotkey}
      size="sm"
      variant={selected ? "secondary" : "ghost"}
      aria-pressed={selected}
      disabled={disabled}
      className={cn(!selected && "text-muted-foreground")}
      onClick={onClick}
    >
      {children}
    </HotkeyButton>
  );
}

function afterClean(
  original: { ingredients: RecipeText | null; directions: RecipeText | null },
  cleaned: { ingredients: RecipeText | null; directions: RecipeText | null },
  target: CleanTarget,
) {
  return {
    ingredients: replacesIngredients(target) ? cleaned.ingredients : original.ingredients,
    directions: replacesDirections(target) ? cleaned.directions : original.directions,
  };
}

const TARGET_OPTIONS = [
  { value: "ingredients", label: "Ingredients", hotkey: "1" },
  { value: "both", label: "Both", hotkey: "2" },
  { value: "directions", label: "Directions", hotkey: "3" },
] as const satisfies readonly { value: CleanTarget; label: string; hotkey: "1" | "2" | "3" }[];

function Texts({
  ingredients,
  directions,
}: {
  ingredients: RecipeText | null;
  directions: RecipeText | null;
}) {
  return (
    <div className="flex flex-col gap-6 px-5 pt-5 pb-8">
      {ingredients && (
        <Section title="Ingredients">
          <Ingredients text={ingredients} />
        </Section>
      )}
      {directions && (
        <Section title="Directions">
          <Directions text={directions} />
        </Section>
      )}
    </div>
  );
}

function Status({
  state,
  target,
  onRun,
  onOpenSettings,
}: {
  state: Exclude<AiCleanState, { status: "closed" | "cleaned" }>;
  target: CleanTarget;
  onRun: (target: CleanTarget) => void;
  onOpenSettings: (() => void) | null;
}) {
  switch (state.status) {
    case "cleaning":
      return (
        <StatusBox>
          <LoaderCircle className="size-8 animate-spin text-muted-foreground" aria-hidden />
          <p>Claude is sorting the recipe into sub-recipes…</p>
        </StatusBox>
      );
    case "missingKey":
      return (
        <StatusBox>
          <p>AI clean uses your own Anthropic API key. Add one in Settings.</p>
          {onOpenSettings && (
            <HotkeyButton hotkey="S" onClick={onOpenSettings}>
              <Settings aria-hidden />
              Open settings
            </HotkeyButton>
          )}
        </StatusBox>
      );
    case "choosing":
      return (
        <StatusBox>
          <p>Which texts should the clean replace? It saves them to the recipe.</p>
          <fieldset className="flex w-full max-w-xs gap-1 rounded-xl bg-muted p-1">
            <legend className="sr-only">Replace</legend>
            {TARGET_OPTIONS.map((option) => (
              <HotkeyButton
                key={option.value}
                hotkey={option.hotkey}
                size="sm"
                variant={option.value === target ? "outline" : "ghost"}
                aria-pressed={option.value === target}
                className={cn("flex-1", option.value !== target && "text-muted-foreground")}
                onClick={() => {
                  onRun(option.value);
                }}
              >
                {option.label}
              </HotkeyButton>
            ))}
          </fieldset>
          <HotkeyButton
            hotkey="C"
            onClick={() => {
              onRun(target);
            }}
          >
            <Sparkles aria-hidden />
            Run AI clean
          </HotkeyButton>
        </StatusBox>
      );
    case "failed":
      return (
        <StatusBox>
          <p>{state.message}</p>
          <HotkeyButton
            hotkey="R"
            onClick={() => {
              onRun(target);
            }}
          >
            <RotateCcw aria-hidden />
            Try again
          </HotkeyButton>
        </StatusBox>
      );
  }
}

function StatusBox({ children }: { children: ReactNode }) {
  return (
    <output className="flex flex-col items-center gap-4 px-6 py-16 text-center text-muted-foreground">
      {children}
    </output>
  );
}
