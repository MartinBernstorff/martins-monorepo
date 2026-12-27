import { z } from "zod";
import {
  CourseNameSchema,
  EntityIdSchema,
  MinutesSchema,
  RatingSchema,
  RecipeTextSchema,
  RkTimestampSchema,
  type Base64Photo,
  type Minutes,
  type Rating,
  type SyncRecipe,
} from "@/shared/api";

export const PhotoSchema = z.instanceof(Blob);
export type Photo = z.infer<typeof PhotoSchema>;

export const RecipeSchema = z.object({
  id: EntityIdSchema,
  lastModified: RkTimestampSchema.nullable(),
  title: RecipeTextSchema,
  courses: z.array(CourseNameSchema),
  source: RecipeTextSchema.nullable(),
  servings: RecipeTextSchema.nullable(),
  preparationMinutes: MinutesSchema,
  cookingMinutes: MinutesSchema,
  ingredients: RecipeTextSchema.nullable(),
  directions: RecipeTextSchema.nullable(),
  notes: RecipeTextSchema.nullable(),
  rating: RatingSchema,
  photo: PhotoSchema.nullable(),
  extraPhotos: z.array(PhotoSchema),
});
export type Recipe = z.infer<typeof RecipeSchema>;

async function decodePhoto(base64: Base64Photo): Promise<Photo> {
  const response = await fetch(`data:image/jpeg;base64,${base64}`);
  return response.blob();
}

export async function recipeFromSync(recipe: SyncRecipe): Promise<Recipe> {
  const extra = [
    recipe.Photo1,
    recipe.Photo2,
    recipe.Photo3,
    recipe.Photo4,
    recipe.Photo5,
    recipe.Photo6,
    recipe.Photo7,
    recipe.Photo8,
    recipe.Photo9,
  ].filter((base64) => base64 !== null);
  const [photo, extraPhotos] = await Promise.all([
    recipe.Photo === null ? null : decodePhoto(recipe.Photo),
    Promise.all(extra.map((base64) => decodePhoto(base64))),
  ]);
  return {
    id: recipe.Id,
    lastModified: recipe.LastModified,
    title: recipe.Title,
    courses: recipe.Courses,
    source: recipe.Source,
    servings: recipe.ServingSize,
    preparationMinutes: recipe.PreparationTime,
    cookingMinutes: recipe.CookingTime,
    ingredients: recipe.Ingredients,
    directions: recipe.Directions,
    notes: recipe.Notes,
    rating: recipe.Rating,
    photo,
    extraPhotos,
  };
}

const UNRATED_STARS = RatingSchema.parse(3);

export function stars(rating: Rating): Rating {
  return rating === 0 ? UNRATED_STARS : rating;
}

export function totalMinutes(recipe: Recipe): Minutes {
  return MinutesSchema.parse(recipe.preparationMinutes + recipe.cookingMinutes);
}
