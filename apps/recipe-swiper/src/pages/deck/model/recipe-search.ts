import { z } from "zod";
import type { CourseName, RecipeText } from "@/shared/api";
import type { Recipe } from "@/entities/recipe";

export const SearchQuerySchema = z.string().brand<"SearchQuery">();
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const EMPTY_QUERY = SearchQuerySchema.parse("");

const FoldedTextSchema = z.string().brand<"FoldedText">();
type FoldedText = z.infer<typeof FoldedTextSchema>;

function folded(text: RecipeText | CourseName | SearchQuery): FoldedText {
  return FoldedTextSchema.parse(
    text.normalize("NFD").replaceAll(/\p{M}/gu, "").toLocaleLowerCase(),
  );
}

function queryWords(query: SearchQuery): FoldedText[] {
  return folded(query)
    .split(/\s+/u)
    .filter((word) => word !== "")
    .map((word) => FoldedTextSchema.parse(word));
}

export function isBlankQuery(query: SearchQuery): boolean {
  return queryWords(query).length === 0;
}

export function searchRecipes(recipes: readonly Recipe[], query: SearchQuery): Recipe[] {
  const words = queryWords(query);
  if (words.length === 0) return [];
  const scored = recipes.flatMap((recipe) => {
    const title = folded(recipe.title);
    const fields = [title, ...recipe.courses.map(folded)];
    if (recipe.ingredients !== null) fields.push(folded(recipe.ingredients));
    if (!words.every((word) => fields.some((field) => field.includes(word)))) return [];
    return [{ recipe, inTitle: words.every((word) => title.includes(word)) }];
  });
  return scored
    .toSorted(
      (a, b) =>
        Number(b.inTitle) - Number(a.inTitle) || a.recipe.title.localeCompare(b.recipe.title),
    )
    .map(({ recipe }) => recipe);
}
