import { z } from "zod";
import { EpochMsSchema, MealDateSchema, type EpochMs, type MealDate } from "@/shared/api";
import { DisplayTextSchema, type DisplayText } from "@/shared/lib/display-text";

export const CalendarDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .brand<"CalendarDate">();
export type CalendarDate = z.infer<typeof CalendarDateSchema>;

export function today(): CalendarDate {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return CalendarDateSchema.parse(`${now.getFullYear()}-${month}-${day}`);
}

function utcMidnight(date: CalendarDate): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function startOfDay(date: CalendarDate): EpochMs {
  return EpochMsSchema.parse(new Date(`${date}T00:00:00`).getTime());
}

export function nextDay(date: CalendarDate): CalendarDate {
  const next = utcMidnight(date);
  next.setUTCDate(next.getUTCDate() + 1);
  return CalendarDateSchema.parse(next.toISOString().slice(0, 10));
}

export function fromMealDate(mealDate: MealDate): CalendarDate {
  return CalendarDateSchema.parse(mealDate.slice(0, 10));
}

export function toMealDate(date: CalendarDate): MealDate {
  return MealDateSchema.parse(`${date}T00:00:00Z`);
}

const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function formatDay(date: CalendarDate): DisplayText {
  return DisplayTextSchema.parse(DAY_FORMAT.format(utcMidnight(date)));
}
