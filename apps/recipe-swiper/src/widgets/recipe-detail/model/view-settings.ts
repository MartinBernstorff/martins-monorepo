import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue, type StoredValue } from "@/shared/lib/stored-value";

export const TextsShownSchema = z.enum(["ingredients", "both", "directions"]);
export type TextsShown = z.infer<typeof TextsShownSchema>;

export const MIN_SPLIT = 0.15;
export const MAX_SPLIT = 0.8;
export const SplitSchema = z.number().min(MIN_SPLIT).max(MAX_SPLIT).brand<"Split">();
export type Split = z.infer<typeof SplitSchema>;

const textsShown = storedValue(
  StorageKeySchema.parse("swiper.detail.textsShown"),
  TextsShownSchema,
  "both",
);

const split = storedValue(
  StorageKeySchema.parse("swiper.detail.split"),
  SplitSchema,
  SplitSchema.parse(0.4),
);

const rewriteOnView = storedValue(
  StorageKeySchema.parse("swiper.detail.rewriteOnView"),
  z.boolean(),
  false,
);

const amountsInSteps = storedValue(
  StorageKeySchema.parse("swiper.detail.amountsInSteps"),
  z.boolean(),
  true,
);

function useStored<T>(value: StoredValue<T>): T {
  return useSyncExternalStore(value.subscribe, value.read);
}

export const useTextsShown = () => useStored(textsShown);
export const saveTextsShown = textsShown.write;
export const useSplit = () => useStored(split);
export const saveSplit = split.write;
export const useRewriteOnView = () => useStored(rewriteOnView);
export const saveRewriteOnView = rewriteOnView.write;
export const useAmountsInSteps = () => useStored(amountsInSteps);
export const saveAmountsInSteps = amountsInSteps.write;
