import { useState } from "react";
import { ClaudePromptSchema } from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Textarea } from "@/shared/ui/textarea";
import {
  DEFAULT_CLEAN_PROMPT,
  resetCleanPrompt,
  saveCleanPrompt,
  useCleanPrompt,
} from "@/entities/recipe";

const TEXTAREA_ID = "clean-prompt";
const NOTE_ID = "clean-prompt-note";

export function CleanPromptField() {
  const savedPrompt = useCleanPrompt();
  const [draft, setDraft] = useState<string>(savedPrompt);
  const isEmpty = !ClaudePromptSchema.safeParse(draft).success;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={TEXTAREA_ID} className="font-medium">
          AI prompt
        </label>
        <HotkeyButton
          type="button"
          hotkey="8"
          variant="outline"
          size="sm"
          disabled={draft === DEFAULT_CLEAN_PROMPT}
          onClick={() => {
            resetCleanPrompt();
            setDraft(DEFAULT_CLEAN_PROMPT);
          }}
        >
          Reset to default
        </HotkeyButton>
      </div>
      <Textarea
        id={TEXTAREA_ID}
        className="field-sizing-fixed h-40 resize-none font-mono text-xs md:text-xs"
        spellCheck={false}
        value={draft}
        aria-invalid={isEmpty || undefined}
        aria-describedby={NOTE_ID}
        onChange={(event) => {
          setDraft(event.target.value);
          const parsed = ClaudePromptSchema.safeParse(event.target.value);
          if (parsed.success) saveCleanPrompt(parsed.data);
        }}
      />
      <p id={NOTE_ID} className="text-sm text-muted-foreground">
        {isEmpty
          ? "The prompt is empty. AI clean and rewrite use the last saved prompt."
          : "Saved as you type. AI clean and rewrite send it together with the recipe."}
      </p>
    </div>
  );
}
