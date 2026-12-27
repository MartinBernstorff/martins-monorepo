import {
  animate,
  motion,
  useIsPresent,
  useMotionValue,
  useTransform,
  type PanInfo,
  type Point,
} from "motion/react";
import { useEffect, useRef } from "react";
import { ChevronUp, Clock, CookingPot } from "lucide-react";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { formatMinutes } from "@/shared/lib/format-minutes";
import { photoUrl, totalMinutes, type Recipe } from "@/entities/recipe";
import { DecisionSchema, type Decision } from "../model/swipe-session";

const DISTANCE_THRESHOLD = 110;
const VELOCITY_THRESHOLD = 600;

const TAP_SLOP = 8;

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function decisionFor({ offset, velocity }: PanInfo): Decision | null {
  if (offset.x > DISTANCE_THRESHOLD || velocity.x > VELOCITY_THRESHOLD) return "yes";
  if (offset.x < -DISTANCE_THRESHOLD || velocity.x < -VELOCITY_THRESHOLD) return "no";
  return null;
}

function offscreenX(decision: Decision): number {
  return (decision === "yes" ? 1 : -1) * (globalThis.innerWidth + 200);
}

export const cardVariants = {
  exit: (custom: unknown) => {
    const decision = DecisionSchema.safeParse(custom);
    if (!decision.success) return { opacity: 0, transition: { duration: 0 } } as const;
    return { x: offscreenX(decision.data), transition: { duration: 0.3, ease: "easeIn" } } as const;
  },
};

const SETTLE_SPRING = { type: "spring", stiffness: 500, damping: 35 } as const;

export function SwipeCard({
  recipe,
  isTop,
  enterFrom,
  onSwipe,
  onOpen,
}: {
  recipe: Recipe;
  isTop: boolean;
  enterFrom: Decision | null;
  onSwipe: (decision: Decision) => void;
  onOpen: (() => void) | null;
}) {
  const pressStart = useRef<Point | null>(null);
  const x = useMotionValue(enterFrom === null ? 0 : offscreenX(enterFrom));
  const rotate = useTransform(x, [-300, 0, 300], [-15, 0, 15]);
  const isPresent = useIsPresent();
  useEffect(() => {
    if (isPresent && x.get() !== 0) void animate(x, 0, SETTLE_SPRING);
  }, [isPresent, x]);
  const open = isPresent ? onOpen : null;
  const yesOpacity = useTransform(x, [20, DISTANCE_THRESHOLD], [0, 1]);
  const noOpacity = useTransform(x, [-DISTANCE_THRESHOLD, -20], [1, 0]);

  return (
    <motion.div
      className="absolute inset-0 touch-none select-none"
      data-top-card={isTop ? "" : undefined}
      style={{ x, rotate, zIndex: isTop ? 1 : 0 }}
      initial={false}
      animate={{ scale: isTop ? 1 : 0.95, y: isTop ? 0 : 12, opacity: 1 }}
      variants={cardVariants}
      exit="exit"
      drag={isTop ? "x" : false}
      dragMomentum={false}
      onTapStart={(_event, info) => {
        pressStart.current = info.point;
      }}
      onTap={(_event, info) => {
        const start = pressStart.current;
        if (start && distance(start, info.point) <= TAP_SLOP) open?.();
      }}
      onDragEnd={(_event, info) => {
        const decision = decisionFor(info);
        if (decision) onSwipe(decision);
        else void animate(x, 0, SETTLE_SPRING);
      }}
    >
      <CardFace recipe={recipe} onOpen={open} />
      <motion.span
        style={{ opacity: yesOpacity }}
        className="pointer-events-none absolute top-6 left-6 -rotate-12 rounded-lg border-4 border-emerald-400 px-3 py-1 text-3xl font-extrabold tracking-wider text-emerald-400 uppercase"
      >
        Yes
      </motion.span>
      <motion.span
        style={{ opacity: noOpacity }}
        className="pointer-events-none absolute top-6 right-6 rotate-12 rounded-lg border-4 border-rose-500 px-3 py-1 text-3xl font-extrabold tracking-wider text-rose-500 uppercase"
      >
        No
      </motion.span>
    </motion.div>
  );
}

function CardFace({ recipe, onOpen }: { recipe: Recipe; onOpen: (() => void) | null }) {
  const minutes = totalMinutes(recipe);
  return (
    <article className="relative size-full overflow-hidden rounded-3xl bg-muted shadow-xl ring-1 ring-black/5">
      {recipe.photo ? (
        <img
          src={photoUrl(recipe.photo)}
          alt=""
          draggable={false}
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-linear-to-br from-amber-100 to-orange-200 pb-32 dark:from-amber-950 dark:to-orange-900">
          <CookingPot className="size-24 text-orange-950/25 dark:text-orange-100/25" aria-hidden />
        </div>
      )}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-linear-to-t from-black/85 via-black/55 to-transparent p-5 pt-20 text-white">
        <h2 className="line-clamp-3 text-2xl leading-tight font-semibold text-balance">
          {recipe.title}
        </h2>
        <div className="flex h-6 items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-sm text-white/85">
            {minutes > 0 && (
              <>
                <Clock className="size-4" aria-hidden />
                {formatMinutes(minutes)}
              </>
            )}
          </p>
          <HotkeyButton
            hotkey="Space"
            alternativeHotkeys={["Enter"]}
            variant="ghost"
            size="xs"
            className="pointer-events-none h-6 bg-white/20 text-white backdrop-blur-sm"
            kbdClassName="bg-white/25 text-white"
            disabled={!onOpen}
            onClick={() => onOpen?.()}
          >
            <ChevronUp aria-hidden />
            Details
          </HotkeyButton>
        </div>
        <ul className="flex h-6 gap-1.5 overflow-hidden">
          {recipe.courses.map((course) => (
            <li
              key={course}
              className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap backdrop-blur-sm"
            >
              {course}
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}
