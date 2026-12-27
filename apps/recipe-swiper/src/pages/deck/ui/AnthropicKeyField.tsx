import { useState } from "react";
import {
  AnthropicApiKeySchema,
  clearAnthropicApiKey,
  saveAnthropicApiKey,
  useAnthropicApiKey,
  type UserName,
} from "@/shared/api";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";

const INPUT_ID = "anthropic-api-key";
const NOTE_ID = "anthropic-api-key-note";

export function AnthropicKeyField({ userName }: { userName: UserName }) {
  const savedKey = useAnthropicApiKey(userName);
  const [draft, setDraft] = useState("");
  const parsed = AnthropicApiKeySchema.safeParse(draft);
  const showError = draft.trim() !== "" && !parsed.success;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!parsed.success) return;
        saveAnthropicApiKey(userName, parsed.data);
        setDraft("");
      }}
    >
      <label htmlFor={INPUT_ID} className="font-medium">
        Anthropic API key
      </label>
      <div className="flex items-center gap-2">
        <Input
          id={INPUT_ID}
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={savedKey === null ? "sk-ant-…" : "Saved. Paste a new key to replace it."}
          value={draft}
          aria-invalid={showError || undefined}
          aria-describedby={NOTE_ID}
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <HotkeyButton type="submit" hotkey="Mod+Enter" size="sm" disabled={!parsed.success}>
          Save
        </HotkeyButton>
        <HotkeyButton
          type="button"
          hotkey="Mod+Shift+Backspace"
          variant="outline"
          size="sm"
          disabled={savedKey === null}
          onClick={() => {
            clearAnthropicApiKey(userName);
          }}
        >
          Remove
        </HotkeyButton>
      </div>
      <p id={NOTE_ID} className="text-sm text-muted-foreground">
        {showError
          ? "Anthropic API keys start with sk-ant-."
          : "Use a key with a spend limit. It is stored in this browser only."}
      </p>
    </form>
  );
}
