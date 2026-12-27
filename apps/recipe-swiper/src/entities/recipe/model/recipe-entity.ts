import {
  Base64PhotoSchema,
  EntityIdSchema,
  MinutesSchema,
  RatingSchema,
  RECIPE_PHOTO_KEYS,
  RecipeTextSchema,
  RkTimestampSchema,
  type Base64Photo,
  type RecipePhotoKey,
  type SyncRecipe,
  type SyncRecipeEntity,
} from "@/shared/api";
import type { CachedRecipe } from "../api/recipe-cache";
import { recipeFromSync, type Photo } from "./recipe";
import { sortedCourses } from "./recipe-fields";

export async function cachedRecipeFromSync(entity: SyncRecipeEntity): Promise<CachedRecipe> {
  const filledPhotoSlots = RECIPE_PHOTO_KEYS.filter((key) => entity[key] !== null);
  const withoutPhotos: SyncRecipeEntity = { ...entity };
  for (const key of RECIPE_PHOTO_KEYS) withoutPhotos[key] = null;
  return {
    recipe: await recipeFromSync(entity),
    entity: { id: entity.Id, entity: withoutPhotos, filledPhotoSlots },
  };
}

export function encodePhoto(photo: Photo): Promise<Base64Photo> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const { result } = reader;
      const data = typeof result === "string" ? result.slice(result.indexOf(",") + 1) : "";
      const parsed = Base64PhotoSchema.safeParse(data);
      if (parsed.success) resolve(parsed.data);
      else reject(new Error("Could not encode a recipe photo."));
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("Could not encode a recipe photo."));
    });
    reader.readAsDataURL(photo);
  });
}

export async function entityFromCache({ recipe, entity }: CachedRecipe): Promise<SyncRecipeEntity> {
  const extraPhotos = [...recipe.extraPhotos];
  const photos = await Promise.all(
    entity.filledPhotoSlots.map(async (key): Promise<[RecipePhotoKey, Base64Photo]> => {
      const photo = key === "Photo" ? recipe.photo : extraPhotos.shift();
      if (photo === null || photo === undefined)
        throw new Error("The cached recipe is missing a photo. Reload the recipes.");
      return [key, await encodePhoto(photo)];
    }),
  );
  const full: SyncRecipeEntity = { ...entity.entity };
  for (const [key, base64] of photos) full[key] = base64;
  return full;
}

export type NewRecipeFields = Pick<SyncRecipe, "Title"> &
  Partial<
    Pick<
      SyncRecipe,
      | "Courses"
      | "Source"
      | "ServingSize"
      | "PreparationTime"
      | "CookingTime"
      | "Ingredients"
      | "Directions"
      | "Notes"
      | "Rating"
      | "Photo"
    >
  >;

export function newRecipeEntity(fields: NewRecipeFields): SyncRecipeEntity {
  const empty = RecipeTextSchema.parse("");
  const courses = sortedCourses(fields.Courses ?? []);
  return {
    Id: EntityIdSchema.parse(crypto.randomUUID()),
    LastModified: null,
    IsDeleted: false,
    Title: fields.Title,
    Course: "",
    Courses: courses,
    Categories: [],
    Collections: [],
    Source: fields.Source ?? empty,
    ServingSize: fields.ServingSize ?? empty,
    PreparationTime: fields.PreparationTime ?? MinutesSchema.parse(0),
    CookingTime: fields.CookingTime ?? MinutesSchema.parse(0),
    Ingredients: fields.Ingredients ?? empty,
    Directions: fields.Directions ?? empty,
    Notes: fields.Notes ?? empty,
    Rating: fields.Rating ?? RatingSchema.parse(0),
    IsFavourite: false,
    Photo: fields.Photo ?? null,
    Photo1: null,
    Photo2: null,
    Photo3: null,
    Photo4: null,
    Photo5: null,
    Photo6: null,
    Photo7: null,
    Photo8: null,
    Photo9: null,
    ShareId: null,
    NutServingSize: "",
    NutCalories: null,
    NutTotalFat: null,
    NutSaturatedFat: null,
    NutCholesterol: null,
    NutSodium: null,
    NutTotalCarbohydrate: null,
    NutDietaryFiber: null,
    NutSugars: null,
    NutProtein: null,
    LinkedRecipeIds: [],
    AddedDate: RkTimestampSchema.parse(new Date().toISOString()),
  };
}
