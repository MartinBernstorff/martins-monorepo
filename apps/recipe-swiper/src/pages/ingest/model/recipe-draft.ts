import { z } from "zod";
import type { EditableRecipeFields } from "@/entities/recipe";

export const RecipeUrlSchema = z.url({ protocol: /^https?$/u }).brand<"RecipeUrl">();
export type RecipeUrl = z.infer<typeof RecipeUrlSchema>;

export const RemotePhotoUrlSchema = z.url({ protocol: /^https?$/u }).brand<"RemotePhotoUrl">();
export type RemotePhotoUrl = z.infer<typeof RemotePhotoUrlSchema>;

export type RecipeDraft = {
  fields: EditableRecipeFields;
  photoUrl: RemotePhotoUrl | null;
};
