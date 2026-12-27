import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { z } from "zod";
import {
  cachedCleanRecipe,
  RecipeChangedElsewhereError,
  type CleanableRecipe,
  type CleanedText,
  type Recipe,
  type RecipeChanges,
} from "@/entities/recipe";
import { isClaudeAbort, type AnthropicApiKey, type EntityId } from "@/shared/api";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

export const CleanTargetSchema = z.enum(["ingredients", "both", "directions"]);
export type CleanTarget = z.infer<typeof CleanTargetSchema>;

const cleanTarget = storedValue(
  StorageKeySchema.parse("swiper.cleanTarget"),
  CleanTargetSchema,
  "both",
);

export function useCleanTarget(): CleanTarget {
  return useSyncExternalStore(cleanTarget.subscribe, cleanTarget.read);
}

export const saveCleanTarget = cleanTarget.write;

export function replacesIngredients(target: CleanTarget): boolean {
  return target !== "directions";
}

export function replacesDirections(target: CleanTarget): boolean {
  return target !== "ingredients";
}

export type AiCleanState =
  | { status: "closed" }
  | { status: "missingKey" }
  | { status: "choosing" }
  | { status: "cleaning" }
  | { status: "failed"; message: string }
  | { status: "cleaned"; cleaned: CleanedText; target: CleanTarget; saving: boolean };

export type SaveRecipe = (
  id: EntityId,
  changes: RecipeChanges,
  basis: RecipeChanges,
) => Promise<Recipe>;

export function useAiClean(
  recipe: CleanableRecipe & { id: EntityId },
  apiKey: AnthropicApiKey | null,
  save: SaveRecipe,
) {
  const [open, setOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const mutation = useMutation({
    mutationFn: async ({ key, target }: { key: AnthropicApiKey; target: CleanTarget }) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      const basis: RecipeChanges = {
        ...(replacesIngredients(target) ? { Ingredients: recipe.ingredients } : {}),
        ...(replacesDirections(target) ? { Directions: recipe.directions } : {}),
      };
      const cleaned = await cachedCleanRecipe({ apiKey: key, recipe, signal: current.signal });
      return { cleaned, basis, target };
    },
  });
  const commitMutation = useMutation({
    mutationFn: ({
      cleaned,
      basis,
      target,
    }: {
      cleaned: CleanedText;
      basis: RecipeChanges;
      target: CleanTarget;
    }) =>
      save(
        recipe.id,
        {
          ...(replacesIngredients(target) ? { Ingredients: cleaned.ingredients } : {}),
          ...(replacesDirections(target) ? { Directions: cleaned.directions } : {}),
        },
        basis,
      ),
    onSuccess: () => {
      mutation.reset();
      setOpen(false);
      toast.success(`Saved the cleaned ${recipe.title}`);
    },
    onError: (error) => {
      const description =
        error instanceof RecipeChangedElsewhereError
          ? "This recipe changed elsewhere; run AI clean again."
          : error.message;
      toast.error(`${recipe.title}: AI clean not saved`, { description });
    },
  });

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const start = () => {
    setOpen(true);
  };

  const run = (target: CleanTarget) => {
    saveCleanTarget(target);
    if (apiKey !== null) mutation.mutate({ key: apiKey, target });
  };

  const discard = () => {
    controller.current?.abort();
    controller.current = null;
    mutation.reset();
    commitMutation.reset();
    setOpen(false);
  };

  const commit = () => {
    if (mutation.isSuccess && !commitMutation.isPending) commitMutation.mutate(mutation.data);
  };

  const state = ((): AiCleanState => {
    if (!open) return { status: "closed" };
    if (mutation.isSuccess)
      return {
        status: "cleaned",
        cleaned: mutation.data.cleaned,
        target: mutation.data.target,
        saving: commitMutation.isPending,
      };
    if (mutation.isError && !isClaudeAbort(mutation.error))
      return { status: "failed", message: mutation.error.message };
    if (mutation.isPending) return { status: "cleaning" };
    return apiKey === null ? { status: "missingKey" } : { status: "choosing" };
  })();

  return { state, start, run, discard, commit };
}
