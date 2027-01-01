import { z } from "zod";

export const TimestampSchema = z.iso.datetime().brand<"Timestamp">();
export type Timestamp = z.infer<typeof TimestampSchema>;

export const SnoozedUntilSchema = z.iso.datetime().brand<"SnoozedUntil">();
export type SnoozedUntil = z.infer<typeof SnoozedUntilSchema>;

export function toTimestamp(date: Date): Timestamp {
  return TimestampSchema.parse(date.toISOString());
}

export function toSnoozedUntil(date: Date): SnoozedUntil {
  return SnoozedUntilSchema.parse(date.toISOString());
}

export function isSnoozed(
  { snoozedUntil }: { readonly snoozedUntil: SnoozedUntil | null },
  now: Date,
): boolean {
  return snoozedUntil !== null && Date.parse(snoozedUntil) > now.getTime();
}
