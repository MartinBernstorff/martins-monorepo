import { useQuery } from "@tanstack/react-query";
import {
  cachedCleanRecipe,
  stepAmounts,
  useCleanPrompt,
  type Recipe,
  type StepAmount,
  type StepSection,
} from "@/entities/recipe";
import type { AnthropicApiKey, RecipeText } from "@/shared/api";

export type ShownTexts = {
  ingredients: RecipeText | null;
  directions: RecipeText | null;
};

export type RewriteState =
  | { status: "off" }
  | { status: "missingKey" }
  | { status: "rewriting" }
  | { status: "failed"; message: string }
  | { status: "rewritten" };

export function useShownTexts(
  recipe: Recipe,
  apiKey: AnthropicApiKey | null,
  rewriteOn: boolean,
): { texts: ShownTexts; rewrite: RewriteState } {
  const prompt = useCleanPrompt();
  const hasText = recipe.ingredients !== null || recipe.directions !== null;
  const enabled = rewriteOn && apiKey !== null && hasText;
  const query = useQuery({
    queryKey: ["recipe-rewrite", prompt, recipe.title, recipe.ingredients, recipe.directions],
    queryFn: ({ signal }) => {
      if (apiKey === null) throw new Error("No API key");
      return cachedCleanRecipe({ apiKey, recipe, prompt, signal });
    },
    enabled,
    staleTime: Infinity,
    retry: false,
  });
  const own: ShownTexts = { ingredients: recipe.ingredients, directions: recipe.directions };
  if (!rewriteOn || !hasText) return { texts: own, rewrite: { status: "off" } };
  if (apiKey === null) return { texts: own, rewrite: { status: "missingKey" } };
  if (query.isSuccess) return { texts: query.data, rewrite: { status: "rewritten" } };
  if (query.isError)
    return { texts: own, rewrite: { status: "failed", message: query.error.message } };
  return { texts: own, rewrite: { status: "rewriting" } };
}

export function useStepAmounts({
  texts,
  steps,
  apiKey,
  enabled,
}: {
  texts: ShownTexts;
  steps: readonly StepSection[];
  apiKey: AnthropicApiKey | null;
  enabled: boolean;
}): readonly StepAmount[] {
  const { ingredients, directions } = texts;
  const query = useQuery({
    queryKey: ["step-amounts", ingredients, directions],
    queryFn: ({ signal }) => {
      if (apiKey === null || ingredients === null) return [];
      return stepAmounts({ apiKey, ingredients, steps, signal });
    },
    enabled: enabled && apiKey !== null && ingredients !== null && directions !== null,
    staleTime: Infinity,
    retry: false,
  });
  return query.data ?? [];
}
