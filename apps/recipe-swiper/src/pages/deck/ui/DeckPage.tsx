import { useLiveQuery } from "@tanstack/react-db";
import { AnimatePresence } from "motion/react";
import { Heart, ListFilter, Plus, RotateCcw, RotateCw, ShoppingCart, Undo2, X } from "lucide-react";
import { useState } from "react";
import {
  nowEpochMs,
  useAnthropicApiKey,
  type ByteCount,
  type EntityId,
  type Session,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { countOf } from "@/shared/lib/count";
import { DisplayTextSchema, type DisplayText } from "@/shared/lib/display-text";
import { shoppingListNames } from "../lib/shopping-list-names";
import {
  courseOptions,
  effectiveCourseFilter,
  isFilterActive,
  missingCourses,
  useStoredCourseFilter,
} from "../model/course-filter";
import { coursesCollection } from "@/entities/course";
import { recipesStore, useRecipePullProgress, type RecipePullProgress } from "@/entities/recipe";
import { RecipeDetail } from "@/widgets/recipe-detail";
import { today } from "../lib/calendar-date";
import { useCooldowns } from "../model/cooldowns";
import { buildDeck, extendOrder, keptOrder, passesCourseFilter } from "../model/deck";
import { useGroceriesOnPick } from "../model/groceries-setting";
import { useRemoveAfterGroceries } from "../model/remove-after-groceries-setting";
import { useShuffleRandomness } from "../model/shuffle-setting";
import {
  latestPlannedDays,
  mealPlanCollection,
  removePlannedMeal,
  reorderPicks,
  plannedMeals,
  useMealPlanLoad,
} from "../model/meal-plan";
import {
  groceriesCollection,
  shoppingListsCollection,
  useShoppingListChoice,
  useShoppingListsLoad,
} from "@/entities/shopping-list";
import type { Recipe } from "@/entities/recipe";
import { EMPTY_QUERY, type SearchQuery } from "../model/recipe-search";
import { additionsCollection, recipesWithAddedIngredients } from "../model/additions";
import { latestSkips, skipsCollection, useSkipsLoad } from "../model/skips";
import { useSwipeSession, type Decision } from "../model/swipe-session";
import { CourseFilterSheet } from "./CourseFilterSheet";
import { IngredientsPrompt } from "./IngredientsPrompt";
import { PicksSheet } from "./PicksSheet";
import { DetailActions } from "./DetailActions";
import { SearchSheet } from "./SearchSheet";
import { SettingsSheet } from "./SettingsSheet";
import { SwipeCard } from "./SwipeCard";

const STACK_SIZE = 2;

function formatMegabytes(bytes: ByteCount): DisplayText {
  return DisplayTextSchema.parse(`${(bytes / 1_000_000).toFixed(1)} MB`);
}

export function DeckPage({
  session,
  onOpenIngest,
  onOpenShoppingList,
}: {
  session: Session;
  onOpenIngest: () => void;
  onOpenShoppingList: () => void;
}) {
  const store = recipesStore(session);
  const { data: recipes } = useLiveQuery((q) => q.from({ recipe: store.collection }), [store]);
  const progress = useRecipePullProgress(store);
  const lists = shoppingListsCollection(session);
  const { data: shoppingLists } = useLiveQuery((q) => q.from({ list: lists }), [lists]);
  const shoppingList = useShoppingListChoice(shoppingLists);
  const shoppingListsLoad = useShoppingListsLoad(session);
  const groceriesOnPick = useGroceriesOnPick();
  const removeAfterGroceries = useRemoveAfterGroceries();
  const shuffleRandomness = useShuffleRandomness();
  const {
    swiped,
    ownMealIds,
    ownSkipIds,
    ownAdditionIds,
    ingredientsAdded,
    clearSkipped,
    exitDecision,
    restored,
    canUndo,
    offer,
    swipe,
    addOfferedIngredients,
    addPickIngredients,
    dismissOffer,
    undo,
  } = useSwipeSession({
    session,
    shoppingList: shoppingList.chosen,
    groceriesOnPick,
  });
  const [sessionStart] = useState(nowEpochMs);
  const [shuffleDay] = useState(today);
  const meals = mealPlanCollection(session);
  const { data: mealRows, isReady: mealsReady } = useLiveQuery(
    (q) => q.from({ meal: meals }),
    [meals],
  );
  const mealPlanLoad = useMealPlanLoad(session);
  const skips = skipsCollection(session);
  const { data: skipRows, isReady: skipsReady } = useLiveQuery(
    (q) => q.from({ skip: skips }),
    [skips],
  );
  const skipsLoad = useSkipsLoad(session);
  const groceries = groceriesCollection(session);
  const { data: groceryRows } = useLiveQuery((q) => q.from({ item: groceries }), [groceries]);
  const additions = additionsCollection(session);
  const { data: additionRows, isReady: additionsReady } = useLiveQuery(
    (q) => q.from({ entry: additions }),
    [additions],
  );
  const uncheckedCount = countOf(
    groceryRows.filter(
      (item) => item.ShoppingListId === shoppingList.chosen?.Id && !item.IsChecked,
    ),
  );
  const { settings, cooldowns } = useCooldowns({
    skippedAt: latestSkips(skipRows.filter((item) => !ownSkipIds.has(item.Id))),
    plannedUntil: latestPlannedDays(
      mealRows.filter((meal) => !ownMealIds.has(meal.Id)),
      recipes,
    ),
  });
  const withAddedIngredients =
    additionsReady && mealsReady
      ? new Set([
          ...recipesWithAddedIngredients({
            entries: additionRows.filter((entry) => !ownAdditionIds.has(entry.Id)),
            meals: mealRows,
            recipes,
            yesWeeks: settings.yesWeeks,
            now: nowEpochMs(),
          }),
          ...ingredientsAdded,
        ])
      : null;

  const courses = coursesCollection(session);
  const { data: courseRows, isReady: coursesReady } = useLiveQuery(
    (q) => q.from({ course: courses }),
    [courses],
  );
  const options = courseOptions(
    courseRows.map((course) => course.Name),
    recipes,
  );
  const knownCourses = coursesReady ? new Set(options.map((option) => option.name)) : null;
  const [storedFilter, setStoredFilter] = useStoredCourseFilter();
  const courseFilter = effectiveCourseFilter(storedFilter, knownCourses);
  const filterActive = isFilterActive(courseFilter);
  const matchCount = countOf(recipes.filter((recipe) => passesCourseFilter(recipe, courseFilter)));
  const recipeCount = countOf(recipes);
  const [filterOpen, setFilterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const anthropicApiKey = useAnthropicApiKey(session.userName);
  const [picksOpen, setPicksOpen] = useState(false);
  const recipesByTitle = new Map(recipes.toReversed().map((recipe) => [recipe.title, recipe]));
  const picks = plannedMeals(mealRows).map(({ meal, day }) => ({
    meal,
    day,
    recipe: recipesByTitle.get(meal.Title) ?? null,
  }));

  const [order, setOrder] = useState<readonly EntityId[]>([]);
  const [orderRandomness, setOrderRandomness] = useState(shuffleRandomness);
  const deck = buildDeck({ recipes, order, courseFilter, cooldowns, sessionStart, swiped });
  const history = {
    ready: mealsReady && skipsReady,
    failed: mealPlanLoad.failed || skipsLoad.failed,
    onRetry: () => {
      if (mealPlanLoad.failed) mealPlanLoad.retry();
      if (skipsLoad.failed) skipsLoad.retry();
    },
  };
  const stack = deck.slice(0, STACK_SIZE);
  const visible = stack.map((recipe) => recipe.id);
  const nextOrder = extendOrder({
    order: shuffleRandomness === orderRandomness ? order : keptOrder(order, visible),
    recipes,
    visible,
    day: shuffleDay,
    randomness: shuffleRandomness,
  });
  if (nextOrder !== order) setOrder(nextOrder);
  if (shuffleRandomness !== orderRandomness) setOrderRandomness(shuffleRandomness);

  const top = stack[0];
  const [openId, setOpenId] = useState<EntityId | null>(null);
  const deckDetail = top && top.id === openId ? top : null;
  const [openPickId, setOpenPickId] = useState<EntityId | null>(null);
  const openPick = picks.find((pick) => pick.meal.Id === openPickId) ?? null;
  const pickDetail = openPick?.recipe ?? null;
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState<SearchQuery>(EMPTY_QUERY);
  const [openSearchId, setOpenSearchId] = useState<EntityId | null>(null);
  const searchDetail = recipes.find((recipe) => recipe.id === openSearchId) ?? null;
  const detail = deckDetail ?? pickDetail ?? searchDetail;

  const overlayOpen =
    detail !== null || filterOpen || settingsOpen || picksOpen || searchOpen || offer !== null;

  function decide(recipe: Recipe, decision: Decision): void {
    setOpenId(null);
    setOpenSearchId(null);
    swipe(recipe, decision);
  }

  return (
    <div className="fixed inset-0 overflow-hidden overscroll-none">
      <main className="mx-auto flex h-full max-w-md flex-col gap-4 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <header className="flex h-12 shrink-0 touch-none items-center gap-2">
          <SyncStatus
            progress={progress}
            hasRecipes={recipes.length > 0}
            history={history}
            onRetry={() => void store.collection.utils.refetch()}
          />
          <HotkeyButton
            hotkey="I"
            variant="ghost"
            size="sm"
            className="shrink-0"
            aria-label="Add a recipe from a URL"
            disabled={overlayOpen}
            onClick={onOpenIngest}
          >
            <Plus aria-hidden />
          </HotkeyButton>
          <HotkeyButton
            hotkey="F"
            variant={filterActive ? "secondary" : "ghost"}
            size="sm"
            className={cn("shrink-0", filterActive && "text-primary")}
            aria-label={filterActive ? "Course filter (active)" : "Course filter"}
            disabled={detail !== null || settingsOpen || picksOpen || searchOpen}
            onClick={() => {
              setFilterOpen((open) => !open);
            }}
          >
            <ListFilter aria-hidden />
            <span
              className={cn("size-1.5 rounded-full bg-current", !filterActive && "invisible")}
              aria-hidden
            />
          </HotkeyButton>
          <SettingsSheet
            userName={session.userName}
            settings={settings}
            groceriesOnPick={groceriesOnPick}
            removeAfterGroceries={removeAfterGroceries}
            shuffleRandomness={shuffleRandomness}
            shoppingList={{
              lists: shoppingLists,
              chosen: shoppingList.chosen,
              onChoose: shoppingList.choose,
              failed: shoppingListsLoad.failed,
              onRetry: shoppingListsLoad.retry,
            }}
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            disabled={detail !== null || filterOpen || picksOpen || searchOpen}
          />
          <SearchSheet
            recipes={recipes}
            query={searchQuery}
            onQueryChange={setSearchQuery}
            open={searchOpen}
            onOpenChange={setSearchOpen}
            onOpenRecipe={(recipe) => {
              setSearchOpen(false);
              setOpenSearchId(recipe.id);
            }}
            disabled={detail !== null || filterOpen || settingsOpen || picksOpen}
          />
        </header>

        <CourseFilterSheet
          open={filterOpen}
          onOpenChange={setFilterOpen}
          courses={options}
          missing={missingCourses(storedFilter, knownCourses)}
          stored={storedFilter}
          onChange={setStoredFilter}
          matchCount={matchCount}
          totalCount={recipeCount}
        />

        <section className="relative min-h-0 flex-1 touch-none" aria-label="Recipe cards">
          <AnimatePresence custom={exitDecision} initial={false}>
            {stack.map((recipe, index) => (
              <SwipeCard
                key={recipe.id}
                recipe={recipe}
                isTop={index === 0}
                enterFrom={restored?.recipeId === recipe.id ? restored.decision : null}
                onSwipe={(decision) => {
                  decide(recipe, decision);
                }}
                onOpen={
                  index === 0 &&
                  !detail &&
                  !filterOpen &&
                  !settingsOpen &&
                  !picksOpen &&
                  !searchOpen
                    ? () => {
                        setOpenId(recipe.id);
                      }
                    : null
                }
              />
            ))}
          </AnimatePresence>
          {!top && (
            <EmptyDeck
              progress={progress}
              hasRecipes={recipes.length > 0}
              historyReady={history.ready}
              hasSkips={skipRows.length > 0}
              onClearSkips={clearSkipped}
              onRetry={() => void store.collection.utils.refetch()}
            />
          )}
        </section>

        <footer className="flex shrink-0 touch-none items-center justify-center gap-4">
          <HotkeyButton
            hotkey="Z"
            variant="outline"
            className="size-12 rounded-full shadow-md"
            showHotkeyHint={false}
            aria-label="Undo last swipe"
            disabled={!canUndo || overlayOpen}
            onClick={undo}
          >
            <Undo2 className="size-6 text-amber-500" strokeWidth={3} aria-hidden />
          </HotkeyButton>
          <HotkeyButton
            hotkey="N"
            variant="outline"
            className="size-16 rounded-full shadow-md"
            showHotkeyHint={false}
            aria-label="No"
            disabled={!top || overlayOpen}
            onClick={() => {
              if (top) decide(top, "no");
            }}
          >
            <X className="size-8 text-rose-500" strokeWidth={3.5} aria-hidden />
          </HotkeyButton>
          <HotkeyButton
            hotkey="Y"
            variant="outline"
            className="size-16 rounded-full shadow-md"
            showHotkeyHint={false}
            aria-label="Yes"
            disabled={!top || overlayOpen}
            onClick={() => {
              if (top) decide(top, "yes");
            }}
          >
            <Heart className="size-8 fill-current text-emerald-500" aria-hidden />
          </HotkeyButton>
          <PicksSheet
            picks={picks}
            open={picksOpen}
            onOpenChange={setPicksOpen}
            onOpenRecipe={(pick) => {
              setPicksOpen(false);
              setOpenPickId(pick.meal.Id);
            }}
            onRemove={(pick) => {
              void removePlannedMeal(session, pick);
            }}
            onReorder={(mealIds) => reorderPicks(session, picks, mealIds)}
            disabled={detail !== null || filterOpen || settingsOpen || searchOpen}
          />
          <HotkeyButton
            hotkey="L"
            variant="outline"
            className="relative size-12 rounded-full shadow-md"
            showHotkeyHint={false}
            aria-label={`Shopping list, ${uncheckedCount} items`}
            disabled={overlayOpen}
            onClick={onOpenShoppingList}
          >
            <ShoppingCart className="size-6 text-violet-500" strokeWidth={2.5} aria-hidden />
            {uncheckedCount > 0 && (
              <span
                className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-muted-foreground px-1 text-xs font-semibold text-background tabular-nums"
                aria-hidden
              >
                {uncheckedCount}
              </span>
            )}
          </HotkeyButton>
        </footer>

        <IngredientsPrompt
          offer={offer}
          shoppingList={shoppingList.chosen}
          onAdd={addOfferedIngredients}
          onDismiss={dismissOffer}
        />

        <RecipeDetail
          recipe={detail}
          actions={
            detail && (
              <DetailActions
                recipe={detail}
                onDecide={deckDetail || (!pickDetail && searchDetail) ? decide : null}
                removePick={
                  openPick && pickDetail
                    ? {
                        day: openPick.day,
                        onRemove: () => {
                          void removePlannedMeal(session, openPick);
                          setOpenPickId(null);
                          setPicksOpen(true);
                        },
                      }
                    : null
                }
                onAddIngredients={
                  pickDetail &&
                  withAddedIngredients !== null &&
                  !withAddedIngredients.has(pickDetail.id) &&
                  shoppingListNames(pickDetail.ingredients).length > 0
                    ? () => {
                        addPickIngredients(pickDetail);
                      }
                    : null
                }
                shoppingList={shoppingList.chosen}
                removeAfterGroceries={removeAfterGroceries}
              />
            )
          }
          anthropicApiKey={anthropicApiKey}
          courses={courseRows.map((course) => course.Name)}
          onSaveRecipe={store.updateRecipe}
          onOpenSettings={() => {
            setSettingsOpen(true);
          }}
          onClose={() => {
            setOpenId(null);
            if (pickDetail) {
              setOpenPickId(null);
              setPicksOpen(true);
            } else if (searchDetail) {
              setOpenSearchId(null);
              setSearchOpen(true);
            }
          }}
        />
      </main>
    </div>
  );
}

function SyncStatus({
  progress,
  hasRecipes,
  history,
  onRetry,
}: {
  progress: RecipePullProgress;
  hasRecipes: boolean;
  history: { failed: boolean; onRetry: () => void };
  onRetry: () => void;
}) {
  if (!hasRecipes) return <div className="flex-1" />;
  return (
    <p className="flex h-9 min-w-0 flex-1 items-center gap-2 truncate text-xs text-muted-foreground">
      {history.failed && (
        <>
          <span className="truncate text-destructive">Meal plan and skips not synced</span>
          <HotkeyButton hotkey="M" variant="ghost" size="xs" onClick={history.onRetry}>
            Retry
          </HotkeyButton>
        </>
      )}
      {!history.failed && progress.pulling && (
        <>
          <RotateCw className="size-3 shrink-0 animate-spin" aria-hidden />
          {progress.receivedBytes > 0
            ? `Syncing ${formatMegabytes(progress.receivedBytes)}`
            : "Syncing…"}
        </>
      )}
      {!history.failed && !progress.pulling && progress.error && (
        <>
          <span className="truncate text-destructive">Sync failed</span>
          <HotkeyButton hotkey="R" variant="ghost" size="xs" onClick={onRetry}>
            Retry
          </HotkeyButton>
        </>
      )}
    </p>
  );
}

function EmptyDeck({
  progress,
  hasRecipes,
  historyReady,
  hasSkips,
  onClearSkips,
  onRetry,
}: {
  progress: RecipePullProgress;
  hasRecipes: boolean;
  historyReady: boolean;
  hasSkips: boolean;
  onClearSkips: () => void;
  onRetry: () => void;
}) {
  if (!hasRecipes && progress.error && !progress.pulling) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 rounded-3xl border border-dashed p-8 text-center">
        <p className="text-sm text-destructive">{progress.error.message}</p>
        <HotkeyButton hotkey="R" variant="outline" onClick={onRetry}>
          <RotateCw aria-hidden />
          Try again
        </HotkeyButton>
      </div>
    );
  }
  if (!hasRecipes) {
    return (
      <div className="absolute inset-0 flex animate-pulse flex-col items-center justify-center gap-2 rounded-3xl bg-muted p-8 text-center">
        <p className="font-medium">Downloading your recipes…</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {formatMegabytes(progress.receivedBytes)} received
        </p>
        <p className="text-xs text-muted-foreground">
          The first sync includes every photo and can take a minute. After that, recipes load from
          this device.
        </p>
      </div>
    );
  }
  if (!historyReady) {
    return (
      <div className="absolute inset-0 flex animate-pulse flex-col items-center justify-center gap-2 rounded-3xl bg-muted p-8 text-center">
        <p className="font-medium">Loading the meal plan and skips…</p>
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-3xl border border-dashed p-8 text-center">
      <p className="font-medium">No more recipes</p>
      <p className="text-sm text-muted-foreground">
        {progress.pulling ? "More are still downloading…" : "The rest are on cooldown."}
      </p>
      <HotkeyButton
        hotkey="N"
        variant="outline"
        className="mt-2"
        disabled={!hasSkips}
        onClick={onClearSkips}
      >
        <RotateCcw aria-hidden />
        Show skipped recipes again
      </HotkeyButton>
    </div>
  );
}
