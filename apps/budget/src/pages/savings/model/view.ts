import { z } from "zod";

export const ForecastLengthSchema = z.enum(["5y", "10y", "20y", "30y"]);
export type ForecastLength = z.infer<typeof ForecastLengthSchema>;

export const DEFAULT_FORECAST_LENGTH = "10y" satisfies ForecastLength;

export const FORECAST_YEARS = {
  "5y": 5,
  "10y": 10,
  "20y": 20,
  "30y": 30,
} as const satisfies Record<ForecastLength, number>;

export function nextForecastLength(length: ForecastLength): ForecastLength {
  const { options } = ForecastLengthSchema;
  return options[(options.indexOf(length) + 1) % options.length] ?? length;
}

export const AmountBasisSchema = z.enum(["present", "nominal"]);
export type AmountBasis = z.infer<typeof AmountBasisSchema>;

export const SavingsViewSchema = z.object({
  forecast: ForecastLengthSchema.optional(),
  amounts: AmountBasisSchema.optional(),
});
export type SavingsView = z.infer<typeof SavingsViewSchema>;
