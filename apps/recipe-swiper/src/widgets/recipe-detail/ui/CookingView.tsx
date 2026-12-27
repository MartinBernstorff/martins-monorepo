import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Pencil,
  Settings,
  Sparkles,
  Star,
  X,
} from "lucide-react";
import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import {
  photoUrl,
  recipeSections,
  recipeSteps,
  stars,
  StepNumberSchema,
  totalMinutes,
  type Recipe,
  type StepAmount,
  type StepNumber,
  type StepSection,
} from "@/entities/recipe";
import {
  MAX_RATING,
  type AnthropicApiKey,
  type Minutes,
  type Rating,
  type RecipeText,
} from "@/shared/api";
import { formatMinutes } from "@/shared/lib/format-minutes";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { useShownTexts, useStepAmounts, type RewriteState } from "../model/recipe-ai";
import {
  MAX_SPLIT,
  MIN_SPLIT,
  saveRewriteOnView,
  saveSplit,
  saveTextsShown,
  SplitSchema,
  useAmountsInSteps,
  useRewriteOnView,
  useSplit,
  useTextsShown,
  type Split,
  type TextsShown,
} from "../model/view-settings";
import { ActionMenu, MenuGroup, MenuItem } from "./ActionMenu";
import { MenuOpenContext } from "./menu-context";

const TEXTS_SHOWN_OPTIONS = [
  { value: "ingredients", label: "Ingredients", hotkey: "1" },
  { value: "both", label: "Both", hotkey: "2" },
  { value: "directions", label: "Directions", hotkey: "3" },
] as const satisfies readonly { value: TextsShown; label: string; hotkey: "1" | "2" | "3" }[];

const SECTION_TINTS = [
  "bg-amber-400/12",
  "bg-emerald-400/12",
  "bg-sky-400/12",
  "bg-violet-400/12",
  "bg-rose-400/12",
] as const;

function tint(namedIndex: number): string {
  return SECTION_TINTS[namedIndex % SECTION_TINTS.length] ?? "";
}

function tintAt(sections: readonly Pick<StepSection, "name">[], position: number): string {
  if ((sections[position]?.name ?? null) === null) return "";
  return tint(sections.slice(0, position).filter((section) => section.name !== null).length);
}

const SWIPE_DISTANCE = 60;

export function CookingView({
  recipe,
  apiKey,
  actions,
  canClean,
  onEdit,
  onClean,
  onOpenSettings,
  onClose,
}: {
  recipe: Recipe;
  apiKey: AnthropicApiKey | null;
  actions: ReactNode;
  canClean: boolean;
  onEdit: () => void;
  onClean: () => void;
  onOpenSettings: (() => void) | null;
  onClose: () => void;
}) {
  const shown = useTextsShown();
  const savedSplit = useSplit();
  const rewriteOn = useRewriteOnView();
  const amountsOn = useAmountsInSteps();
  const { texts, rewrite } = useShownTexts(recipe, apiKey, rewriteOn);
  const steps = texts.directions === null ? [] : recipeSteps(texts.directions);
  const stepCount = steps.reduce((count, section) => count + section.steps.length, 0);
  const amounts = useStepAmounts({
    texts,
    steps,
    apiKey,
    enabled: amountsOn && rewrite.status !== "rewriting",
  });

  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => {
    setMenuOpen(false);
  };
  const [current, setCurrent] = useState<{
    directions: RecipeText | null;
    step: StepNumber;
  } | null>(null);
  const currentStep = current?.directions === texts.directions ? current.step : null;
  const [dragSplit, setDragSplit] = useState<Split | null>(null);
  const split = dragSplit ?? savedSplit;

  const bodyRef = useRef<HTMLDivElement>(null);
  const directionsRef = useRef<HTMLDivElement>(null);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);

  const both = shown === "both";

  function pickStep(step: StepNumber | null): void {
    setCurrent(step === null ? null : { directions: texts.directions, step });
    if (step === null) return;
    directionsRef.current
      ?.querySelector(`[data-step="${step}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  function moveStep(by: 1 | -1): void {
    if (stepCount === 0) return;
    const from = currentStep ?? (by === 1 ? 0 : stepCount + 1);
    pickStep(StepNumberSchema.parse(Math.min(stepCount, Math.max(1, from + by))));
  }

  function onBodyPointerDown(event: PointerEvent<HTMLDivElement>): void {
    swipeStart.current = { x: event.clientX, y: event.clientY };
  }

  function onBodyPointerUp(event: PointerEvent<HTMLDivElement>): void {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (start === null || both) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dy) > Math.abs(dx)) return;
    saveTextsShown(dx < 0 ? "directions" : "ingredients");
  }

  function splitAt(clientY: number): Split | null {
    const rect = bodyRef.current?.getBoundingClientRect();
    if (!rect || rect.height === 0) return null;
    const ratio = (clientY - rect.top) / rect.height;
    return SplitSchema.parse(Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, ratio)));
  }

  return (
    <>
      <div
        ref={bodyRef}
        className={cn("relative min-h-0 flex-1 overflow-hidden", both && "flex flex-col")}
        onPointerDown={onBodyPointerDown}
        onPointerUp={onBodyPointerUp}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
      >
        <div
          className={cn(
            "overflow-y-auto overscroll-contain px-4 pt-4",
            both
              ? "shrink-0 pb-3"
              : "absolute inset-0 pb-24 transition-transform duration-200 ease-out",
            !both && shown === "directions" && "-translate-x-full",
          )}
          style={both ? { height: `${split * 100}%` } : undefined}
        >
          <RewriteStatus rewrite={rewrite} />
          {texts.ingredients ? (
            <IngredientList text={texts.ingredients} />
          ) : (
            <p className="text-muted-foreground">No ingredients.</p>
          )}
        </div>

        {both && (
          <div
            aria-hidden
            className="flex h-5 shrink-0 cursor-row-resize touch-none items-center justify-center border-y bg-muted/50 hover:bg-muted"
            onPointerDown={(event) => {
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              setDragSplit(splitAt(event.clientY));
            }}
            onPointerMove={(event) => {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              setDragSplit(splitAt(event.clientY));
            }}
            onPointerUp={(event) => {
              event.stopPropagation();
              const next = splitAt(event.clientY);
              if (next !== null) saveSplit(next);
              setDragSplit(null);
            }}
          >
            <span className="h-1 w-9 rounded-full bg-muted-foreground/40" />
          </div>
        )}

        <div
          ref={directionsRef}
          className={cn(
            "overflow-y-auto overscroll-contain px-4 pt-4 pb-24",
            both ? "min-h-0 flex-1" : "absolute inset-0 transition-transform duration-200 ease-out",
            !both && shown === "ingredients" && "translate-x-full",
          )}
        >
          <TitleBlock recipe={recipe} />
          <RewriteStatus rewrite={rewrite} />
          {steps.length > 0 ? (
            <StepList
              sections={steps}
              amounts={amounts}
              currentStep={currentStep}
              onPick={(step) => {
                pickStep(step === currentStep ? null : step);
              }}
            />
          ) : (
            <p className="text-muted-foreground">No directions.</p>
          )}
          <Extras recipe={recipe} />
        </div>
      </div>

      <ActionMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <MenuGroup>
          <fieldset className="flex gap-1 rounded-xl bg-muted p-1">
            <legend className="sr-only">Show</legend>
            {TEXTS_SHOWN_OPTIONS.map((option) => (
              <HotkeyButton
                key={option.value}
                hotkey={option.hotkey}
                variant={option.value === shown ? "outline" : "ghost"}
                aria-pressed={option.value === shown}
                className={cn(
                  "h-10 flex-1 rounded-lg",
                  option.value !== shown && "text-muted-foreground",
                )}
                onClick={() => {
                  saveTextsShown(option.value);
                  closeMenu();
                }}
              >
                {option.label}
              </HotkeyButton>
            ))}
          </fieldset>
        </MenuGroup>

        {actions && (
          <MenuGroup>
            <MenuOpenContext value={setMenuOpen}>{actions}</MenuOpenContext>
          </MenuGroup>
        )}

        <MenuGroup>
          <div className="grid grid-cols-2 gap-1">
            <MenuItem
              hotkey="ArrowUp"
              disabled={stepCount === 0}
              onClick={() => {
                moveStep(-1);
                closeMenu();
              }}
            >
              <ArrowUp aria-hidden />
              Previous step
            </MenuItem>
            <MenuItem
              hotkey="ArrowDown"
              disabled={stepCount === 0}
              onClick={() => {
                moveStep(1);
                closeMenu();
              }}
            >
              <ArrowDown aria-hidden />
              Next step
            </MenuItem>
          </div>
        </MenuGroup>

        <MenuGroup>
          <MenuItem
            hotkey="W"
            role="switch"
            aria-checked={rewriteOn}
            className="h-auto min-h-12 py-2"
            kbdClassName=""
            onClick={() => {
              saveRewriteOnView(!rewriteOn);
            }}
          >
            <Sparkles aria-hidden />
            <span className="flex flex-1 flex-col text-left">
              Rewrite with AI
              <span className="text-xs whitespace-normal text-muted-foreground">
                On this device only. The recipe is not changed.
              </span>
            </span>
            <Switch on={rewriteOn} />
          </MenuItem>
          {canClean && (
            <MenuItem
              hotkey="C"
              onClick={() => {
                closeMenu();
                onClean();
              }}
            >
              <Sparkles aria-hidden />
              AI clean…
            </MenuItem>
          )}
          <MenuItem
            hotkey="E"
            onClick={() => {
              closeMenu();
              onEdit();
            }}
          >
            <Pencil aria-hidden />
            Edit
          </MenuItem>
          {onOpenSettings && (
            <MenuItem
              hotkey="S"
              onClick={() => {
                closeMenu();
                onOpenSettings();
              }}
            >
              <Settings aria-hidden />
              Settings
            </MenuItem>
          )}
          <MenuItem hotkey="Escape" hotkeyEnabled={!menuOpen} onClick={onClose}>
            <X aria-hidden />
            Close
          </MenuItem>
        </MenuGroup>
      </ActionMenu>
    </>
  );
}

function Switch({ on }: { on: boolean }) {
  return (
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
  );
}

function RewriteStatus({ rewrite }: { rewrite: RewriteState }) {
  const text = ((): string | null => {
    switch (rewrite.status) {
      case "off":
        return null;
      case "missingKey":
        return "Add an Anthropic API key in Settings to rewrite with AI.";
      case "rewriting":
        return "Rewriting with AI…";
      case "failed":
        return `AI rewrite failed. ${rewrite.message}`;
      case "rewritten":
        return "AI rewrite · not saved";
    }
  })();
  if (text === null) return null;
  return (
    <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Sparkles
        className={cn("size-3.5 shrink-0", rewrite.status === "rewriting" && "animate-pulse")}
        aria-hidden
      />
      {text}
    </p>
  );
}

function IngredientList({ text }: { text: RecipeText }) {
  return (
    <div className="flex flex-col gap-2">
      {recipeSections(text).map((section, position, sections) => {
        const sectionTint = tintAt(sections, position);
        return (
          // oxlint-disable-next-line react/no-array-index-key
          <section key={position} className={cn("-mx-3 rounded-xl px-3 py-1", sectionTint)}>
            {section.name !== null && (
              <h3 className="pt-1 text-base font-semibold">{section.name}</h3>
            )}
            <ul>
              {section.lines.map((line, index) =>
                line === "" ? (
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={index} aria-hidden className="h-2" />
                ) : (
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={index} className="border-b border-foreground/5 py-1.5 last:border-b-0">
                    {line}
                  </li>
                ),
              )}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function StepList({
  sections,
  amounts,
  currentStep,
  onPick,
}: {
  sections: readonly StepSection[];
  amounts: readonly StepAmount[];
  currentStep: StepNumber | null;
  onPick: (step: StepNumber) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {sections.map((section, position) => {
        const sectionTint = tintAt(sections, position);
        return (
          // oxlint-disable-next-line react/no-array-index-key
          <section key={position} className={cn("-mx-3 rounded-xl px-1 py-1", sectionTint)}>
            {section.name !== null && (
              <h3 className="px-2 pt-1 text-base font-semibold">{section.name}</h3>
            )}
            <ol>
              {section.steps.map((step) => (
                <li key={step.number} data-step={step.number}>
                  <button
                    type="button"
                    aria-current={step.number === currentStep ? "step" : undefined}
                    className={cn(
                      "flex w-full gap-3 rounded-lg px-2 py-2 text-left leading-relaxed transition-colors outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring",
                      step.number === currentStep &&
                        "bg-background ring-2 ring-foreground hover:bg-background",
                      currentStep !== null && step.number < currentStep && "text-muted-foreground",
                    )}
                    onClick={() => {
                      onPick(step.number);
                    }}
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground/8 text-xs font-semibold tabular-nums",
                        step.number === currentStep && "bg-foreground text-background",
                      )}
                    >
                      {step.number}
                    </span>
                    <span className="min-w-0 flex-1">
                      <StepText
                        text={step.text}
                        amounts={amounts.filter((amount) => amount.step === step.number)}
                      />
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

function StepText({
  text,
  amounts,
}: {
  text: RecipeText;
  amounts: readonly StepAmount[];
}): ReactNode {
  const marks: { end: number; amount: RecipeText }[] = [];
  const taken: { start: number; end: number }[] = [];
  for (const amount of amounts) {
    let start = text.indexOf(amount.text);
    while (
      start !== -1 &&
      taken.some((range) => start < range.end && start + amount.text.length > range.start)
    )
      start = text.indexOf(amount.text, start + 1);
    if (start === -1) continue;
    const end = start + amount.text.length;
    taken.push({ start, end });
    marks.push({ end, amount: amount.amount });
  }
  marks.sort((a, b) => a.end - b.end);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const mark of marks) {
    parts.push(
      text.slice(at, mark.end),
      <span
        key={mark.end}
        className="mx-0.5 inline-block rounded-md bg-foreground/8 px-1.5 align-[1px] text-xs leading-5 font-semibold whitespace-nowrap"
      >
        {mark.amount}
      </span>,
    );
    at = mark.end;
  }
  parts.push(text.slice(at));
  return parts;
}

function TitleBlock({ recipe }: { recipe: Recipe }) {
  const total = totalMinutes(recipe);
  return (
    <header className="mb-3 flex flex-col gap-2 border-b pb-3">
      <h2 className="text-2xl leading-tight font-semibold text-balance">{recipe.title}</h2>
      <dl className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        <Fact label="Rating">
          <Stars rating={stars(recipe.rating)} />
        </Fact>
        {recipe.servings && <Fact label="Servings">{recipe.servings}</Fact>}
        <TimeFact label="Prep" minutes={recipe.preparationMinutes} />
        <TimeFact label="Cook" minutes={recipe.cookingMinutes} />
        {recipe.preparationMinutes > 0 && recipe.cookingMinutes > 0 && (
          <TimeFact label="Total" minutes={total} />
        )}
      </dl>
      {recipe.courses.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {recipe.courses.map((course) => (
            <li
              key={course}
              className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
            >
              {course}
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}

function sourceHref(source: RecipeText): URL | null {
  if (!URL.canParse(source)) return null;
  const url = new URL(source);
  return url.protocol === "https:" || url.protocol === "http:" ? url : null;
}

function Extras({ recipe }: { recipe: Recipe }) {
  const href = recipe.source ? sourceHref(recipe.source) : null;
  return (
    <div className="mt-6 flex flex-col gap-6">
      {recipe.notes && (
        <ExtraSection title="Notes">
          <p className="leading-relaxed whitespace-pre-line">{recipe.notes}</p>
        </ExtraSection>
      )}
      {recipe.source && (
        <ExtraSection title="Source">
          {href ? (
            <a
              href={href.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex max-w-full items-center gap-1.5 text-primary underline-offset-4 hover:underline"
            >
              <span className="truncate">{href.hostname.replace(/^www\./u, "")}</span>
              <ExternalLink className="size-4 shrink-0" aria-hidden />
            </a>
          ) : (
            <p>{recipe.source}</p>
          )}
        </ExtraSection>
      )}
      <Photos recipe={recipe} />
    </div>
  );
}

function ExtraSection({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Photos({ recipe }: { recipe: Recipe }) {
  const photos = recipe.photo ? [recipe.photo, ...recipe.extraPhotos] : recipe.extraPhotos;
  if (photos.length === 0) return null;
  return (
    <div className="relative -mx-4">
      <ul
        className="flex aspect-[4/3] snap-x snap-mandatory overflow-x-auto bg-muted"
        onPointerDown={(event) => {
          event.stopPropagation();
        }}
        onPointerUp={(event) => {
          event.stopPropagation();
        }}
      >
        {photos.map((photo, index) => (
          <li key={photoUrl(photo)} className="size-full shrink-0 snap-center">
            <img
              src={photoUrl(photo)}
              alt={index === 0 ? recipe.title : ""}
              className="size-full object-cover"
            />
          </li>
        ))}
      </ul>
      {photos.length > 1 && (
        <p className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-medium text-white tabular-nums">
          {photos.length} photos
        </p>
      )}
    </div>
  );
}

function Fact({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{children}</dd>
    </div>
  );
}

function Stars({ rating }: { rating: Rating }) {
  return (
    <span className="flex h-5 items-center gap-0.5">
      <span className="sr-only">{`${rating} of ${MAX_RATING} stars`}</span>
      {Array.from({ length: MAX_RATING }, (_, index) => (
        <Star
          key={index}
          aria-hidden
          className={
            index < rating
              ? "size-4 fill-amber-400 text-amber-400"
              : "size-4 text-muted-foreground/40"
          }
        />
      ))}
    </span>
  );
}

function TimeFact({ label, minutes }: { label: ReactNode; minutes: Minutes }) {
  if (minutes === 0) return null;
  return <Fact label={label}>{formatMinutes(minutes)}</Fact>;
}
