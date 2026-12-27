import { useLiveQuery } from "@tanstack/react-db";
import { useHotkeys } from "@tanstack/react-hotkeys";
import { ArrowLeft, ChevronDown, LoaderCircle, RotateCw } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  useAnthropicApiKey,
  type EntityId,
  type RecipeText,
  type Session,
  type ShoppingListItemName,
  type SyncShoppingListCategory,
  type SyncShoppingListItem,
} from "@/shared/api";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Kbd } from "@/shared/ui/kbd";
import { coursesCollection } from "@/entities/course";
import { recipesStore } from "@/entities/recipe";
import { RecipeDetail } from "@/widgets/recipe-detail";
import {
  groceriesCollection,
  shoppingListsCollection,
  ShoppingListPicker,
  useShoppingListChoice,
  useShoppingListsLoad,
} from "@/entities/shopping-list";
import {
  categoriesCollection,
  categoryItemsCollection,
  categoryOf,
  checkedCategory,
  moveToCategory,
  resolveCategories,
  useCategoriesLoad,
  type Categories,
} from "../model/categories";
import {
  effectiveRecipeFilter,
  filterItems,
  recipeFilterOptions,
  type RecipeFilter,
} from "../model/recipe-filter";
import {
  addItem,
  clearItems,
  groupItems,
  rename,
  setChecked,
  useLingering,
} from "../model/shopping-list";
import { trackPush, useSyncing } from "../model/sync-status";
import { countOf } from "@/shared/lib/count";
import { AddItemForm } from "./AddItemForm";
import { ClearChecked } from "./ClearChecked";
import { ItemMenu } from "./ItemMenu";
import { RecipeFilterPicker } from "./RecipeFilterPicker";

export function ShoppingListPage({ session, onBack }: { session: Session; onBack: () => void }) {
  const lists = shoppingListsCollection(session);
  const { data: shoppingLists } = useLiveQuery((q) => q.from({ list: lists }), [lists]);
  const shoppingList = useShoppingListChoice(shoppingLists);
  const listsLoad = useShoppingListsLoad(session);

  const groceries = groceriesCollection(session);
  const {
    data: itemRows,
    isReady: itemsReady,
    isError: itemsFailed,
  } = useLiveQuery((q) => q.from({ item: groceries }), [groceries]);

  const store = recipesStore(session);
  const { data: recipeRows } = useLiveQuery((q) => q.from({ recipe: store.collection }), [store]);
  const recipes = new Map(recipeRows.map((recipe) => [recipe.id, recipe]));
  const courses = coursesCollection(session);
  const { data: courseRows } = useLiveQuery((q) => q.from({ course: courses }), [courses]);
  const anthropicApiKey = useAnthropicApiKey(session.userName);
  const [openRecipeId, setOpenRecipeId] = useState<EntityId | null>(null);
  const openRecipe = openRecipeId === null ? null : (recipes.get(openRecipeId) ?? null);

  const serverCategories = categoriesCollection(session);
  const { data: categoryRows, isReady: categoriesReady } = useLiveQuery(
    (q) => q.from({ category: serverCategories }),
    [serverCategories],
  );
  const serverCategoryItems = categoryItemsCollection(session);
  const { data: categoryItemRows, isReady: categoryItemsReady } = useLiveQuery(
    (q) => q.from({ item: serverCategoryItems }),
    [serverCategoryItems],
  );
  const categoriesLoad = useCategoriesLoad(session);
  const categories = resolveCategories(categoryRows, categoryItemRows);

  const syncing = useSyncing(session);
  const lingering = useLingering();
  const chosen = shoppingList.chosen;
  const items = chosen === null ? [] : itemRows.filter((item) => item.ShoppingListId === chosen.Id);
  const filterOptions = recipeFilterOptions(items, (item) =>
    item.RecipeId === null ? null : (recipes.get(item.RecipeId)?.title ?? null),
  );
  const [chosenFilter, setChosenFilter] = useState<RecipeFilter>("all");
  const recipeFilter = effectiveRecipeFilter(chosenFilter, filterOptions);
  const { groups, checked } = groupItems(
    filterItems(items, recipeFilter),
    categories,
    lingering.ids,
  );
  const [checkedOpen, setCheckedOpen] = useState(false);

  const ready =
    chosen !== null &&
    itemsReady &&
    ((categoriesReady && categoryItemsReady) || categoriesLoad.failed);

  const [selectedId, setSelectedId] = useState<EntityId | null>(null);
  const [menuId, setMenuId] = useState<EntityId | null>(null);
  const overlayOpen = menuId !== null || openRecipe !== null;
  const rows = [...groups.flatMap((group) => group.items), ...(checkedOpen ? checked : [])];
  const selectedIndex = rows.findIndex((item) => item.Id === selectedId);

  function select(offset: number): void {
    const index =
      selectedIndex === -1
        ? offset > 0
          ? 0
          : rows.length - 1
        : Math.min(rows.length - 1, Math.max(0, selectedIndex + offset));
    setSelectedId(rows[index]?.Id ?? null);
  }

  useHotkeys(
    [
      {
        hotkey: "ArrowDown",
        callback: () => {
          select(1);
        },
      },
      {
        hotkey: "ArrowUp",
        callback: () => {
          select(-1);
        },
      },
    ],
    { enabled: !overlayOpen && rows.length > 0 },
  );

  useEffect(() => {
    if (selectedId === null) return;
    document.querySelector(`[data-item-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function toggle(item: SyncShoppingListItem): void {
    setSelectedId(item.Id);
    if (lingering.ids.has(item.Id)) {
      lingering.stop(item.Id);
      void setChecked(session, item.Id, false);
    } else if (item.IsChecked) {
      void setChecked(session, item.Id, false);
    } else {
      lingering.start(item.Id);
      void setChecked(session, item.Id, true);
    }
  }

  function row(item: SyncShoppingListItem, category: SyncShoppingListCategory): ReactNode {
    const recipe = item.RecipeId === null ? null : (recipes.get(item.RecipeId) ?? null);
    return (
      <ItemRow
        key={item.Id}
        item={item}
        recipeTitle={recipe?.title ?? null}
        category={category}
        categories={categories}
        struck={item.IsChecked}
        selected={item.Id === selectedId}
        hotkeysEnabled={openRecipe === null}
        menuOpen={item.Id === menuId}
        onMenuOpenChange={(open) => {
          setSelectedId(item.Id);
          setMenuId(open ? item.Id : null);
        }}
        onToggle={() => {
          toggle(item);
        }}
        onMove={(categoryId) => {
          trackPush(moveToCategory(session, categories, item.Name, categoryId)).catch(
            (error: unknown) => {
              toast.error("The category was not changed", {
                description:
                  error instanceof Error ? error.message : "Could not reach Recipe Keeper.",
                duration: Number.POSITIVE_INFINITY,
                closeButton: true,
              });
            },
          );
        }}
        onRename={(name) => {
          void rename(session, item.Id, name);
        }}
        onShowRecipe={
          recipe === null
            ? null
            : () => {
                setOpenRecipeId(recipe.id);
              }
        }
      />
    );
  }

  const checkedGroup = checkedCategory(categories);

  return (
    <main className="mx-auto flex h-dvh w-full max-w-md flex-col bg-background pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <header className="flex shrink-0 items-center gap-2 border-b px-4 py-3">
        <HotkeyButton
          hotkey="Escape"
          ignoreInputs
          variant="ghost"
          size="sm"
          disabled={overlayOpen}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden />
          Back
        </HotkeyButton>
        <div className="flex-1" />
        <output
          aria-hidden={!syncing}
          className={cn(
            "flex items-center gap-1.5 text-xs text-muted-foreground transition-opacity duration-300",
            !syncing && "opacity-0",
          )}
        >
          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
          Syncing
        </output>
        <ShoppingListPicker
          lists={shoppingLists}
          chosen={chosen}
          onChoose={(id) => {
            setSelectedId(null);
            shoppingList.choose(id);
          }}
          failed={listsLoad.failed}
          onRetry={listsLoad.retry}
        />
      </header>

      {ready && filterOptions.length > 2 && (
        <div className="shrink-0 border-b px-4 py-2">
          <RecipeFilterPicker
            options={filterOptions}
            value={recipeFilter}
            onChange={(filter) => {
              setSelectedId(null);
              setChosenFilter(filter);
            }}
            disabled={overlayOpen}
          />
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6">
        {categoriesLoad.failed && (
          <p className="flex items-center gap-2 px-2 pt-3 text-xs text-destructive">
            Your own categories did not load; showing the built-in ones.
            <HotkeyButton
              hotkey="R"
              variant="ghost"
              size="xs"
              disabled={openRecipe !== null}
              onClick={categoriesLoad.retry}
            >
              Retry
            </HotkeyButton>
          </p>
        )}
        {!ready && !itemsFailed && <Status>Loading the shopping list…</Status>}
        {itemsFailed && (
          <Status>
            <span className="text-destructive">The shopping list did not load.</span>
            <HotkeyButton
              hotkey="R"
              variant="outline"
              disabled={openRecipe !== null}
              onClick={() => void groceries.utils.refetch()}
            >
              <RotateCw aria-hidden />
              Try again
            </HotkeyButton>
          </Status>
        )}
        {ready && items.length === 0 && <Status>Nothing on this list.</Status>}
        {ready &&
          groups.map((group) => (
            <section key={group.category.Id} aria-label={group.category.Name}>
              <GroupHeading>{group.category.Name}</GroupHeading>
              <ul className="flex flex-col">
                <AnimatePresence initial={false}>
                  {group.items.map((item) => row(item, group.category))}
                </AnimatePresence>
              </ul>
            </section>
          ))}
        {ready && checked.length > 0 && (
          <section aria-label={checkedGroup.Name} className="mt-4">
            <div className="flex items-center gap-1">
              <HotkeyButton
                hotkey="K"
                variant="ghost"
                className="flex-1 justify-start text-muted-foreground"
                aria-expanded={checkedOpen}
                disabled={overlayOpen}
                onClick={() => {
                  setCheckedOpen((open) => !open);
                }}
              >
                <ChevronDown
                  className={cn("transition-transform", !checkedOpen && "-rotate-90")}
                  aria-hidden
                />
                {checkedGroup.Name}
                <span className="tabular-nums">{checked.length}</span>
                <span className="ml-auto" />
              </HotkeyButton>
              <ClearChecked
                count={countOf(checked)}
                disabled={overlayOpen}
                onConfirm={() => {
                  setSelectedId(null);
                  void clearItems(session, checked);
                }}
              />
            </div>
            {checkedOpen && (
              <ul className="flex flex-col">
                <AnimatePresence initial={false}>
                  {checked.map((item) => row(item, categoryOf(item.Name, categories)))}
                </AnimatePresence>
              </ul>
            )}
          </section>
        )}
      </div>

      <AddItemForm
        disabled={chosen === null}
        hotkeysEnabled={!overlayOpen}
        onAdd={(name) => {
          if (chosen !== null) void addItem(session, chosen.Id, name, items);
        }}
      />

      {ready && rows.length > 0 && (
        <footer className="flex shrink-0 items-center justify-center gap-3 border-t px-4 py-2 text-xs text-muted-foreground pointer-coarse:hidden">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd>
            select
          </span>
          <span className="flex items-center gap-1">
            <Kbd>Space</Kbd>
            check
          </span>
          <span className="flex items-center gap-1">
            <Kbd>↵</Kbd>
            menu
          </span>
        </footer>
      )}

      <RecipeDetail
        recipe={openRecipe}
        anthropicApiKey={anthropicApiKey}
        courses={courseRows.map((course) => course.Name)}
        onSaveRecipe={store.updateRecipe}
        onOpenSettings={null}
        onClose={() => {
          setOpenRecipeId(null);
        }}
      />
    </main>
  );
}

function GroupHeading({ children }: { children: ReactNode }) {
  return (
    <h2 className="sticky top-0 z-10 bg-background px-2 pt-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h2>
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    <output className="flex flex-col items-center gap-4 px-6 py-16 text-center text-muted-foreground">
      {children}
    </output>
  );
}

function ItemRow({
  item,
  recipeTitle,
  category,
  categories,
  struck,
  selected,
  hotkeysEnabled,
  menuOpen,
  onMenuOpenChange,
  onToggle,
  onMove,
  onRename,
  onShowRecipe,
}: {
  item: SyncShoppingListItem;
  recipeTitle: RecipeText | null;
  category: SyncShoppingListCategory;
  categories: Categories;
  struck: boolean;
  selected: boolean;
  hotkeysEnabled: boolean;
  menuOpen: boolean;
  onMenuOpenChange: (open: boolean) => void;
  onToggle: () => void;
  onMove: (categoryId: EntityId) => void;
  onRename: (name: ShoppingListItemName) => void;
  onShowRecipe: (() => void) | null;
}) {
  const className =
    "h-auto min-h-11 min-w-0 flex-1 justify-start gap-3 py-2 text-left whitespace-normal";
  const content = (
    <span className="flex min-w-0 flex-1 flex-col">
      <span
        className={cn(
          "transition-[color,text-decoration-color] duration-300",
          struck ? "text-muted-foreground line-through" : "decoration-transparent",
        )}
      >
        {item.Name}
      </span>
      {recipeTitle !== null && (
        <span className="truncate text-xs font-normal text-muted-foreground">{recipeTitle}</span>
      )}
    </span>
  );
  return (
    <motion.li
      data-item-id={item.Id}
      initial={{ opacity: 0 }}
      animate={{ opacity: struck ? 0.6 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
      className={cn(
        "flex items-center gap-1 rounded-xl",
        selected && "bg-muted ring-1 ring-ring/40",
      )}
    >
      {selected && hotkeysEnabled ? (
        <HotkeyButton
          hotkey="Space"
          variant="ghost"
          showHotkeyHint={false}
          className={className}
          aria-pressed={struck}
          onClick={onToggle}
        >
          {content}
        </HotkeyButton>
      ) : (
        <Button variant="ghost" className={className} aria-pressed={struck} onClick={onToggle}>
          {content}
        </Button>
      )}
      <ItemMenu
        item={item}
        category={category}
        categories={categories.selectable}
        open={menuOpen}
        onOpenChange={onMenuOpenChange}
        selected={selected && hotkeysEnabled}
        onMove={onMove}
        onRename={onRename}
        onShowRecipe={onShowRecipe}
      />
    </motion.li>
  );
}
