import { z } from "zod";

export const EpochMsSchema = z.number().int().nonnegative().brand<"EpochMs">();
export type EpochMs = z.infer<typeof EpochMsSchema>;

export const DurationMsSchema = z.number().int().nonnegative().brand<"DurationMs">();
export type DurationMs = z.infer<typeof DurationMsSchema>;

export function epochNow(): EpochMs {
  return EpochMsSchema.parse(Date.now());
}

export function durationSince(start: EpochMs): DurationMs {
  return DurationMsSchema.parse(Math.max(0, Math.round(Date.now() - start)));
}

export function delay(duration: DurationMs): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, duration);
  });
}
