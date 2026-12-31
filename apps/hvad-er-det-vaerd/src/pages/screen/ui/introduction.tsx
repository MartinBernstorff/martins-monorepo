import type { Mechanic } from "../../../shared/api/index.ts";
import { MECHANICS } from "../../../shared/lib/index.ts";
import { TurningCard } from "../../../shared/ui/index.ts";

export function Introduction({ mechanic }: { mechanic: Mechanic }) {
  const { icon, name, description } = MECHANICS[mechanic];
  return (
    <div className="deal absolute inset-y-[5%] left-[34%] w-[32%] -rotate-1">
      <TurningCard
        arrivalDelayMs={700}
        title={<span className="text-[11cqi]">{name}</span>}
        className="size-full"
      >
        <span className="sway text-[48cqi] leading-tight">{icon}</span>
        <p className="px-[6cqi] text-center font-bold text-[6.4cqi] leading-snug">{description}</p>
      </TurningCard>
    </div>
  );
}
