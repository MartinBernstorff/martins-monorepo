import { HotkeyButton, Input } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { NewTeamSchema, playerApi, useLiveGame } from "../../../shared/api/index.ts";
import type { Emoji, GameCode, TeamSession } from "../../../shared/api/index.ts";
import { usePending, writeTeamSession } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";
import { EmojiPicker } from "./emoji-picker.tsx";

export function TeamForm({
  code,
  onJoined,
}: {
  code: GameCode;
  onJoined: (session: TeamSession) => void;
}) {
  const { game } = useLiveGame(code, null);
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState<Emoji | null>(null);
  const { error, isPending, run } = usePending();
  const team = NewTeamSchema.safeParse({ name, emoji });
  return (
    <main className="min-h-dvh bg-sky-sun">
      <form
        className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (team.success) {
            run(async () => {
              const session = await playerApi.join(code, team.data);
              writeTeamSession(code, session);
              onJoined(session);
            });
          }
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="team">Holdnavn</label>
          <Input
            id="team"
            nativeInput
            size="lg"
            value={name}
            maxLength={24}
            autoComplete="off"
            className="font-bold"
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </div>
        <EmojiPicker
          value={emoji}
          taken={new Set(game?.teams.map((other) => other.emoji))}
          onChange={setEmoji}
        />
        <HotkeyButton
          hotkey="Mod+Enter"
          type="submit"
          size="xl"
          className="h-14 text-xl sm:h-14 sm:text-xl"
          disabled={!team.success || isPending}
        >
          Vær med
        </HotkeyButton>
        <ErrorText>{error}</ErrorText>
      </form>
    </main>
  );
}
