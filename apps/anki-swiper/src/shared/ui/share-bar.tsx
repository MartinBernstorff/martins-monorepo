import { cn } from "@/shared/lib/utils";

const SHARE_COLORS = [
  "bg-indigo-500",
  "bg-teal-500",
  "bg-orange-500",
  "bg-pink-500",
  "bg-lime-500",
  "bg-violet-500",
  "bg-sky-500",
  "bg-amber-500",
] as const;

export function shareColor(index: number): string {
  return SHARE_COLORS[index % SHARE_COLORS.length] ?? "bg-muted-foreground";
}

export function ShareBar({
  weights,
  className,
}: {
  weights: readonly number[];
  className?: string;
}) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return (
    <div
      aria-hidden
      className={cn("flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted", className)}
    >
      {total > 0 &&
        weights.map((weight, index) => (
          <div
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            className={cn("transition-[flex-grow] duration-200", shareColor(index))}
            style={{ flexGrow: weight / total }}
          />
        ))}
    </div>
  );
}
