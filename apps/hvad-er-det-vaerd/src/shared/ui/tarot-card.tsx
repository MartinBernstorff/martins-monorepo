import { cn } from "@martins-monorepo/ui-lib";
import type { CSSProperties, ReactNode } from "react";

import { Eye } from "./illustrations.tsx";

type TarotCardProps = {
  top?: ReactNode;
  title?: ReactNode;
  isWinner?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
};

export function TarotCard({
  top,
  title,
  isWinner = false,
  className,
  style,
  children,
}: TarotCardProps) {
  return (
    <div className={cn("tarot-card", isWinner && "tarot-winner", className)} style={style}>
      <div className="tarot-frame">
        {top === undefined ? null : <div className="tarot-top">{top}</div>}
        <div className="tarot-art">{children}</div>
        {title === undefined ? null : <div className="tarot-title">{title}</div>}
      </div>
    </div>
  );
}

export function CardBack({ className }: { className?: string }) {
  return (
    <div className={cn("tarot-card tarot-back", className)}>
      <div className="tarot-frame">
        <Eye className="w-3/4" />
      </div>
    </div>
  );
}

export function TurningCard({
  isFaceUp = true,
  arrivalDelayMs,
  back,
  className,
  children,
  ...front
}: Omit<TarotCardProps, "style"> & {
  isFaceUp?: boolean;
  arrivalDelayMs?: number;
  back?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "turning-card",
        isFaceUp && "turning-card-up",
        arrivalDelayMs !== undefined && "turning-card-arriving",
        className,
      )}
      style={arrivalDelayMs === undefined ? undefined : { animationDelay: `${arrivalDelayMs}ms` }}
    >
      <div className="turning-card-side" aria-hidden={isFaceUp}>
        {back ?? <CardBack className="size-full" />}
      </div>
      <div className="turning-card-side turning-card-front" aria-hidden={!isFaceUp}>
        <TarotCard {...front} className="size-full">
          {children}
        </TarotCard>
      </div>
    </div>
  );
}
