import type { Exercise } from "@martins-monorepo/course-format";
import { Button, HotkeyButton, Input, Textarea } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { digitHotkey } from "../../../shared/lib/index.ts";
import { isCloseEnough, readNumber, shuffle, swap } from "../model/answers.ts";
import { ChoiceButton, ExerciseCard, Feedback } from "./exercise-parts.tsx";
import type { ExerciseProps } from "./exercise-parts.tsx";
import { InlineText, Prose } from "./prose.tsx";

const GRADES = ["Missed it", "Partly", "Had it"] as const;

export function Recall({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "recall" }>>) {
  const [answer, setAnswer] = useState("");
  const [isRevealed, setIsRevealed] = useState(false);
  const [grade, setGrade] = useState<string | null>(null);
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <Textarea
        aria-label="Your answer"
        placeholder="Answer from memory"
        rows={3}
        value={answer}
        onChange={(event) => {
          setAnswer(event.target.value);
        }}
      />
      {isRevealed ? undefined : (
        <HotkeyButton
          className="self-start"
          hotkey="Mod+Enter"
          hotkeyEnabled={active}
          onClick={() => {
            setIsRevealed(true);
          }}
        >
          Show answer
        </HotkeyButton>
      )}
      <Feedback>
        {isRevealed ? (
          <>
            <strong>Compare</strong>
            <Prose nodes={exercise.answer} />
            <div className="flex flex-wrap gap-2">
              {GRADES.map((label, index) => (
                <ChoiceButton
                  key={label}
                  compact
                  text={label}
                  index={index}
                  mark={grade === label ? "selected" : "none"}
                  active={active}
                  onClick={() => {
                    setGrade(label);
                    onDone();
                  }}
                />
              ))}
            </div>
          </>
        ) : undefined}
      </Feedback>
    </ExerciseCard>
  );
}

export function Order({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "order" }>>) {
  const [steps, setSteps] = useState(() => shuffle(exercise.steps));
  const [isChecked, setIsChecked] = useState(false);
  const rightCount = steps.filter((step, index) => step === exercise.steps[index]).length;
  const isRight = rightCount === steps.length;
  const move = (from: number, to: number) => {
    setSteps(swap(steps, from, to));
    setIsChecked(false);
  };
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <ol className="flex flex-col gap-2">
        {steps.map((step, index) => {
          const hotkey = digitHotkey(index);
          const up = {
            variant: "outline",
            size: "sm",
            "aria-label": `Move up: ${step}`,
            disabled: index === 0,
            onClick: () => {
              move(index, index - 1);
            },
          } as const;
          return (
            <li key={step} className="flex items-center gap-2 rounded-lg border px-3 py-2">
              <span className="min-w-0 flex-1">
                <InlineText text={step} />
              </span>
              {hotkey === undefined ? (
                <Button {...up}>↑</Button>
              ) : (
                <HotkeyButton {...up} hotkey={hotkey} hotkeyEnabled={active}>
                  ↑
                </HotkeyButton>
              )}
              <Button
                variant="outline"
                size="sm"
                aria-label={`Move down: ${step}`}
                disabled={index === steps.length - 1}
                onClick={() => {
                  move(index, index + 1);
                }}
              >
                ↓
              </Button>
            </li>
          );
        })}
      </ol>
      <HotkeyButton
        className="self-start"
        hotkey="Mod+Enter"
        hotkeyEnabled={active}
        onClick={() => {
          setIsChecked(true);
          if (isRight) {
            onDone();
          }
        }}
      >
        Check
      </HotkeyButton>
      <Feedback verdict={isChecked ? isRight : undefined}>
        {isChecked && !isRight ? (
          <p>
            {rightCount} of {steps.length} steps are in the right place.
          </p>
        ) : undefined}
      </Feedback>
    </ExerciseCard>
  );
}

export function Predict({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "predict" }>>) {
  const [text, setText] = useState("");
  const [verdict, setVerdict] = useState<boolean>();
  const readings = readNumber(text);
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (readings.length > 0) {
            setVerdict(isCloseEnough(readings, exercise.answer));
            onDone();
          }
        }}
      >
        <Input
          className="w-32"
          inputMode="decimal"
          aria-label="Your prediction"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
        {exercise.unit}
        <HotkeyButton
          type="submit"
          hotkey="Mod+Enter"
          hotkeyEnabled={active}
          disabled={readings.length === 0}
        >
          Check
        </HotkeyButton>
      </form>
      <Feedback verdict={verdict}>
        {verdict === undefined ? undefined : <Prose nodes={exercise.reasoning} />}
      </Feedback>
    </ExerciseCard>
  );
}
