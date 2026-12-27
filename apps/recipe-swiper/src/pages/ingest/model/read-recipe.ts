import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { isClaudeAbort, type AnthropicApiKey, type CourseName } from "@/shared/api";
import { readRecipe } from "../api/read-recipe";
import type { RecipeDraft, RecipeUrl } from "./recipe-draft";

export type ReadState =
  | { status: "idle" }
  | { status: "reading" }
  | { status: "failed"; message: string }
  | { status: "read"; draft: RecipeDraft };

export function useReadRecipe(apiKey: AnthropicApiKey | null, courses: readonly CourseName[]) {
  const controller = useRef<AbortController | null>(null);
  const [draft, setDraft] = useState<RecipeDraft | null>(null);
  const mutation = useMutation({
    mutationFn: ({ key, url }: { key: AnthropicApiKey; url: RecipeUrl }) => {
      controller.current?.abort();
      const current = new AbortController();
      controller.current = current;
      return readRecipe({ apiKey: key, url, courses, signal: current.signal });
    },
    onSuccess: setDraft,
  });

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const read = (url: RecipeUrl) => {
    if (apiKey === null) return;
    setDraft(null);
    mutation.mutate({ key: apiKey, url });
  };

  const discard = () => {
    controller.current?.abort();
    controller.current = null;
    mutation.reset();
    setDraft(null);
  };

  const state = ((): ReadState => {
    if (draft !== null) return { status: "read", draft };
    if (mutation.isError && !isClaudeAbort(mutation.error))
      return { status: "failed", message: mutation.error.message };
    if (mutation.isPending) return { status: "reading" };
    return { status: "idle" };
  })();

  return { state, read, edit: setDraft, discard };
}
