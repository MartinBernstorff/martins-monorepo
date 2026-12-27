import { createCollection } from "@tanstack/react-db";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { useSyncExternalStore } from "react";
import {
  ByteCountSchema,
  compareRkTimestamps,
  pullPages,
  pushRecipe,
  queryClient,
  SYNC_FROM_SCRATCH,
  SyncRecipeEntitySchema,
  type ByteCount,
  type EntityId,
  type PulledPage,
  type Session,
  type SyncRecipeEntity,
} from "@/shared/api";
import {
  loadCachedRecipe,
  loadRecipeCache,
  loadRecipeWatermark,
  saveCachedRecipe,
  saveRecipePage,
  type CachedRecipe,
} from "../api/recipe-cache";
import { CountSchema, type Count } from "@/shared/lib/count";
import { type Recipe } from "./recipe";
import {
  cachedRecipeFromSync,
  entityFromCache,
  newRecipeEntity,
  type NewRecipeFields,
} from "./recipe-entity";
import type { RecipeChanges } from "./recipe-fields";

const RECIPE_CHANGE_KEYS = [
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
] as const satisfies readonly (keyof RecipeChanges)[];

export class RecipeChangedElsewhereError extends Error {
  constructor() {
    super("This recipe changed elsewhere.");
    this.name = "RecipeChangedElsewhereError";
  }
}

function isNotOlder(next: Recipe, known: Recipe | undefined): boolean {
  if (known?.lastModified === null || known?.lastModified === undefined) return true;
  if (next.lastModified === null) return false;
  return compareRkTimestamps(next.lastModified, known.lastModified) >= 0;
}

export type RecipePullProgress = {
  pulling: boolean;
  receivedBytes: ByteCount;
  pagesDone: Count;
  error: Error | null;
};

const IDLE: RecipePullProgress = {
  pulling: false,
  receivedBytes: ByteCountSchema.parse(0),
  pagesDone: CountSchema.parse(0),
  error: null,
};

function createProgressStore() {
  let progress = IDLE;
  const listeners = new Set<() => void>();
  return {
    get: () => progress,
    set: (next: RecipePullProgress) => {
      progress = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

function createRecipesCollection(session: Session) {
  const progress = createProgressStore();
  const recipes = new Map<Recipe["id"], Recipe>();

  const collection = createCollection(
    queryCollectionOptions({
      queryKey: ["recipes", session.userName],
      queryClient,
      getKey: (recipe: Recipe) => recipe.id,
      staleTime: Number.POSITIVE_INFINITY,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
      queryFn: async (): Promise<Recipe[]> => {
        const cache = await loadRecipeCache(session.userName).catch(() => null);
        for (const recipe of cache?.recipes ?? [])
          if (isNotOlder(recipe, recipes.get(recipe.id))) recipes.set(recipe.id, recipe);
        if (recipes.size > 0) await collection.utils.writeUpsert([...recipes.values()]);

        progress.set({ ...IDLE, pulling: true });
        try {
          const pages = pullPages(
            session.accessToken,
            "Recipe",
            SyncRecipeEntitySchema,
            cache?.watermark ?? SYNC_FROM_SCRATCH,
            {
              onProgress: (receivedBytes) => {
                const step = 256 * 1024;
                const previous = progress.get().receivedBytes;
                if (Math.floor(receivedBytes / step) === Math.floor(previous / step)) return;
                progress.set({ ...progress.get(), receivedBytes });
              },
            },
          );
          for await (const page of pages) {
            await applyPage(page);
            progress.set({
              ...progress.get(),
              pulling: page.hasMore,
              receivedBytes: ByteCountSchema.parse(0),
              pagesDone: CountSchema.parse(progress.get().pagesDone + 1),
            });
          }
        } catch (error) {
          const failure = error instanceof Error ? error : new Error("Could not load recipes.");
          progress.set({ ...progress.get(), error: failure });
          throw failure;
        } finally {
          progress.set({ ...progress.get(), pulling: false });
        }
        return [...recipes.values()];
      },
    }),
  );

  async function applyPage(page: PulledPage<SyncRecipeEntity>): Promise<CachedRecipe[]> {
    const pulled = await Promise.all(page.items.map(cachedRecipeFromSync));
    const fresh = pulled.filter(({ recipe }) => isNotOlder(recipe, recipes.get(recipe.id)));
    const changed = fresh.map(({ recipe }) => recipe);
    const deletedIds = page.deletedIds.filter((id) => recipes.has(id));
    for (const recipe of changed) recipes.set(recipe.id, recipe);
    for (const id of deletedIds) recipes.delete(id);

    await collection.utils.writeBatch(() => {
      if (changed.length > 0) void collection.utils.writeUpsert(changed);
      if (deletedIds.length > 0) void collection.utils.writeDelete(deletedIds);
    });
    await saveRecipePage(session.userName, {
      recipes: fresh,
      deletedIds: page.deletedIds,
      watermark: page.watermark,
    }).catch(() => null);
    return fresh;
  }

  async function updateRecipe(
    id: EntityId,
    changes: RecipeChanges,
    basis: RecipeChanges = {},
  ): Promise<Recipe> {
    const notLoaded = "This recipe is not loaded yet. Wait for the recipes to load and retry.";
    const watermark = await loadRecipeWatermark(session.userName);
    if (watermark === null) throw new Error(notLoaded);

    let latestWatermark = watermark;
    let pulled: CachedRecipe | null = null;
    let deleted = false;
    const pages = pullPages(session.accessToken, "Recipe", SyncRecipeEntitySchema, watermark);
    for await (const page of pages) {
      const match = (await applyPage(page)).find(({ recipe }) => recipe.id === id);
      if (match !== undefined) {
        pulled = match;
        deleted = false;
      }
      if (page.deletedIds.includes(id)) deleted = true;
      latestWatermark = page.watermark;
    }
    if (deleted) throw new Error("This recipe was deleted elsewhere.");

    const cached = pulled ?? (await loadCachedRecipe(session.userName, id))?.cached ?? null;
    if (cached === null) throw new Error(notLoaded);
    const latest = cached.entity.entity;
    const changedElsewhere = RECIPE_CHANGE_KEYS.some(
      (key) => key in basis && JSON.stringify(basis[key]) !== JSON.stringify(latest[key]),
    );
    if (changedElsewhere) throw new RecipeChangedElsewhereError();

    const entity = { ...(await entityFromCache(cached)), ...changes };
    const lastModified = await pushRecipe(session.accessToken, latestWatermark, entity);
    const saved = await cachedRecipeFromSync({ ...entity, LastModified: lastModified });
    recipes.set(id, saved.recipe);
    await collection.utils.writeUpsert(saved.recipe);
    await saveCachedRecipe(session.userName, saved).catch(() => null);
    return saved.recipe;
  }

  async function createRecipe(fields: NewRecipeFields): Promise<Recipe> {
    const watermark = await loadRecipeWatermark(session.userName);
    if (watermark === null)
      throw new Error("The recipes are not loaded yet. Wait for them to load and retry.");
    const entity = newRecipeEntity(fields);
    const lastModified = await pushRecipe(session.accessToken, watermark, entity);
    const saved = await cachedRecipeFromSync({ ...entity, LastModified: lastModified });
    recipes.set(saved.recipe.id, saved.recipe);
    await collection.utils.writeUpsert(saved.recipe);
    await saveCachedRecipe(session.userName, saved).catch(() => null);
    return saved.recipe;
  }

  return { collection, progress, updateRecipe, createRecipe };
}

type RecipesStore = ReturnType<typeof createRecipesCollection>;

let current: { session: Session; store: RecipesStore } | null = null;

export function recipesStore(session: Session): RecipesStore {
  if (current?.session.accessToken === session.accessToken) return current.store;
  if (current) void current.store.collection.cleanup();
  current = { session, store: createRecipesCollection(session) };
  return current.store;
}

export function useRecipePullProgress(store: RecipesStore): RecipePullProgress {
  return useSyncExternalStore(store.progress.subscribe, store.progress.get);
}
