import { z } from "zod";
import { sync } from "./client";
import { RecipeKeeperError } from "./errors";
import {
  syncEntityResponseSchema,
  type AccessToken,
  type RkTimestamp,
  type SyncRecipeEntity,
} from "./schemas";

const PushResponseSchema = z.object({
  RecipeSyncEntityResponse: syncEntityResponseSchema(z.unknown()),
});

export async function pushRecipe(
  accessToken: AccessToken,
  watermark: RkTimestamp,
  recipe: SyncRecipeEntity,
): Promise<RkTimestamp> {
  const response = await sync(
    accessToken,
    {
      RecipeSyncEntityRequest: {
        MaxLastModified: watermark,
        SyncEntities: [recipe],
        LocalChangesIds: [recipe.Id],
      },
    },
    PushResponseSchema,
  );
  const accepted = response.RecipeSyncEntityResponse.UpdatedLocalItems.find(
    (item) => item.Id === recipe.Id,
  );
  if (accepted === undefined)
    throw new RecipeKeeperError("Recipe Keeper did not accept the recipe.", null);
  return accepted.LastModified;
}
