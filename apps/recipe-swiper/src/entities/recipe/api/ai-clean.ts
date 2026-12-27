import { useSyncExternalStore } from "react";
import { z } from "zod";
import {
  askClaude,
  ClaudePromptSchema,
  RecipeTextSchema,
  type AnthropicApiKey,
  type ClaudePrompt,
  type RecipeText,
} from "@/shared/api";
import { aiCacheKey, AiCacheKindSchema, readAiCache, writeAiCache } from "@/shared/lib/ai-cache";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

export const DEFAULT_CLEAN_PROMPT: ClaudePrompt = ClaudePromptSchema.parse(`\
Reorganise this recipe into sub-recipes. Start each one with a line "Sub Recipe: <name>".

Ingredients:
* Group by shopping category, one sub-recipe each, e.g. Grønt, Kød, Mejeri, Kolonial, Krydderier.
* Within a category, put ingredients with the same prep together, e.g. everything to be chopped.
* Write each ingredient as "<amount> <unit> <name>, <preparation>", e.g. "2 fed hvidløg, hakket". Leave out the amount or unit only when there is none.
* List each ingredient once, under one distinct name, with the total amount.
* Do not prefix ingredients with a bullet point ("-", "*").

Directions:
* Start with "Sub Recipe: Forberedelse": all the prep, grouped by kind (chopping, grating, measuring).
* Then one sub-recipe per part of the dish, in the order you would make them.
* One action per step, one step per line. Do not number the steps.
* Refer to an ingredient by exactly its name in the ingredient list, in the same form: "hvidløg", not "hvidløget" or "hvidløgene". Do not use general words like "grøntsagerne" or "krydderierne" for ingredients.
* When a step uses only part of an ingredient, write the amount in the step, e.g. "Tilsæt 1 fed hvidløg".

General:
* Make the recipe more concise, but keep the essential instructions and ingredients.
* Use standardised, European units.
* If in English, translate to Danish.`);

const promptStore = storedValue<ClaudePrompt | null>(
  StorageKeySchema.parse("swiper.cleanPrompt"),
  ClaudePromptSchema.nullable(),
  null,
);

export function readCleanPrompt(): ClaudePrompt {
  return promptStore.read() ?? DEFAULT_CLEAN_PROMPT;
}

export function useCleanPrompt(): ClaudePrompt {
  return useSyncExternalStore(promptStore.subscribe, readCleanPrompt);
}

export const saveCleanPrompt = promptStore.write;

export const resetCleanPrompt = promptStore.remove;

const CleanAnswerSchema = z.object({
  ingredients: RecipeTextSchema.describe(
    "The ingredients, one per line, as plain text without a bullet point prefix.",
  ),
  directions: RecipeTextSchema.describe("The directions, one step per line."),
});

export type CleanableRecipe = {
  title: RecipeText;
  ingredients: RecipeText | null;
  directions: RecipeText | null;
};

const CleanedTextSchema = z.object({
  ingredients: RecipeTextSchema.nullable(),
  directions: RecipeTextSchema.nullable(),
});
export type CleanedText = z.infer<typeof CleanedTextSchema>;

function keepAbsent(original: RecipeText | null, cleaned: RecipeText): RecipeText | null {
  return original === null && cleaned.trim() === "" ? null : cleaned;
}

export async function cleanRecipe({
  apiKey,
  recipe,
  prompt = readCleanPrompt(),
  signal,
}: {
  apiKey: AnthropicApiKey;
  recipe: CleanableRecipe;
  prompt?: ClaudePrompt;
  signal?: AbortSignal | undefined;
}): Promise<CleanedText> {
  const user = ClaudePromptSchema.parse(
    [
      `<title>${recipe.title}</title>`,
      `<ingredients>\n${recipe.ingredients ?? ""}\n</ingredients>`,
      `<directions>\n${recipe.directions ?? ""}\n</directions>`,
    ].join("\n"),
  );
  const answer = await askClaude({
    apiKey,
    system: prompt,
    user,
    schema: CleanAnswerSchema,
    signal,
  });
  return {
    ingredients: keepAbsent(recipe.ingredients, answer.ingredients),
    directions: keepAbsent(recipe.directions, answer.directions),
  };
}

const CLEAN_CACHE = AiCacheKindSchema.parse("recipe-clean");

export async function cachedCleanRecipe({
  apiKey,
  recipe,
  prompt = readCleanPrompt(),
  signal,
}: {
  apiKey: AnthropicApiKey;
  recipe: CleanableRecipe;
  prompt?: ClaudePrompt;
  signal?: AbortSignal | undefined;
}): Promise<CleanedText> {
  const key = await aiCacheKey(CLEAN_CACHE, [
    "claude-sonnet-5-5",
    prompt,
    recipe.title,
    recipe.ingredients,
    recipe.directions,
  ]);
  const cached = readAiCache(key, CleanedTextSchema);
  if (cached !== null) return cached;
  const cleaned = await cleanRecipe({ apiKey, recipe, prompt, signal });
  writeAiCache(key, cleaned);
  return cleaned;
}
