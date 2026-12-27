import { z } from "zod";

export const CountSchema = z.number().int().nonnegative().brand<"Count">();
export type Count = z.infer<typeof CountSchema>;

export function countOf(items: readonly unknown[]): Count {
  return CountSchema.parse(items.length);
}
