import { z } from "zod";
import { readCleanPrompt } from "@/entities/recipe";
import {
  askClaude,
  ClaudeError,
  ClaudePromptSchema,
  MinutesSchema,
  RatingSchema,
  RecipeTextSchema,
  type AnthropicApiKey,
  type ClaudePrompt,
  type CourseName,
} from "@/shared/api";
import { RemotePhotoUrlSchema, type RecipeDraft, type RecipeUrl } from "../model/recipe-draft";

const READ_INSTRUCTIONS = `\
Read the recipe on the web page at the URL the user gives, using web_fetch, and return it in
the fields of the answer.

- Ingredients and directions: write them following the clean instructions below. Write each
  ingredient as plain text on its own line, without a bullet point prefix ("-", "*" or "•").
- Other fields: keep the page's language and wording. Do not translate, shorten or add
  anything.
- Times in whole minutes; 0 when the page does not give one.
- Servings as written, e.g. "4" or "4-6 servings"; empty when not given.
- Notes: the page's tips, notes or storage advice that belong to the recipe; empty when none.
- Photo URL: the absolute URL of the recipe's main photo, or null when you cannot find one.
- Courses: pick the courses from the user's list that fit the recipe; none if none fit. Never
  name a course that is not on the list.
- If the page cannot be fetched or has no recipe, set recipe to null and say why in failure.`;

function readPrompt(cleanPrompt: ClaudePrompt): ClaudePrompt {
  return ClaudePromptSchema.parse(
    `${READ_INSTRUCTIONS}\n\n<clean_instructions>\n${cleanPrompt}\n</clean_instructions>`,
  );
}

const ReadFailureSchema = z.string().brand<"ReadFailure">();

const ReadAnswerSchema = z.object({
  failure: ReadFailureSchema.nullable().describe(
    "Why no recipe could be read; null when recipe is set.",
  ),
  recipe: z
    .object({
      title: RecipeTextSchema,
      servings: RecipeTextSchema,
      preparationMinutes: MinutesSchema,
      cookingMinutes: MinutesSchema,
      ingredients: RecipeTextSchema.describe(
        "The ingredients, one per line, as plain text without a bullet point prefix.",
      ),
      directions: RecipeTextSchema.describe("The directions, one step per line."),
      notes: RecipeTextSchema,
      photoUrl: z.string().nullable(),
      courses: z.array(z.string()).describe("Courses from the user's list only."),
    })
    .nullable(),
});

export async function readRecipe({
  apiKey,
  url,
  courses,
  cleanPrompt = readCleanPrompt(),
  signal,
}: {
  apiKey: AnthropicApiKey;
  url: RecipeUrl;
  courses: readonly CourseName[];
  cleanPrompt?: ClaudePrompt;
  signal?: AbortSignal | undefined;
}): Promise<RecipeDraft> {
  const user = ClaudePromptSchema.parse(
    [
      `<url>${url}</url>`,
      `<courses>\n${courses.map((course) => `- ${course}`).join("\n")}\n</courses>`,
    ].join("\n"),
  );
  const answer = await askClaude({
    apiKey,
    system: readPrompt(cleanPrompt),
    user,
    schema: ReadAnswerSchema,
    tools: [{ type: "web_fetch_20260209", name: "web_fetch", max_uses: 3 }],
    signal,
  });
  const { recipe } = answer;
  if (recipe === null)
    throw new ClaudeError(answer.failure ?? "Claude found no recipe on that page.");

  const photoUrl = RemotePhotoUrlSchema.safeParse(recipe.photoUrl);
  return {
    fields: {
      Title: recipe.title,
      Courses: courses.filter((course) => recipe.courses.includes(course)),
      Source: RecipeTextSchema.parse(url),
      ServingSize: recipe.servings,
      PreparationTime: recipe.preparationMinutes,
      CookingTime: recipe.cookingMinutes,
      Ingredients: recipe.ingredients,
      Directions: recipe.directions,
      Notes: recipe.notes,
      Rating: RatingSchema.parse(0),
    },
    photoUrl: photoUrl.success ? photoUrl.data : null,
  };
}
