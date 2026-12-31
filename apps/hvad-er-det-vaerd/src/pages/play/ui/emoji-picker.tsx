import { cn } from "@martins-monorepo/ui-lib";

import type { Emoji } from "../../../shared/api/index.ts";
import { TEAM_EMOJIS } from "../config/emojis.ts";

export function EmojiPicker({
  value,
  taken,
  onChange,
}: {
  value: Emoji | null;
  taken: ReadonlySet<Emoji>;
  onChange: (emoji: Emoji) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-1">Vælg jeres emoji</legend>
      <div className="grid grid-cols-6 gap-1">
        {TEAM_EMOJIS.map((emoji) => (
          <label
            key={emoji}
            className={cn(
              "grid aspect-square cursor-pointer place-items-center rounded-lg border-2 border-transparent text-3xl hover:bg-card has-focus-visible:ring-2 has-focus-visible:ring-foreground",
              emoji === value && "border-foreground bg-card",
              taken.has(emoji) && "pointer-events-none opacity-20",
            )}
          >
            <input
              type="radio"
              name="emoji"
              className="sr-only"
              aria-label={emoji}
              checked={emoji === value}
              disabled={taken.has(emoji)}
              onChange={() => {
                onChange(emoji);
              }}
            />
            {emoji}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
