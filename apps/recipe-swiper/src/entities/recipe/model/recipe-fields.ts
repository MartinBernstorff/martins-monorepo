import { RecipeTextSchema, type CourseName, type RecipeText, type SyncRecipe } from "@/shared/api";
import type { Recipe } from "./recipe";

export type RecipeChanges = Partial<
  Pick<
    SyncRecipe,
    | "Title"
    | "Courses"
    | "Source"
    | "ServingSize"
    | "PreparationTime"
    | "CookingTime"
    | "Ingredients"
    | "Directions"
    | "Notes"
    | "Rating"
  >
>;

export type EditableRecipeFields = {
  [Field in keyof RecipeChanges]-?: NonNullable<RecipeChanges[Field]>;
};

const EDITABLE_KEYS = [
  "Title",
  "Courses",
  "Source",
  "ServingSize",
  "PreparationTime",
  "CookingTime",
  "Ingredients",
  "Directions",
  "Notes",
  "Rating",
] as const satisfies readonly (keyof EditableRecipeFields)[];

export function sortedCourses(courses: readonly CourseName[]): CourseName[] {
  return courses.toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "accent" }));
}

function serverFields(recipe: Recipe): Required<RecipeChanges> {
  return {
    Title: recipe.title,
    Courses: recipe.courses,
    Source: recipe.source,
    ServingSize: recipe.servings,
    PreparationTime: recipe.preparationMinutes,
    CookingTime: recipe.cookingMinutes,
    Ingredients: recipe.ingredients,
    Directions: recipe.directions,
    Notes: recipe.notes,
    Rating: recipe.rating,
  };
}

export function editableFields(recipe: Recipe): EditableRecipeFields {
  const empty = RecipeTextSchema.parse("");
  const orEmpty = (text: RecipeText | null) => text ?? empty;
  return {
    Title: recipe.title,
    Courses: sortedCourses(recipe.courses),
    Source: orEmpty(recipe.source),
    ServingSize: orEmpty(recipe.servings),
    PreparationTime: recipe.preparationMinutes,
    CookingTime: recipe.cookingMinutes,
    Ingredients: orEmpty(recipe.ingredients),
    Directions: orEmpty(recipe.directions),
    Notes: orEmpty(recipe.notes),
    Rating: recipe.rating,
  };
}

export function fieldChanges(
  recipe: Recipe,
  edited: EditableRecipeFields,
): { changes: RecipeChanges; basis: RecipeChanges } {
  const before = editableFields(recipe);
  const server = serverFields(recipe);
  const after = { ...edited, Courses: sortedCourses(edited.Courses) };
  const changed = EDITABLE_KEYS.filter(
    (key) => JSON.stringify(after[key]) !== JSON.stringify(before[key]),
  );
  const changes: RecipeChanges = {};
  const basis: RecipeChanges = {};
  for (const key of changed) {
    copyField(changes, after, key);
    copyField(basis, server, key);
  }
  return { changes, basis };
}

function copyField<Key extends keyof RecipeChanges>(
  target: RecipeChanges,
  source: Required<RecipeChanges>,
  key: Key,
): void {
  target[key] = source[key];
}
