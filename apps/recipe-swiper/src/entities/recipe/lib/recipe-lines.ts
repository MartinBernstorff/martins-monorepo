import { RecipeTextSchema, type RecipeText } from "@/shared/api";

export function recipeLines(text: RecipeText): RecipeText[] {
  return text.split(/\r\n|\r|\n/u).map((line) => RecipeTextSchema.parse(line));
}
