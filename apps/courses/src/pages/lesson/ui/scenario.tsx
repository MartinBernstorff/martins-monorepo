import { useHotkey } from "@tanstack/react-hotkeys";
import type { Exercise, Option, Stage } from "@martins-monorepo/course-format";
import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";

import { keyed } from "../../../shared/lib/index.ts";
import { ChoiceButton, ExerciseCard } from "./exercise-parts.tsx";
import type { ExerciseProps } from "./exercise-parts.tsx";
import { InlineText, Prose } from "./prose.tsx";

type Call = { option: Option; reason: string };
type ScenarioExercise = Extract<Exercise, { type: "scenario" }>;
type DecideStage = Extract<Stage, { type: "decide" }>;

function unfold(stages: readonly Stage[], calls: readonly Call[]) {
  let decisions = 0;
  const visible: { stage: Stage; decision: number }[] = [];
  for (const stage of stages) {
    visible.push({ stage, decision: decisions });
    if (stage.type === "decide") {
      if (decisions === calls.length) {
        break;
      }
      decisions += 1;
    }
  }
  return visible;
}

export function Scenario({ exercise, active, onDone }: ExerciseProps<ScenarioExercise>) {
  const [calls, setCalls] = useState<readonly Call[]>([]);
  const decisionCount = exercise.stages.filter(({ type }) => type === "decide").length;
  return (
    <ExerciseCard prompt={exercise.role}>
      {keyed(unfold(exercise.stages, calls), ({ stage }) => stage.type).map(
        ({ key, item: { stage, decision }, index }) => (
          <div
            key={key}
            className="flex flex-col gap-3 border-t pt-4 [&_h2]:text-balance [&_h2]:font-heading [&_h2]:font-semibold [&_h2]:text-lg"
          >
            {stage.type === "decide" ? (
              <Decision
                stage={stage}
                call={calls[decision]}
                active={active && calls[decision] === undefined}
                onCommit={(call) => {
                  setCalls([...calls, call]);
                  if (calls.length + 1 === decisionCount) {
                    onDone();
                  }
                }}
              />
            ) : (
              <>
                <h2>
                  <InlineText text={stage.title} />
                </h2>
                {index === exercise.stages.length - 1 ? <Calls calls={calls} /> : undefined}
                <Prose nodes={stage.body} />
              </>
            )}
          </div>
        ),
      )}
    </ExerciseCard>
  );
}

function Calls({ calls }: { calls: readonly Call[] }) {
  return (
    <ol className="flex flex-col gap-2 border-l-3 pl-3">
      {keyed(calls, ({ option }) => option.text).map(({ key, item: { option, reason }, index }) => (
        <li key={key}>
          <strong>Your call{calls.length > 1 ? ` ${index + 1}` : ""}:</strong>{" "}
          <InlineText text={option.text} />
          {reason === "" ? undefined : (
            <span className="block text-muted-foreground">Because: {reason}</span>
          )}
        </li>
      ))}
    </ol>
  );
}

function markFor(option: Option, committed: Option | undefined, selected: Option | null) {
  if (option !== (committed ?? selected)) {
    return "none";
  }
  return committed?.best === true ? "right" : "selected";
}

function Decision({
  stage,
  call,
  active,
  onCommit,
}: {
  stage: DecideStage;
  call: Call | undefined;
  active: boolean;
  onCommit: (call: Call) => void;
}) {
  const [selected, setSelected] = useState<Option | null>(null);
  const [reason, setReason] = useState("");
  const reasonInput = useRef<HTMLInputElement>(null);
  useHotkey(
    "B",
    () => {
      reasonInput.current?.focus();
    },
    { enabled: active },
  );

  return (
    <>
      <h2>
        <InlineText text={stage.question} />
      </h2>
      <div className="flex flex-col gap-2">
        {stage.options.map((option, index) => (
          <ChoiceButton
            key={option.text}
            text={option.text}
            index={index}
            mark={markFor(option, call?.option, selected)}
            active={active}
            disabled={call !== undefined}
            onClick={() => {
              setSelected(option);
            }}
          />
        ))}
      </div>
      <Input
        ref={reasonInput}
        aria-label="Your reasoning"
        aria-keyshortcuts="B"
        placeholder="Because…"
        value={reason}
        disabled={call !== undefined}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      {call === undefined ? (
        <HotkeyButton
          className="self-start"
          hotkey="Mod+Enter"
          hotkeyEnabled={active}
          disabled={selected === null}
          onClick={() => {
            if (selected !== null) {
              onCommit({ option: selected, reason: reason.trim() });
            }
          }}
        >
          Commit
        </HotkeyButton>
      ) : undefined}
      <div aria-live="polite">
        {call === undefined ? undefined : (
          <p className="max-w-[65ch] rounded-lg bg-highlight px-4 py-3 text-highlight-foreground leading-relaxed">
            <InlineText text={call.option.consequence} />
          </p>
        )}
      </div>
    </>
  );
}
