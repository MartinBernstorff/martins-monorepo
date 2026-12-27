import {
  ShoppingListItemNameSchema,
  type RecipeText,
  type ShoppingListItemName,
} from "@/shared/api";
import { isSectionLine, recipeLines } from "@/entities/recipe";

const MAX_NAME_LENGTH = 100;

function withoutFormatting(line: string): string {
  let bold = false;
  let italic = false;
  let result = "";
  for (let i = 0; i < line.length; i += 1) {
    const c = line.charAt(i);
    const hasLater = i < line.length - 1 && line.includes(c, i + 1);
    if (c === "*") {
      if (bold) {
        bold = false;
        continue;
      }
      if (hasLater) {
        bold = true;
        continue;
      }
    }
    if (c === "_") {
      if (italic) {
        italic = false;
        continue;
      }
      if (hasLater) {
        italic = true;
        continue;
      }
    }
    result += c;
  }
  return result;
}

export function shoppingListNames(ingredients: RecipeText | null): ShoppingListItemName[] {
  if (ingredients === null) return [];
  return recipeLines(ingredients)
    .filter((line) => !isSectionLine(line))
    .map((line) => withoutFormatting(line).trim())
    .filter((name) => name !== "" && !name.endsWith(":"))
    .map((name) => ShoppingListItemNameSchema.parse(name.slice(0, MAX_NAME_LENGTH)));
}
