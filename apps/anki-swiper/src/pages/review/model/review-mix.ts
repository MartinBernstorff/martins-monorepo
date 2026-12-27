import { z } from "zod";
import type { CardCount, DeckTargets } from "@/shared/api";
import type { EpochMs } from "@/shared/lib/time";

export const WINDOW_DAYS = 14;

export const CategorySchema = z.enum(["new", "review"]);
export type Category = z.infer<typeof CategorySchema>;

export const MixRatioSchema = z.number().nonnegative().brand<"MixRatio">();
export type MixRatio = z.infer<typeof MixRatioSchema>;

export const MAX_RATIO = MixRatioSchema.parse(2);

const MAX_STEP_SHARE = 0.1;
const SMALLEST_STEP_BASE = 0.1;

export const AnswerCountSchema = z.number().int().nonnegative().brand<"AnswerCount">();
export type AnswerCount = z.infer<typeof AnswerCountSchema>;

export const WaitDaysSchema = z.number().nonnegative().brand<"WaitDays">();
export type WaitDays = z.infer<typeof WaitDaysSchema>;

export const ShareSchema = z.number().min(0).max(1).brand<"Share">();
export type Share = z.infer<typeof ShareSchema>;

export type MixInputs = {
  backlog: CardCount;
  introduced: CardCount;
  added: CardCount;
  reviewAnswers: AnswerCount;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function projectedWait({ backlog, introduced }: MixInputs): WaitDays | null {
  if (backlog === 0) return WaitDaysSchema.parse(0);
  if (introduced === 0) return null;
  return WaitDaysSchema.parse(backlog / (introduced / WINDOW_DAYS));
}

function levelRatio({ added, reviewAnswers }: MixInputs): MixRatio {
  if (reviewAnswers === 0) return MAX_RATIO;
  return MixRatioSchema.parse(Math.min(added / reviewAnswers, MAX_RATIO));
}

export function targetRatio(inputs: MixInputs, targets: DeckTargets): MixRatio {
  const level = levelRatio(inputs);
  const wait = projectedWait(inputs);
  const excess = wait === null ? 1 : clamp((wait - targets.goalDays) / targets.goalDays, 0, 1);
  return MixRatioSchema.parse(level + (MAX_RATIO - level) * excess);
}

export function stepRatio(current: MixRatio, target: MixRatio): MixRatio {
  const step = Math.max(current, SMALLEST_STEP_BASE) * MAX_STEP_SHARE;
  return MixRatioSchema.parse(clamp(target, current - step, current + step));
}

export type SessionTally = { new: AnswerCount; review: AnswerCount; lastAnswerAt: EpochMs | null };

export const EMPTY_TALLY: SessionTally = {
  new: AnswerCountSchema.parse(0),
  review: AnswerCountSchema.parse(0),
  lastAnswerAt: null,
};

export function withAnswer(tally: SessionTally, category: Category, at: EpochMs): SessionTally {
  return { ...tally, [category]: AnswerCountSchema.parse(tally[category] + 1), lastAnswerAt: at };
}

export function withoutAnswer(tally: SessionTally, category: Category): SessionTally {
  return { ...tally, [category]: AnswerCountSchema.parse(Math.max(tally[category] - 1, 0)) };
}

export function nextCategory(tally: SessionTally, ratio: MixRatio): Category {
  const newShare = ratio / (1 + ratio);
  const answers = tally.new + tally.review;
  return tally.new < Math.round(newShare * (answers + 1)) ? "new" : "review";
}

export type AgainBand = "below" | "within" | "above";

export function againBand(againRate: Share, { againLow, againHigh }: DeckTargets): AgainBand {
  const percent = againRate * 100;
  if (percent < againLow) return "below";
  if (percent > againHigh) return "above";
  return "within";
}
