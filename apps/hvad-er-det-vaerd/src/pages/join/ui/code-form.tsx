import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { GameCodeSchema, playerApi } from "../../../shared/api/index.ts";
import type { GameCode } from "../../../shared/api/index.ts";
import { usePending } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";

export function CodeForm({
  submitLabel,
  onFound,
}: {
  submitLabel: string;
  onFound: (code: GameCode) => void;
}) {
  const [text, setText] = useState("");
  const { error, isPending, run } = usePending();
  const code = GameCodeSchema.safeParse(text);

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.success) {
          run(async () => {
            await playerApi.findGame(code.data);
            onFound(code.data);
          });
        }
      }}
    >
      <label htmlFor="code">Spilkode</label>
      <Input
        id="code"
        nativeInput
        size="lg"
        value={text}
        maxLength={4}
        autoComplete="off"
        autoCapitalize="characters"
        placeholder="Fire bogstaver"
        className="font-bold uppercase"
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      <HotkeyButton
        hotkey="Mod+Enter"
        type="submit"
        size="xl"
        disabled={!code.success || isPending}
      >
        {submitLabel}
      </HotkeyButton>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
