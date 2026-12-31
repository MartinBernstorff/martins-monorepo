import { cn } from "@martins-monorepo/ui-lib";

import type { Mechanic } from "../../../shared/api/index.ts";
import { MECHANICS } from "../../../shared/lib/index.ts";

const GROUPS: readonly { legend: string; isLasting: boolean; mechanics: readonly Mechanic[] }[] = [
  {
    legend: "Kort kun på denne ting",
    isLasting: false,
    mechanics: ["blind", "untitled", "striptease", "baller", "wheel"],
  },
  {
    legend: "Låses op fra denne ting og resten af spillet",
    isLasting: true,
    mechanics: ["hourglass", "high-roller", "backstabber", "castration", "peeper"],
  },
];

export function Mechanics({
  chosen,
  unlockedEarlier,
  disabled,
  onChange,
}: {
  chosen: readonly Mechanic[];
  unlockedEarlier: ReadonlySet<Mechanic>;
  disabled: boolean;
  onChange: (mechanics: Mechanic[]) => void;
}) {
  return GROUPS.map(({ legend, isLasting, mechanics }) => (
    <fieldset key={legend}>
      <legend className="mb-2">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {mechanics.map((mechanic) => {
          const isEarlier = isLasting && unlockedEarlier.has(mechanic);
          const isChosen = chosen.includes(mechanic);
          const { icon, name, description } = MECHANICS[mechanic];
          return (
            <label
              key={mechanic}
              title={isEarlier ? "Er låst op på en tidligere ting" : description}
              className={cn(
                "cursor-pointer rounded-lg border-2 px-3 py-1.5 hover:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-foreground",
                isChosen && "border-foreground bg-sticker",
                isEarlier && !isChosen && "pointer-events-none opacity-40",
              )}
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={isChosen}
                disabled={disabled || (isEarlier && !isChosen)}
                onChange={() => {
                  onChange(
                    isChosen ? chosen.filter((other) => other !== mechanic) : [...chosen, mechanic],
                  );
                }}
              />
              {icon} {name}
            </label>
          );
        })}
      </div>
    </fieldset>
  ));
}
