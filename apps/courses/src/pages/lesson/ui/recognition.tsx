import type { Exercise, Option } from "@martins-monorepo/course-format";
import { useState } from "react";

import { keyed } from "../../../shared/lib/index.ts";
import { shuffle } from "../model/answers.ts";
import { ChoiceButton, ExerciseCard, Feedback } from "./exercise-parts.tsx";
import type { ExerciseProps } from "./exercise-parts.tsx";
import { InlineText, Prose } from "./prose.tsx";

function markFor(isChosen: boolean, isRight: boolean) {
  if (!isChosen) {
    return "none";
  }
  return isRight ? "right" : "wrong";
}

export function Choose({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "choose" }>>) {
  const [chosen, setChosen] = useState<Option | null>(null);
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <div className="flex flex-col gap-2">
        {exercise.options.map((option, index) => (
          <ChoiceButton
            key={option.text}
            text={option.text}
            index={index}
            mark={markFor(option === chosen, option.best)}
            active={active}
            onClick={() => {
              setChosen(option);
              if (option.best) {
                onDone();
              }
            }}
          />
        ))}
      </div>
      <Feedback verdict={chosen?.best}>
        {chosen === null ? undefined : (
          <p>
            <InlineText text={chosen.consequence} />
            {chosen.best ? undefined : " Have another look."}
          </p>
        )}
      </Feedback>
    </ExerciseCard>
  );
}

export function Classify({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "classify" }>>) {
  const [placed, setPlaced] = useState<ReadonlyMap<string, string>>(new Map());
  const items = shuffle(exercise.items);
  const current = items.find(({ text }) => !placed.has(text));
  const rightCount = items.filter(({ text, bucket }) => placed.get(text) === bucket).length;
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <ul className="flex flex-col divide-y">
        {items.map(({ text, bucket }) => (
          <li key={text} className="flex flex-col gap-2 py-3">
            <InlineText text={text} />
            <div className="flex flex-wrap gap-2">
              {exercise.buckets.map((option, index) => (
                <ChoiceButton
                  key={option}
                  compact
                  text={option}
                  index={index}
                  mark={markFor(placed.get(text) === option, option === bucket)}
                  active={active && text === current?.text}
                  onClick={() => {
                    const next = new Map(placed).set(text, option);
                    setPlaced(next);
                    if (next.size === items.length) {
                      onDone();
                    }
                  }}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
      <Feedback>
        {placed.size === 0 ? undefined : (
          <p>
            {rightCount} of {items.length} placed correctly
          </p>
        )}
      </Feedback>
    </ExerciseCard>
  );
}

const NO_BUG = 0;

export function FindBug({
  exercise,
  active,
  onDone,
}: ExerciseProps<Extract<Exercise, { type: "find-bug" }>>) {
  const [picked, setPicked] = useState<number | null>(null);
  const bugLine = exercise.bugLine ?? NO_BUG;
  const isRight = picked === bugLine;
  const pick = (line: number) => {
    setPicked(line);
    if (line === bugLine) {
      onDone();
    }
  };
  return (
    <ExerciseCard prompt={exercise.prompt}>
      <div className="flex flex-col gap-1 overflow-x-auto font-mono">
        {keyed(exercise.code, String).map(({ key, item: line, index }) => (
          <ChoiceButton
            key={key}
            text={`\`${line === "" ? " " : line}\``}
            index={index}
            mark={markFor(picked === index + 1, isRight)}
            active={active}
            onClick={() => {
              pick(index + 1);
            }}
          />
        ))}
      </div>
      <ChoiceButton
        compact
        text="No bug here"
        index={exercise.code.length}
        mark={markFor(picked === NO_BUG, isRight)}
        active={active}
        onClick={() => {
          pick(NO_BUG);
        }}
      />
      <Feedback verdict={picked === null ? undefined : isRight}>
        {isRight ? <Prose nodes={exercise.explanation} /> : undefined}
        {picked !== null && !isRight ? <p>Trace it line by line, then try again.</p> : undefined}
      </Feedback>
    </ExerciseCard>
  );
}
