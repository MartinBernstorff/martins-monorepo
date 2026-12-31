import { HotkeyButton, cn } from "@martins-monorepo/ui-lib";
import type { HotkeyButtonProps } from "@martins-monorepo/ui-lib";
import { useState } from "react";

import { playerApi } from "../../../shared/api/index.ts";
import type { LiveGame, TeamId, TeamSession, Token } from "../../../shared/api/index.ts";
import { MECHANICS, formatKroner, usePending } from "../../../shared/lib/index.ts";
import { ErrorText } from "../../../shared/ui/index.ts";

const HOTKEYS: Record<Token, HotkeyButtonProps["hotkey"]> = {
  "high-roller": "Alt+1",
  backstabber: "Alt+2",
  castration: "Alt+3",
  peeper: "Alt+4",
};
const DOUBLE_TAP_MS = 500;

export function Tokens({ game, session }: { game: LiveGame; session: TeamSession }) {
  const [chosen, setChosen] = useState<{ token: Token; at: number } | null>(null);
  const [targetId, setTargetId] = useState<TeamId | null>(null);
  const { error, isPending, run } = usePending();
  const { you } = game;
  if (you === null || you.tokens.length === 0) {
    return null;
  }
  const needsTarget = chosen !== null && chosen.token !== "high-roller";
  const isReady = !needsTarget || targetId !== null;
  const press = (token: Token) => {
    if (chosen?.token !== token) {
      setChosen({ token, at: Date.now() });
      setTargetId(null);
    } else if (isReady && Date.now() - chosen.at > DOUBLE_TAP_MS) {
      run(async () => {
        await playerApi.play(game.code, { token: session.token, play: token, targetId });
        setChosen(null);
      });
    }
  };
  return (
    <section aria-label="Kort" className="mt-6 flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        {you.tokens.map(({ token, isUsed }) => (
          <HotkeyButton
            key={token}
            hotkey={HOTKEYS[token]}
            showHint={false}
            variant="outline"
            aria-label={MECHANICS[token].name}
            aria-pressed={chosen?.token === token}
            className={cn(
              "h-16 text-3xl sm:h-16 sm:text-3xl",
              chosen?.token === token && "border-2 border-foreground bg-sticker",
              isUsed && "grayscale",
            )}
            disabled={isUsed || you.hasPlayed || isPending}
            onClick={() => {
              press(token);
            }}
          >
            {MECHANICS[token].icon}
          </HotkeyButton>
        ))}
      </div>
      {you.peek === null ? null : (
        <p className="text-center font-bold text-xl">
          👀 {you.peek.emoji} {you.peek.name}:{" "}
          {you.peek.bid === null ? "intet bud endnu" : formatKroner(you.peek.bid)}
        </p>
      )}
      {chosen === null ? null : (
        <div
          key={chosen.token}
          ref={(panel) => {
            panel?.scrollIntoView({ block: "end", behavior: "smooth" });
          }}
          className="flex scroll-mb-6 flex-col gap-3 text-center"
        >
          <p>
            <strong>{MECHANICS[chosen.token].name}.</strong> {MECHANICS[chosen.token].description}
          </p>
          {needsTarget ? (
            <fieldset className="flex flex-wrap justify-center gap-1">
              <legend className="sr-only">Vælg et hold</legend>
              {game.teams
                .filter(({ id }) => id !== you.teamId)
                .map(({ id, name, emoji }) => (
                  <label
                    key={id}
                    className={cn(
                      "grid size-13 cursor-pointer place-items-center rounded-lg border-2 border-transparent text-3xl hover:bg-card has-focus-visible:ring-2 has-focus-visible:ring-foreground",
                      id === targetId && "border-foreground bg-card",
                    )}
                  >
                    <input
                      type="radio"
                      name="target"
                      className="sr-only"
                      aria-label={name}
                      checked={id === targetId}
                      onChange={() => {
                        setTargetId(id);
                      }}
                    />
                    {emoji}
                  </label>
                ))}
            </fieldset>
          ) : null}
          <p className="font-bold">
            {isReady
              ? `Tryk på ${MECHANICS[chosen.token].icon} igen for at bruge kortet`
              : "Hvem skal det gå ud over?"}
          </p>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
