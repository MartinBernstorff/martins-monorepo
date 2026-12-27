import { z } from "zod";
import {
  maxRkTimestamp,
  pullPages,
  sync,
  SYNC_FROM_SCRATCH,
  syncEntityResponseSchema,
  SyncMealSchema,
  type AccessToken,
  type EntityId,
  type RkTimestamp,
  type SyncMeal,
} from "@/shared/api";

export type PushedMeal = SyncMeal & { LastModified: RkTimestamp };

const PushResponseSchema = z.object({
  MealSyncEntityResponse: syncEntityResponseSchema(z.unknown()),
});

export async function pullMeals(
  accessToken: AccessToken,
): Promise<{ meals: SyncMeal[]; watermark: RkTimestamp }> {
  const meals = new Map<EntityId, SyncMeal>();
  let watermark = SYNC_FROM_SCRATCH;
  for await (const page of pullPages(accessToken, "Meal", SyncMealSchema, SYNC_FROM_SCRATCH)) {
    for (const meal of page.items) meals.set(meal.Id, meal);
    for (const id of page.deletedIds) meals.delete(id);
    watermark = maxRkTimestamp(watermark, page.watermark);
  }
  return { meals: [...meals.values()], watermark };
}

export async function pushMeals(
  accessToken: AccessToken,
  watermark: RkTimestamp,
  meals: readonly SyncMeal[],
): Promise<{ accepted: PushedMeal[]; missing: EntityId[] }> {
  const response = await sync(
    accessToken,
    {
      MealSyncEntityRequest: {
        MaxLastModified: watermark,
        SyncEntities: [...meals],
        LocalChangesIds: meals.map((meal) => meal.Id),
      },
    },
    PushResponseSchema,
  );
  const lastModified = new Map(
    response.MealSyncEntityResponse.UpdatedLocalItems.map((local) => [
      local.Id,
      local.LastModified,
    ]),
  );
  const accepted: PushedMeal[] = [];
  const missing: EntityId[] = [];
  for (const meal of meals) {
    const serverLastModified = lastModified.get(meal.Id);
    if (serverLastModified === undefined) missing.push(meal.Id);
    else accepted.push({ ...meal, LastModified: serverLastModified });
  }
  return { accepted, missing };
}
