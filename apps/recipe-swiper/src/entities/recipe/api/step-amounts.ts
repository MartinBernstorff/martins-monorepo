import { z } from "zod";
import {
  askClaude,
  ClaudePromptSchema,
  RecipeTextSchema,
  type AnthropicApiKey,
  type RecipeText,
} from "@/shared/api";
import { aiCacheKey, AiCacheKindSchema, readAiCache, writeAiCache } from "@/shared/lib/ai-cache";
import { StepNumberSchema, type StepSection } from "../lib/recipe-steps";

const MODEL = "claude-haiku-5-5";

const SYSTEM = ClaudePromptSchema.parse(`\
You link the steps of a recipe to its ingredient list, so a cooking app can show each ingredient's amount next to where a step uses it.

For every step, find each mention of an ingredient from the ingredient list. For each mention, return:
* step: the step's number.
* text: the mention exactly as written in the step, copied character for character, e.g. "porrerne" or "olien".
* amount: the ingredient's amount and unit exactly as written in the ingredient list, e.g. "4 fed" or "2 spsk".

Leave a mention out when:
* the ingredient has no amount in the list,
* the step already says how much to use, e.g. "en knivspids salt", "halvdelen af hvidløget" or "1 fed hvidløg",
* you are not sure which ingredient it is.

Return each ingredient at most once per step. When an ingredient is listed in several sub-recipes, use the one from the sub-recipe the step belongs to.`);

const StepAmountSchema = z.object({
  step: StepNumberSchema,
  text: RecipeTextSchema,
  amount: RecipeTextSchema,
});
export type StepAmount = z.infer<typeof StepAmountSchema>;

const AnswerSchema = z.object({ mentions: z.array(StepAmountSchema) });
const CachedSchema = z.array(StepAmountSchema);

const AMOUNTS_CACHE = AiCacheKindSchema.parse("step-amounts");

function numberedSteps(sections: readonly StepSection[]): string {
  return sections
    .flatMap((section) => [
      ...(section.name === null ? [] : [`Sub Recipe: ${section.name}`]),
      ...section.steps.map((step) => `${step.number}. ${step.text}`),
    ])
    .join("\n");
}

export async function stepAmounts({
  apiKey,
  ingredients,
  steps,
  signal,
}: {
  apiKey: AnthropicApiKey;
  ingredients: RecipeText;
  steps: readonly StepSection[];
  signal?: AbortSignal | undefined;
}): Promise<StepAmount[]> {
  const stepText = numberedSteps(steps);
  const key = await aiCacheKey(AMOUNTS_CACHE, [MODEL, SYSTEM, ingredients, stepText]);
  const cached = readAiCache(key, CachedSchema);
  if (cached !== null) return cached;
  const answer = await askClaude({
    apiKey,
    model: MODEL,
    system: SYSTEM,
    user: ClaudePromptSchema.parse(
      `<ingredients>\n${ingredients}\n</ingredients>\n<steps>\n${stepText}\n</steps>`,
    ),
    schema: AnswerSchema,
    signal,
  });
  const texts = new Map(
    steps.flatMap((section) => section.steps.map((step) => [step.number, step.text] as const)),
  );
  const found = answer.mentions.filter(
    (mention) => mention.text !== "" && texts.get(mention.step)?.includes(mention.text) === true,
  );
  writeAiCache(key, found);
  return found;
}
