import { z } from "zod";

const CONSUMER_PRICE_INDEX_URL =
  "https://api.statbank.dk/v1/data/PRIS01/CSV?lang=en&VAREGR=000000&ENHED=100&Tid=*";
const MONTH_PATTERN = /^\d{4}M(?:0[1-9]|1[0-2])$/u;

export const PriceMonthSchema = z.string().regex(MONTH_PATTERN).brand<"PriceMonth">();
export type PriceMonth = z.infer<typeof PriceMonthSchema>;

export const PriceIndexSchema = z.object({
  month: PriceMonthSchema,
  index: z.number().positive().brand<"PriceIndexValue">(),
});
export type PriceIndex = z.infer<typeof PriceIndexSchema>;

function parseConsumerPriceIndex(csv: string) {
  return csv.split("\n").flatMap((line) => {
    const cells = line.trim().split(";");
    const row = PriceIndexSchema.safeParse({ month: cells.at(-2), index: Number(cells.at(-1)) });
    return row.success ? [row.data] : [];
  });
}

export async function fetchConsumerPriceIndex() {
  const response = await fetch(CONSUMER_PRICE_INDEX_URL);
  if (!response.ok) {
    throw new Error(`Statistics Denmark answered with status ${response.status}.`);
  }
  const rows = parseConsumerPriceIndex(await response.text());
  if (rows.length === 0) {
    throw new Error("Statistics Denmark returned no price index.");
  }
  return rows;
}
