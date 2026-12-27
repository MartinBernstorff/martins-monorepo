import { z } from "zod";
import { RecipeTextSchema, type RecipeText } from "@/shared/api";
import { recipeSections } from "./recipe-sections";

export const StepNumberSchema = z.number().int().brand<"StepNumber">();
export type StepNumber = z.infer<typeof StepNumberSchema>;

export type RecipeStep = { number: StepNumber; text: RecipeText };

export type StepSection = {
  name: RecipeText | null;
  steps: RecipeStep[];
};

const LEADING_MARK = /^(?:(?:step\s*)?\d+\s*[.):-]|[-*•])\s+/iu;

export function recipeSteps(directions: RecipeText): StepSection[] {
  let count = 0;
  return recipeSections(directions).map((section) => ({
    name: section.name,
    steps: section.lines
      .filter((line) => line !== "")
      .map((line) => {
        count += 1;
        return {
          number: StepNumberSchema.parse(count),
          text: RecipeTextSchema.parse(line.replace(LEADING_MARK, "")),
        };
      }),
  }));
}
