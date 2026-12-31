import { DestructiveActionButton } from "@martins-monorepo/ui-lib";
import type { HotkeyButtonProps } from "@martins-monorepo/ui-lib";

import type { LiveGame, TeamId } from "../../../shared/api/index.ts";

const REMOVE_HOTKEYS: readonly HotkeyButtonProps["hotkey"][] = [
  "Alt+1",
  "Alt+2",
  "Alt+3",
  "Alt+4",
  "Alt+5",
  "Alt+6",
  "Alt+7",
  "Alt+8",
  "Alt+9",
];

export function TeamList({
  game,
  onRemove,
}: {
  game: LiveGame;
  onRemove: (teamId: TeamId) => void;
}) {
  return (
    <section>
      <h2 className="mb-2 font-bold font-heading text-xl">Hold</h2>
      {game.teams.length === 0 ? <p>Ingen hold er med endnu.</p> : null}
      <ul>
        {game.teams.map((team, index) => (
          <li key={team.id} className="flex items-center gap-3 border-t py-2">
            <span className="min-w-0 flex-1 truncate">
              {team.emoji} {team.name}
            </span>
            <span className="text-muted-foreground">
              {game.phase === "bidding" || game.phase === "closed"
                ? team.hasBid
                  ? "✓"
                  : "mangler"
                : ""}
            </span>
            <DestructiveActionButton
              hotkey={REMOVE_HOTKEYS[index] ?? "Alt+0"}
              hotkeyEnabled={index < REMOVE_HOTKEYS.length}
              variant="destructive-ghost"
              size="sm"
              confirmTitle={`Fjern ${team.name}?`}
              confirmDescription="Holdets bud og point bliver slettet. Det kan ikke fortrydes."
              confirmLabel="Fjern holdet"
              onConfirm={() => {
                onRemove(team.id);
              }}
            >
              Fjern
            </DestructiveActionButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
