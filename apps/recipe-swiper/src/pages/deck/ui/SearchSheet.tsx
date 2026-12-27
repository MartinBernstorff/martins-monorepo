import type { Hotkey } from "@tanstack/react-hotkeys";
import { Search } from "lucide-react";
import { useRef, type Ref } from "react";
import type { Recipe } from "@/entities/recipe";
import { Button } from "@/shared/ui/button";
import { HotkeyButton } from "@/shared/ui/hotkey-button";
import { Input } from "@/shared/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/shared/ui/sheet";
import { ROW_HOTKEYS } from "../lib/row-hotkeys";
import {
  isBlankQuery,
  searchRecipes,
  SearchQuerySchema,
  type SearchQuery,
} from "../model/recipe-search";
import { RecipeThumbnail } from "./RecipeThumbnail";

const MAX_RESULTS = 50;

export function SearchSheet({
  recipes,
  query,
  onQueryChange,
  open,
  onOpenChange,
  onOpenRecipe,
  disabled,
}: {
  recipes: readonly Recipe[];
  query: SearchQuery;
  onQueryChange: (query: SearchQuery) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenRecipe: (recipe: Recipe) => void;
  disabled: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const firstResultRef = useRef<HTMLButtonElement>(null);
  const results = searchRecipes(recipes, query);
  const shown = results.slice(0, MAX_RESULTS);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <HotkeyButton
        hotkey="/"
        variant="ghost"
        size="sm"
        className="shrink-0"
        aria-label="Search recipes"
        disabled={disabled}
        onClick={() => {
          onOpenChange(true);
        }}
      >
        <Search aria-hidden />
      </HotkeyButton>
      <SheetContent
        side="bottom"
        className="mx-auto max-w-md rounded-t-3xl data-[side=bottom]:h-[85dvh]"
        initialFocus={inputRef}
      >
        <SheetHeader className="pb-0">
          <SheetTitle>Search recipes</SheetTitle>
          <SheetDescription>
            By title, course or ingredient. Enter moves to the results.
          </SheetDescription>
        </SheetHeader>
        <ul className="flex min-h-0 flex-1 flex-col-reverse gap-1 overflow-y-auto px-2">
          {shown.map((recipe, index) => (
            <li key={recipe.id}>
              <ResultRow
                ref={index === 0 ? firstResultRef : undefined}
                recipe={recipe}
                hotkey={ROW_HOTKEYS[index]}
                onClick={() => {
                  onOpenRecipe(recipe);
                }}
              />
            </li>
          ))}
          {results.length > shown.length && (
            <li className="py-3 text-center text-xs text-muted-foreground">
              {results.length - shown.length} more. Add a word to narrow the search.
            </li>
          )}
          {!isBlankQuery(query) && results.length === 0 && (
            <li className="py-6 text-center text-muted-foreground">No recipes match.</li>
          )}
        </ul>
        <form
          className="shrink-0 border-t px-4 pt-3 pb-6"
          onSubmit={(event) => {
            event.preventDefault();
            firstResultRef.current?.focus();
          }}
        >
          <Input
            ref={inputRef}
            type="search"
            aria-label="Search recipes"
            placeholder="Title, course or ingredient"
            value={query}
            onFocus={(event) => {
              event.currentTarget.select();
            }}
            onChange={(event) => {
              onQueryChange(SearchQuerySchema.parse(event.currentTarget.value));
            }}
          />
        </form>
      </SheetContent>
    </Sheet>
  );
}

function ResultRow({
  ref,
  recipe,
  hotkey,
  onClick,
}: {
  ref: Ref<HTMLButtonElement> | undefined;
  recipe: Recipe;
  hotkey: Hotkey | undefined;
  onClick: () => void;
}) {
  const className = "h-auto w-full justify-start gap-3 rounded-xl p-2 text-left";
  const content = (
    <>
      <RecipeThumbnail recipe={recipe} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{recipe.title}</span>
        {recipe.courses.length > 0 && (
          <span className="truncate text-xs font-normal text-muted-foreground">
            {recipe.courses.join(", ")}
          </span>
        )}
      </span>
    </>
  );

  if (hotkey === undefined) {
    return (
      <Button ref={ref} variant="ghost" className={className} onClick={onClick}>
        {content}
      </Button>
    );
  }
  return (
    <HotkeyButton ref={ref} hotkey={hotkey} variant="ghost" className={className} onClick={onClick}>
      {content}
    </HotkeyButton>
  );
}
