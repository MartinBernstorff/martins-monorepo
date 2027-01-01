import {
  AnnualReturnSchema,
  InflationRateSchema,
  TaxRateSchema,
  formatDecimalText,
  parseDecimalText,
} from "../../../entities/budget/index.ts";
import type { AnnualReturn, InflationRate, TaxRate } from "../../../entities/budget/index.ts";

const roundTo = (value: number, decimals: number) => Number(value.toFixed(decimals));

export function percentText(rate: AnnualReturn | InflationRate | TaxRate) {
  return formatDecimalText(roundTo(rate * 100, 4));
}

function parsePercent(text: string) {
  const percent = parseDecimalText(text.replace("%", "").replace("−", "-"));
  return percent === undefined ? undefined : roundTo(percent / 100, 6);
}

export function parseReturnPercent(text: string) {
  return AnnualReturnSchema.safeParse(parsePercent(text)).data;
}

export function parseInflationPercent(text: string) {
  return InflationRateSchema.safeParse(parsePercent(text)).data;
}

export function parseTaxPercent(text: string) {
  return TaxRateSchema.safeParse(parsePercent(text)).data;
}

export const TAX_PROBLEM = "Enter the tax rate in percent, from 0 to 100.";
export const RETURN_PROBLEM = "Enter the return in percent per year: above −100, at most 1.000.";
export const INFLATION_PROBLEM = "Enter inflation in percent per year: above −100, at most 100.";
