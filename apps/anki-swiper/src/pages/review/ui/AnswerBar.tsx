import { useHotkey, type Hotkey } from "@tanstack/react-hotkeys";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { useSettings, type Predictions, type Rating, type ShowDurations } from "@/shared/api";
import { cn } from "@/shared/lib/utils";

const BUTTON_CLASS = "h-full min-w-0 gap-2 rounded-2xl px-1 shadow-md";

export function AnswerBar({
  predictions,
  revealed,
  disabled,
  onReveal,
  onAnswer,
}: {
  predictions: Predictions | null;
  revealed: boolean;
  disabled: boolean;
  onReveal: () => void;
  onAnswer: (rating: Rating) => void;
}) {
  const { showDurations } = useSettings();
  const showsAnswer = revealed && predictions !== null;
  const answerable = showsAnswer && !disabled;
  useHotkey(
    "2",
    () => {
      onAnswer("hard");
    },
    { enabled: answerable },
  );

  return (
    <div className="grid h-26 grid-cols-[1fr_1.5fr_1fr] gap-2">
      <RatingButton
        rating="again"
        name="More"
        hotkey="D"
        alternativeHotkeys={["1"]}
        predictions={predictions}
        showDuration={showDurations}
        disabled={!answerable}
        onAnswer={onAnswer}
      />
      {showsAnswer ? (
        <RatingButton
          rating="good"
          name="Good"
          hotkey="F"
          alternativeHotkeys={["3", "Space", "Enter"]}
          className="text-emerald-600 dark:text-emerald-400"
          predictions={predictions}
          showDuration={showDurations}
          disabled={disabled}
          onAnswer={onAnswer}
        />
      ) : (
        <HotkeyButton
          hotkey="F"
          alternativeHotkeys={["Space", "Enter"]}
          variant="outline"
          className={cn(BUTTON_CLASS, "text-base")}
          disabled={disabled || predictions === null}
          onClick={onReveal}
        >
          Show answer
        </HotkeyButton>
      )}
      <RatingButton
        rating="easy"
        name="Less"
        hotkey="G"
        alternativeHotkeys={["4"]}
        predictions={predictions}
        showDuration={showDurations}
        disabled={!answerable}
        onAnswer={onAnswer}
      />
    </div>
  );
}

function RatingButton({
  rating,
  name,
  hotkey,
  alternativeHotkeys,
  className,
  predictions,
  showDuration,
  disabled,
  onAnswer,
}: {
  rating: Rating;
  name: string;
  hotkey: Hotkey;
  alternativeHotkeys: readonly Hotkey[];
  className?: string;
  predictions: Predictions | null;
  showDuration: ShowDurations;
  disabled: boolean;
  onAnswer: (rating: Rating) => void;
}) {
  return (
    <HotkeyButton
      hotkey={hotkey}
      alternativeHotkeys={alternativeHotkeys}
      variant="outline"
      className={BUTTON_CLASS}
      disabled={disabled}
      onClick={() => {
        onAnswer(rating);
      }}
    >
      <span className="flex min-w-0 flex-col items-center">
        <span className={cn("text-sm font-semibold", !disabled && className)}>{name}</span>
        {showDuration && (
          <span className="truncate text-xs text-muted-foreground tabular-nums">
            {disabled
              ? "\u00A0"
              : predictions?.answers.find((answer) => answer.rating === rating)?.label}
          </span>
        )}
      </span>
    </HotkeyButton>
  );
}
