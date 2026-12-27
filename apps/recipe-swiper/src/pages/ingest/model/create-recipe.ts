import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { recipesStore } from "@/entities/recipe";
import type { Base64Photo, Session } from "@/shared/api";
import { fetchPhoto } from "../api/photo";
import type { RecipeDraft } from "./recipe-draft";

type PhotoResult = { photo: Base64Photo | null; failure: Error | null };

async function draftPhoto(draft: RecipeDraft): Promise<PhotoResult> {
  if (draft.photoUrl === null) return { photo: null, failure: null };
  try {
    return { photo: await fetchPhoto(draft.photoUrl), failure: null };
  } catch (error) {
    const failure = error instanceof Error ? error : new Error("The photo could not be fetched.");
    return { photo: null, failure };
  }
}

export function useCreateRecipe(session: Session, onCreated: () => void) {
  const mutation = useMutation({
    mutationFn: async (draft: RecipeDraft) => {
      const { photo, failure } = await draftPhoto(draft);
      const recipe = await recipesStore(session).createRecipe({ ...draft.fields, Photo: photo });
      return { recipe, photoFailure: failure };
    },
    onSuccess: ({ recipe, photoFailure }) => {
      if (photoFailure === null) toast.success(`Added ${recipe.title}`);
      else
        toast.warning(`Added ${recipe.title} without its photo`, {
          description: photoFailure.message,
        });
      onCreated();
    },
    onError: (error, draft) => {
      toast.error(`${draft.fields.Title}: not added`, { description: error.message });
    },
  });

  const create = (draft: RecipeDraft) => {
    if (!mutation.isPending) mutation.mutate(draft);
  };

  return { create, creating: mutation.isPending };
}
