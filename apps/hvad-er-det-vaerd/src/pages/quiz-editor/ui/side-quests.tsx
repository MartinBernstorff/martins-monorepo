import { DestructiveActionButton, HotkeyButton, Input } from "@martins-monorepo/ui-lib";

import {
  MAX_SIDE_QUESTS,
  QuestIdSchema,
  QuestionSchema,
  SideQuestSchema,
  UnitSchema,
} from "../../../shared/api/index.ts";
import type { SideQuest } from "../../../shared/api/index.ts";
import { formatGuess, parseGuess } from "../../../shared/lib/index.ts";

const NO_UNIT = UnitSchema.parse("");

export function SideQuests({
  quests,
  disabled,
  onChange,
}: {
  quests: readonly SideQuest[];
  disabled: boolean;
  onChange: (quests: SideQuest[]) => void;
}) {
  const replace = (quest: SideQuest, changes: Partial<SideQuest>) => {
    onChange(quests.map((other) => (other === quest ? { ...quest, ...changes } : other)));
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2">Sidequests</legend>
      {quests.map((quest) => (
        <div key={quest.id} className="flex items-center gap-2">
          <Input
            nativeInput
            className="flex-1"
            aria-label="Spørgsmål"
            key={`question:${quest.question}`}
            defaultValue={quest.question}
            maxLength={80}
            onBlur={(event) => {
              const question = QuestionSchema.safeParse(event.target.value);
              if (question.success && question.data !== quest.question) {
                replace(quest, { question: question.data });
              }
            }}
          />
          <Input
            nativeInput
            className="w-24"
            aria-label="Svar"
            inputMode="decimal"
            key={`answer:${quest.answer}`}
            defaultValue={formatGuess(quest.answer, NO_UNIT)}
            onBlur={(event) => {
              const answer = parseGuess(event.target.value);
              if (answer !== null && answer !== quest.answer) {
                replace(quest, { answer });
              }
            }}
          />
          <Input
            nativeInput
            className="w-20"
            aria-label="Enhed"
            placeholder="Enhed"
            key={`unit:${quest.unit}`}
            defaultValue={quest.unit}
            maxLength={12}
            onBlur={(event) => {
              const unit = UnitSchema.safeParse(event.target.value);
              if (unit.success && unit.data !== quest.unit) {
                replace(quest, { unit: unit.data });
              }
            }}
          />
          <DestructiveActionButton
            hotkey="Mod+1"
            hotkeyEnabled={false}
            size="sm"
            variant="destructive-ghost"
            disabled={disabled}
            confirmTitle="Fjern sidequesten?"
            confirmDescription={quest.question}
            confirmLabel="Fjern"
            onConfirm={() => {
              onChange(quests.filter((other) => other !== quest));
            }}
          >
            Fjern
          </DestructiveActionButton>
        </div>
      ))}
      <HotkeyButton
        hotkey="F"
        variant="outline"
        className="self-start"
        disabled={disabled || quests.length >= MAX_SIDE_QUESTS}
        onClick={() => {
          const quest = SideQuestSchema.parse({
            id: QuestIdSchema.parse(crypto.randomUUID()),
            question: "Hvor gammel er den?",
            unit: "år",
            answer: 10,
          });
          onChange([...quests, quest]);
        }}
      >
        Tilføj sidequest
      </HotkeyButton>
    </fieldset>
  );
}
