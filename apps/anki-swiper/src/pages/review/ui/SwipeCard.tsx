import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type MotionValue,
  type PanInfo,
} from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Predictions } from "@/shared/api";
import type { EpochMs } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import type { ReviewAction } from "../model/review-session";

const DISTANCE_THRESHOLD = 110;
const VELOCITY_THRESHOLD = 600;

const LABEL_START = 20;

const SETTLE_SPRING = { type: "spring", stiffness: 500, damping: 35 } as const;
const EXIT_TRANSITION = { duration: 0.25, ease: "easeIn" } as const;

type Axis = "x" | "y";

function actionFor(axis: Axis | null, { offset, velocity }: PanInfo): ReviewAction | null {
  if (axis === "x") {
    if (offset.x > DISTANCE_THRESHOLD || velocity.x > VELOCITY_THRESHOLD) {
      return { kind: "answer", rating: "good" };
    }
    if (offset.x < -DISTANCE_THRESHOLD || velocity.x < -VELOCITY_THRESHOLD) {
      return { kind: "answer", rating: "again" };
    }
  }
  if (axis === "y" && (offset.y < -DISTANCE_THRESHOLD || velocity.y < -VELOCITY_THRESHOLD)) {
    return { kind: "suspend" };
  }
  return null;
}

export function SwipeCard({
  predictions,
  shownAt,
  enabled,
  onAct,
  children,
}: {
  predictions: Predictions;
  shownAt: EpochMs | null;
  enabled: boolean;
  onAct: (action: ReviewAction) => void;
  children: ReactNode;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate = useTransform(x, [-300, 0, 300], [-12, 0, 12]);
  const [swiped, setSwiped] = useState(false);
  const [placedFor, setPlacedFor] = useState(shownAt);
  if (placedFor !== shownAt) {
    setPlacedFor(shownAt);
    setSwiped(false);
  }
  useLayoutEffect(() => {
    if (shownAt === null) return;
    x.jump(0);
    y.jump(0);
  }, [shownAt, x, y]);
  const lockedAxis = useRef<Axis | null>(null);
  const labelOf = (rating: "again" | "good") =>
    predictions.answers.find((answer) => answer.rating === rating)?.label;

  return (
    <motion.div
      className="absolute inset-0 select-none"
      style={{ x, y, rotate }}
      drag={enabled && !swiped}
      dragDirectionLock
      dragMomentum={false}
      onDirectionLock={(axis) => {
        lockedAxis.current = axis;
      }}
      onDragEnd={(_event, info) => {
        const action = actionFor(lockedAxis.current, info);
        lockedAxis.current = null;
        if (action === null) {
          void animate(x, 0, SETTLE_SPRING);
          void animate(y, 0, SETTLE_SPRING);
          return;
        }
        setSwiped(true);
        onAct(action);
        if (action.kind === "suspend") {
          void animate(y, -globalThis.innerHeight - 200, EXIT_TRANSITION);
        } else {
          const side = action.rating === "good" ? 1 : -1;
          void animate(x, side * (globalThis.innerWidth + 200), EXIT_TRANSITION);
        }
      }}
    >
      {children}
      <SwipeLabel
        value={x}
        range={[-DISTANCE_THRESHOLD, -LABEL_START]}
        opacity={[1, 0]}
        className="border-rose-500 text-rose-600"
      >
        Again · {labelOf("again")}
      </SwipeLabel>
      <SwipeLabel
        value={x}
        range={[LABEL_START, DISTANCE_THRESHOLD]}
        opacity={[0, 1]}
        className="border-emerald-500 text-emerald-600"
      >
        Good · {labelOf("good")}
      </SwipeLabel>
      <SwipeLabel
        value={y}
        range={[-DISTANCE_THRESHOLD, -LABEL_START]}
        opacity={[1, 0]}
        className="border-violet-500 text-violet-600"
      >
        Suspend
      </SwipeLabel>
    </motion.div>
  );
}

function SwipeLabel({
  value,
  range,
  opacity,
  className,
  children,
}: {
  value: MotionValue<number>;
  range: [number, number];
  opacity: [number, number];
  className: string;
  children: ReactNode;
}) {
  return (
    <motion.span
      style={{ opacity: useTransform(value, range, opacity) }}
      className={cn(
        "pointer-events-none absolute top-6 left-1/2 -translate-x-1/2 rounded-xl border-4 bg-white/90 px-4 py-1.5 text-2xl font-bold whitespace-nowrap tabular-nums shadow-lg",
        className,
      )}
    >
      {children}
    </motion.span>
  );
}
