import { z } from "zod";
import {
  EntityIdSchema,
  RecipePhotoKeySchema,
  RkTimestampSchema,
  SyncRecipeEntitySchema,
  type EntityId,
  type RkTimestamp,
  type UserName,
} from "@/shared/api";
import { RecipeSchema, type Recipe } from "../model/recipe";

const CACHE_VERSION = 3;
const RECIPES = "recipes";
const ENTITIES = "entities";
const META = "meta";
const WATERMARK_KEY = "watermark";

export const StoredRecipeEntitySchema = z.object({
  id: EntityIdSchema,
  entity: SyncRecipeEntitySchema,
  filledPhotoSlots: z.array(RecipePhotoKeySchema),
});
export type StoredRecipeEntity = z.infer<typeof StoredRecipeEntitySchema>;

export type CachedRecipe = { recipe: Recipe; entity: StoredRecipeEntity };

export type RecipeCache = {
  recipes: Recipe[];
  watermark: RkTimestamp;
};

function requestResult(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("IndexedDB request failed"));
    });
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => {
      resolve();
    });
    transaction.addEventListener("error", () => {
      reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    });
    transaction.addEventListener("abort", () => {
      reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    });
  });
}

function openDatabase(userName: UserName): Promise<IDBDatabase> {
  const request = indexedDB.open(`swiper.recipes.${userName}`, CACHE_VERSION);
  request.addEventListener("upgradeneeded", () => {
    const db = request.result;
    for (const name of db.objectStoreNames) db.deleteObjectStore(name);
    db.createObjectStore(RECIPES, { keyPath: "id" });
    db.createObjectStore(ENTITIES, { keyPath: "id" });
    db.createObjectStore(META);
  });
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => {
      resolve(request.result);
    });
    request.addEventListener("error", () => {
      reject(request.error ?? new Error("Could not open IndexedDB"));
    });
  });
}

export async function loadRecipeCache(userName: UserName): Promise<RecipeCache | null> {
  const db = await openDatabase(userName);
  try {
    const transaction = db.transaction([RECIPES, META], "readonly");
    const [recipes, watermark] = await Promise.all([
      requestResult(transaction.objectStore(RECIPES).getAll()),
      requestResult(transaction.objectStore(META).get(WATERMARK_KEY)),
    ]);
    const parsed = z
      .object({ recipes: z.array(RecipeSchema), watermark: RkTimestampSchema })
      .safeParse({ recipes, watermark });
    return parsed.success ? parsed.data : null;
  } finally {
    db.close();
  }
}

export async function saveRecipePage(
  userName: UserName,
  page: { recipes: CachedRecipe[]; deletedIds: EntityId[]; watermark: RkTimestamp },
): Promise<void> {
  const db = await openDatabase(userName);
  try {
    const transaction = db.transaction([RECIPES, ENTITIES, META], "readwrite");
    const recipes = transaction.objectStore(RECIPES);
    const entities = transaction.objectStore(ENTITIES);
    for (const { recipe, entity } of page.recipes) {
      recipes.put(recipe);
      entities.put(entity);
    }
    for (const id of page.deletedIds) {
      recipes.delete(id);
      entities.delete(id);
    }
    transaction.objectStore(META).put(page.watermark, WATERMARK_KEY);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}

export async function loadCachedRecipe(
  userName: UserName,
  id: EntityId,
): Promise<{ cached: CachedRecipe; watermark: RkTimestamp } | null> {
  const db = await openDatabase(userName);
  try {
    const transaction = db.transaction([RECIPES, ENTITIES, META], "readonly");
    const [recipe, entity, watermark] = await Promise.all([
      requestResult(transaction.objectStore(RECIPES).get(id)),
      requestResult(transaction.objectStore(ENTITIES).get(id)),
      requestResult(transaction.objectStore(META).get(WATERMARK_KEY)),
    ]);
    const parsed = z
      .object({
        cached: z.object({ recipe: RecipeSchema, entity: StoredRecipeEntitySchema }),
        watermark: RkTimestampSchema,
      })
      .safeParse({ cached: { recipe, entity }, watermark });
    return parsed.success ? parsed.data : null;
  } finally {
    db.close();
  }
}

export async function loadRecipeWatermark(userName: UserName): Promise<RkTimestamp | null> {
  const db = await openDatabase(userName);
  try {
    const transaction = db.transaction(META, "readonly");
    const watermark = await requestResult(transaction.objectStore(META).get(WATERMARK_KEY));
    const parsed = RkTimestampSchema.safeParse(watermark);
    return parsed.success ? parsed.data : null;
  } finally {
    db.close();
  }
}

export async function saveCachedRecipe(userName: UserName, cached: CachedRecipe): Promise<void> {
  const db = await openDatabase(userName);
  try {
    const transaction = db.transaction([RECIPES, ENTITIES], "readwrite");
    transaction.objectStore(RECIPES).put(cached.recipe);
    transaction.objectStore(ENTITIES).put(cached.entity);
    await transactionDone(transaction);
  } finally {
    db.close();
  }
}
