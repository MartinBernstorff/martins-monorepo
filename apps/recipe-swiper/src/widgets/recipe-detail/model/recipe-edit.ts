import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import {
  editableFields,
  fieldChanges,
  RecipeChangedElsewhereError,
  type EditableRecipeFields,
  type Recipe,
  type RecipeChanges,
} from "@/entities/recipe";
import type { SaveRecipe } from "./ai-clean";

export type RecipeEditState =
  | { status: "closed" }
  | { status: "editing"; fields: EditableRecipeFields; changed: boolean; saving: boolean };

export function useRecipeEdit(recipe: Recipe, save: SaveRecipe) {
  const [fields, setFields] = useState<EditableRecipeFields | null>(null);
  const mutation = useMutation({
    mutationFn: ({ changes, basis }: { changes: RecipeChanges; basis: RecipeChanges }) =>
      save(recipe.id, changes, basis),
    onSuccess: (saved) => {
      setFields(null);
      toast.success(`Saved ${saved.title}`);
    },
    onError: (error) => {
      const description =
        error instanceof RecipeChangedElsewhereError
          ? "This recipe changed elsewhere. Cancel and edit it again to start from the latest version."
          : error.message;
      toast.error(`${recipe.title}: changes not saved`, { description });
    },
  });

  const start = () => {
    setFields(editableFields(recipe));
  };

  const change = (next: Partial<EditableRecipeFields>) => {
    setFields((previous) => (previous === null ? null : { ...previous, ...next }));
  };

  const cancel = () => {
    if (mutation.isPending) return;
    mutation.reset();
    setFields(null);
  };

  const commit = () => {
    if (fields === null || mutation.isPending || fields.Title.trim() === "") return;
    const edit = fieldChanges(recipe, fields);
    if (Object.keys(edit.changes).length > 0) mutation.mutate(edit);
  };

  const state = ((): RecipeEditState => {
    if (fields === null) return { status: "closed" };
    return {
      status: "editing",
      fields,
      changed: Object.keys(fieldChanges(recipe, fields).changes).length > 0,
      saving: mutation.isPending,
    };
  })();

  return { state, start, change, cancel, commit };
}
