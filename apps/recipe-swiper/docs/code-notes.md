# Code notes

Why the code is the way it is, per file. Each note is anchored to the line of code it explains.
References to `notes/` are to reverse-engineering notes on Recipe Keeper that were never committed.

## `functions/health.ts`

- `export const onRequestGet: PagesFunction = () => new Response("ok");`: `GET /health`: confirms that Pages Functions are deployed and running.

## `functions/image.ts`

- `const MAX_BYTES = 10 * 1024 * 1024;`: `GET /image?url=<image URL>`: fetches a recipe photo from another site, which sends no CORS headers, so the browser can show it and encode it for Recipe Keeper. Stateless: it stores and logs nothing, sends no cookies or credentials upstream, and passes none back. It only fetches public http(s) hosts (no IP literals in private, loopback or link-local ranges, no internal names, default ports only, every redirect checked again), and only forwards raster images up to MAX_BYTES. Names that resolve to private addresses are left to the Workers runtime, whose outbound fetches go to the public internet only.
- `const BLOCKED_TYPES = new Set(["image/svg+xml"]);`: SVG can carry scripts, which would run on this origin if the proxy URL were opened.
- `const PRIVATE_IPV4_RANGES: readonly (readonly [string, number])[] = [`: IPv4 ranges that are not public, as [base address, prefix length]: "this" network, private, carrier-grade NAT, loopback, link-local (cloud metadata), private, IETF protocol assignments, private, benchmarking, multicast, reserved and broadcast.
- `function blockReason(url: URL): string | null {`: Why `url` must not be fetched, or null if it may be. The URL parser has already normalised the host (lower case, IPv4 in dotted decimal, IPv6 in brackets).
- `if (host.startsWith("[")) return "No IPv6 address hosts.";`: IPv6 literals: public ones are rare for images, and the private forms are many (loopback, unique local, link-local, IPv4-mapped), so all are refused.
- `type Fetched = { kind: "upstream"; response: Response } | { kind: "refused"; response: Response };`: The image site's response, or the proxy's own refusal to fetch (sent as is).
- `async function fetchChecked(url: URL, redirectsLeft = MAX_REDIRECTS): Promise<Fetched> {`: Fetches `url`, following redirects by hand so each target is checked like the first.
- `headers: { accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8" },`: Only what is needed: no cookies, no authorization, no referrer.
- `function capped(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {`: Passes `body` through, failing the stream once it exceeds MAX_BYTES.
- `return new Response(capped(upstream.body), {`: Fresh headers: nothing from upstream but the type, so no cookies pass back.

## `functions/rk/[[path]].ts`

- `const UPSTREAM_ORIGIN = "https://recipekeeper.azurewebsites.net";`: `/rk/*`: stateless pass-through proxy to Recipe Keeper's cloud API, which sends no CORS headers. It stores nothing and logs nothing; credentials and tokens only pass through. See notes/protocol.md, "Proxy requirements".
- `const ALLOWED_PATHS = new Set(["/token", "/api/sync"]);`: Only sign-in and sync. Never account management (`api/account/*`) or the long-poll `api/syncnotification`.
- `"Access-Control-Allow-Headers":`: Header wildcards are not allowed here, so the X-RK-* headers are listed one by one.
- `return Response.json(`: Same shape as Recipe Keeper's own errors, so the client shows the message.
- `const headers = new Headers(upstream.headers);`: Keep status and headers (WWW-Authenticate on 401) intact; drop the ARRAffinity cookie.
- `return new Response(upstream.body, {`: Stream the body: recipe pages are 10+ MB of JSON.

## `src/app/main.tsx`

- `await router.load();`: Match the route before the first render, so the outline in `index.html` is replaced by the page, not by a blank frame.
- `void start();`: Not a top-level `await`: that makes the bundler split the main bundle into many chunks.

## `src/app/routes/__root.tsx`

- `useEffect(`: Re-run the route guards when the session changes (sign-in, 401, another tab), so a cleared session lands on sign-in.

## `src/app/routes/_authed.tsx`

- `export const Route = createFileRoute("/_authed")({`: Routes that need a Recipe Keeper session. Without one (never signed in, expired, or cleared after a 401) they redirect to sign-in.

## `src/app/routes/_authed/index.tsx`

- `codeSplitGroupings: [],`: The page the app opens on: in the main bundle, so it does not wait for a second download.

## `src/entities/course/model/courses-collection.ts`

- `import { createCollection } from "@tanstack/react-db";`: Recipe Keeper's course list (a few names, e.g. "Hovedret", "Morgenmad"). Recipes refer to courses by name (`Recipe.courses`), so this is the vocabulary for filtering by course.
- `queryFn: async (): Promise<SyncCourse[]> => {`: Small enough to pull from scratch every time.

## `src/entities/recipe/api/ai-clean.ts`

- `import { useSyncExternalStore } from "react";`: AI clean: Claude reorganises a recipe's Ingredients and Directions into sub-recipes, marked with `Sub Recipe: <name>` lines (see lib/recipe-sections.ts). Independent of any UI, so ingest can run the same clean. The detail view's AI clean and its rewrite on view share cached answers (`cachedCleanRecipe`), so saving a rewrite already shown asks nothing new.
- `const promptStore = storedValue<ClaudePrompt | null>(`: The user's edited prompt, kept in localStorage (per device). `null` means the default.
- `export function readCleanPrompt(): ClaudePrompt {`: The prompt AI clean uses: the user's edit, or the default. For use outside React.
- `export function useCleanPrompt(): ClaudePrompt {`: The prompt AI clean uses. Re-renders when it changes.
- `const CleanAnswerSchema = z.object({`: How the answer must look; Recipe Keeper keeps each text as lines.
- `function keepAbsent(original: RecipeText | null, cleaned: RecipeText): RecipeText | null {`: An empty answer for a text the recipe did not have stays absent.
- `export async function cleanRecipe({`: The recipe's Ingredients and Directions, cleaned by Claude following `prompt` (by default the stored prompt, see `readCleanPrompt`). Throws `ClaudeError`, or the abort error when `signal` aborts.
- `export async function cachedCleanRecipe({`: `cleanRecipe`, with the answer kept on this device: the same recipe text and prompt are cleaned once.

## `src/entities/recipe/api/recipe-cache.ts`

- `import { z } from "zod";`: IndexedDB cache of the recipes and their sync watermark, one database per account. A full pull is ~23 MB (mostly photos), too much for localStorage and too slow to repeat on every visit; with the cache, a reload pulls only what changed. Next to each `Recipe` it keeps the recipe's full server entity (`StoredRecipeEntity`), which a push sends back. That store is only read when pushing, so it stays out of the JS heap.
- `const CACHE_VERSION = 3;`: Bump when `Recipe` or `StoredRecipeEntity` changes shape; an outdated cache is dropped and pulled again.
- `export const StoredRecipeEntitySchema = z.object({`: A recipe's server entity without its photos: the photos are already in the `Recipe` as Blobs, and keeping them twice would double the cache. The photo fields are `null` here; `filledPhotoSlots` lists the slots that had a photo, in slot order, so the photos can be put back (`Recipe.photo` into `Photo`, then `Recipe.extraPhotos` in order).
- `const db = request.result;`: Any version change starts from an empty cache.
- `export async function saveRecipePage(`: Applies one pulled page. Items and watermark are written in one transaction, so the cache never claims a watermark whose items it lacks.
- `export async function loadCachedRecipe(`: One recipe with its entity, and the cache's watermark; `null` if any of them is missing.
- `export async function loadRecipeWatermark(userName: UserName): Promise<RkTimestamp | null> {`: The cache's watermark; `null` before the first pulled page is saved.
- `export async function saveCachedRecipe(userName: UserName, cached: CachedRecipe): Promise<void> {`: Writes one recipe, e.g. after a push. The watermark stays: the next pull still fetches everything changed after it (this recipe included, which is harmless).

## `src/entities/recipe/api/step-amounts.ts`

- `import { z } from "zod";`: Ingredient amounts in the steps: Claude Haiku finds where each step uses an ingredient, so the detail view can show the amount from the ingredient list right there. Answers are kept on this device.
- `function numberedSteps(sections: readonly StepSection[]): string {`: The steps as Claude reads them: numbered, under their sub-recipe names.
- `export async function stepAmounts({`: The amounts to show in the steps. Mentions not found in their step are dropped. Throws `ClaudeError`, or the abort error when `signal` aborts.

## `src/entities/recipe/lib/photo-url.ts`

- `const urls = new WeakMap<Photo, ObjectUrl>();`: One object URL per photo Blob, created on first display and kept for the page's lifetime (a few hundred at most; the collection holds the Blobs anyway). React state holds only these short URLs, never decoded image data.

## `src/entities/recipe/lib/recipe-lines.ts`

- `export function recipeLines(text: RecipeText): RecipeText[] {`: The lines of a recipe text. Recipe Keeper separates lines with `\r\n`, `\r` or `\n`.

## `src/entities/recipe/lib/recipe-sections.ts`

- `import { RecipeTextSchema, type RecipeText } from "@/shared/api";`: Splits a recipe text (Ingredients or Directions) into its sub-recipes. A line `Sub Recipe: <name>` starts a sub-recipe; so does a short line ending in a colon, like `*Dressing:*`, which is how recipes written elsewhere usually name theirs. Recipe Keeper has no heading syntax of its own (it only knows inline `*bold*` and `_italic_`).
- `name: RecipeText | null;`: Null for the lines before the first sub-recipe.
- `lines: RecipeText[];`: Trimmed, with blank lines kept inside the section but dropped at its edges.
- `const COLON_LINE = /^[*_]*(?<name>[^:]{1,40}):[*_]*$/u;`: `For the sauce:` or `*Dressing:*`. Longer lines ending in a colon are sentences, like a step that introduces a list.
- `export function isSectionLine(line: RecipeText): boolean {`: Whether the line starts a sub-recipe rather than being content of one.
- `export function recipeSections(text: RecipeText): RecipeSection[] {`: The text's sections in order. A text without section lines is one unnamed section. An unnamed leading section with no lines is dropped; named sections are kept even when empty.

## `src/entities/recipe/lib/recipe-steps.ts`

- `import { z } from "zod";`: A recipe's Directions as numbered steps: one step per line, grouped by sub-recipe. Numbering runs across sub-recipes, so a step's number names it in the whole recipe.
- `export const StepNumberSchema = z.number().int().brand<"StepNumber">();`: 1-based, as shown.
- `name: RecipeText | null;`: Null for the steps before the first sub-recipe.
- `const LEADING_MARK = /^(?:(?:step\s*)?\d+\s*[.):-]|[-*•])\s+/iu;`: A number or bullet the text starts with, which the shown number replaces: `1.`, `2)`, `Step 3:`, `4 -`, `- `, `* `, `• `.

## `src/entities/recipe/model/recipe-entity.ts`

- `import {`: Converts between a recipe's full server entity and what the cache keeps of it: the `Recipe` (photos as Blobs) plus the entity without its photos.
- `export function encodePhoto(photo: Photo): Promise<Base64Photo> {`: A photo as Recipe Keeper stores it: the image bytes, base64 encoded.
- `const data = typeof result === "string" ? result.slice(result.indexOf(",") + 1) : "";`: `data:image/jpeg;base64,<data>`: keep what follows the comma.
- `export async function entityFromCache({ recipe, entity }: CachedRecipe): Promise<SyncRecipeEntity> {`: The full entity as last received from the server, photos included: the `Photo` slot gets `Recipe.photo`, the other filled slots get `Recipe.extraPhotos` in order (the order `recipeFromSync` read them in).
- `export type NewRecipeFields = Pick<SyncRecipe, "Title"> &`: The fields a new recipe can be created with, in the server's names and types. Only the title is required; the rest default to what the Mac app sends for an empty field.
- `export function newRecipeEntity(fields: NewRecipeFields): SyncRecipeEntity {`: A new recipe as the Mac app pushes it (field defaults, `AddUpdateRecipe` and `CopyToSyncEntity` in notes/decompiled/…/DataModel/Recipe.cs): a new GUID, `LastModified: null`, empty strings for unset text (also the legacy single `Course`), empty lists, no rating unless set, not a favourite, no nutrition or share id, `AddedDate` now (UTC). Courses are sorted case-insensitively, as the app's `SetCourses` does.

## `src/entities/recipe/model/recipe-fields.ts`

- `import { RecipeTextSchema, type CourseName, type RecipeText, type SyncRecipe } from "@/shared/api";`: A recipe's fields as a form edits them, and the changes an edit makes. Pure functions, no React.
- `export type RecipeChanges = Partial<`: The fields `updateRecipe` may change, in the server's names and types.
- `export type EditableRecipeFields = {`: Every field a form can edit, all set: empty text for none, 0 for unrated.
- `export function sortedCourses(courses: readonly CourseName[]): CourseName[] {`: Courses in the order Recipe Keeper keeps them: sorted case-insensitively, as the Mac app's `SetCourses` does.
- `function serverFields(recipe: Recipe): Required<RecipeChanges> {`: The recipe's fields as the server has them, `null` for unset text.
- `export function fieldChanges(`: The fields `edited` changes in `recipe`, and what those fields were before (the `basis` for `updateRecipe`, so an edit of a recipe changed elsewhere is refused). Clearing a field that was unset is no change.

## `src/entities/recipe/model/recipe.ts`

- `import { z } from "zod";`: A recipe as the app keeps it: the synced fields it needs, with photos decoded to Blobs (kept out of the JS heap as strings, cached in IndexedDB as-is, shown via object URLs).
- ``const response = await fetch(`data:image/jpeg;base64,${base64}`);``: The browser's data-URL decoder is native and fast; the string can be dropped after.
- `const UNRATED_STARS = RatingSchema.parse(3);`: What an unrated recipe (stored as 0) counts as. Swipes and edits keep a recipe's rating within 1 to 5 from there.
- `export function stars(rating: Rating): Rating {`: The stars a rating shows and sorts as: unrated counts as 3.

## `src/entities/recipe/model/recipes-collection.ts`

- `import { createCollection } from "@tanstack/react-db";`: The recipes, as a TanStack DB collection backed by a TanStack Query collection. The query function serves the IndexedDB cache first, then pulls what changed since the cached watermark page by page. Every page is written to the collection right away (so cards appear after the first ~13 MB page, not after the whole pull) and to the cache. `updateRecipe` pulls what changed since the cached watermark the same way, then pushes an edit of one recipe; `createRecipe` pushes a new recipe. Both write the result to the collection and the cache.
- `export class RecipeChangedElsewhereError extends Error {`: Thrown by `updateRecipe` when the recipe on the server no longer has the fields the changes were based on.
- `function isNotOlder(next: Recipe, known: Recipe | undefined): boolean {`: Whether `next` is not older than `known`. A pull that started before a push can bring the pre-push version of the pushed recipe; it must not replace the pushed one.
- `export type RecipePullProgress = {`: Progress of the running pull, for the loading indicator.
- `receivedBytes: ByteCount;`: Bytes of the page currently downloading.
- `pagesDone: Count;`: Pages applied so far in this pull.
- `error: Error | null;`: Why the last pull failed; cleared when a new pull starts.
- `const recipes = new Map<Recipe["id"], Recipe>();`: Every recipe the collection holds. The query function returns it when done, so it must include recipes `updateRecipe` wrote while a pull was running.
- `staleTime: Number.POSITIVE_INFINITY,`: The query function keeps the data current itself; refetch only on demand.
- `const step = 256 * 1024;`: Re-render per 256 KB, not per network chunk.
- `async function applyPage(page: PulledPage<SyncRecipeEntity>): Promise<CachedRecipe[]> {`: Writes one pulled page to the collection and the cache and returns the recipes of it that are not older than the ones the collection holds.
- `await saveRecipePage(session.userName, {`: A failed cache write only costs a longer pull next time.
- `async function updateRecipe(`: Pushes `changes` to one recipe and returns the recipe as saved. The push sends the full entity (fields this app does not read included) with only `changes` applied and `LastModified` as received; the server keeps the last write. So that the push does not revert changes made elsewhere, it first pulls what changed since the cached watermark (applied as the load's pull applies it) and builds the entity from the latest version. `basis` holds the fields `changes` were derived from. If the latest version differs in any of them, nothing is pushed and `RecipeChangedElsewhereError` is thrown. Also throws if the recipe is not cached yet, was deleted, or the server does not accept the push.
- `const cached = pulled ?? (await loadCachedRecipe(session.userName, id))?.cached ?? null;`: Not pulled (or older than the version held): the cached copy is the latest.
- `await saveCachedRecipe(session.userName, saved).catch(() => null);`: A failed cache write is repaired by the next pull, which fetches the pushed version.
- `async function createRecipe(fields: NewRecipeFields): Promise<Recipe> {`: Pushes a new recipe built from `fields` and returns it as saved. Throws if no recipe page has been pulled yet (the push needs the cache's watermark, or the server would send back every recipe) or the server does not accept it.
- `await saveCachedRecipe(session.userName, saved).catch(() => null);`: A failed cache write is repaired by the next pull, which fetches the new recipe.
- `let current: { session: Session; store: RecipesStore } | null = null;`: The store of the current session. Signing in again (new token) replaces it.

## `src/entities/recipe/ui/RecipeEditForm.tsx`

- `const COURSE_HOTKEYS = [`: One key per course chip. E and P are left out: the pages around the form use them to switch between viewing and editing.
- `const STAR_HOTKEYS = [`: One key per star. Shift, because the plain digits choose courses; Shift+digit types a symbol, so these only work outside text fields.
- `function text(value: string): RecipeText {`: What the user typed, as recipe text.
- `export function RecipeEditForm({`: The editable fields of a recipe as a form. Every change goes to `onChange`.
- `<div`: Escape leaves the field being edited; a second Escape is for the page around the form.
- `<Check className={cn(!selected && "invisible")} aria-hidden />`: Always rendered so the chip keeps its width when toggled.
- `return hotkey === undefined ? (`: Past the last free key, a chip is pointer-only.
- `<label className="flex flex-col gap-1.5 text-sm font-medium">`: The label wraps its control, so no id is needed to tie them.
- `function RatingField({ rating, onChange }: { rating: Rating; onChange: (rating: Rating) => void }) {`: Five star buttons; pressing one sets that many stars. Unrated shows as 3.
- `const parsed = MinutesSchema.safeParse(`: Empty means unset (0); anything else that is not whole minutes is ignored.

## `src/entities/recipe/ui/RecipeTexts.tsx`

- `import type { ReactNode } from "react";`: Renders a recipe's Ingredients and Directions, split into their sub-recipes.
- `function keyedSections(text: RecipeText) {`: The text's sections. Names can repeat, so their position is their key.
- `function keyedLines(section: RecipeSection) {`: A section's lines. Lines can repeat, so their position is their key.
- `{keyedLines(section).map((line) =>`: Blank lines separate groups of ingredients; keep them as gaps.
- `{keyedLines(section).map((line) => (`: A blank line keeps its height, like a line break in the text.
- `function SubRecipes({`: A recipe text split into its sub-recipes, each under its name. Text before the first sub-recipe, or a text without any, renders without a heading.

## `src/entities/shopping-list/api/shopping-list-items.ts`

- `import { z } from "zod";`: Adding a recipe's ingredients to a shopping list, and removing them again. See notes/protocol.md, "Push" and "Client recipe" (c) and (d). The server has no version check (last write wins), so this module only ever pushes items it created, with the values it created them with.
- `export type PushedShoppingListItem = SyncShoppingListItem & { LastModified: RkTimestamp };`: An item this app pushed, as the server accepted it: `LastModified` is the server's value from `UpdatedLocalItems`, which a later delete sends back.
- `let queue: Promise<unknown> = Promise.resolve();`: Pushes go one at a time, so each one sees the positions the previous one took.
- `type ItemCache = {`: Every shopping-list item of the account as last pulled, and the watermark to continue from. Kept in memory for the signed-in token, so each "yes" and undo pulls only what changed since the previous one (this app's own pushes included: the server returns them to the next pull, not in the push response).
- `async function pullItems(accessToken: AccessToken): Promise<ItemCache> {`: Brings the cache up to date. Each page is applied as it arrives, so a failed pull keeps what it got and the next one continues from there. Runs inside the queue.
- `async function maxPosition(`: The highest `Position` in the list (`null` if the list is empty), and the watermark the pull ended at.
- `async function push(`: Pushes `items` and returns those the server accepted, with their new `LastModified`.
- `readonly accepted: PushedShoppingListItem[];`: Items the server did accept before or despite the failure; undo must remove them too.
- `readonly unconfirmedIds: EntityId[];`: Items sent without learning whether the server saved them (the request failed after it may have gone out, or the answer left them out). They may exist; undo looks them up.
- `export function addShoppingListItems({`: Adds one item per name to the list, in the order given (first name on top), the way the Recipe Keeper app does: positions continue above the list's highest one.
- `checkedDate?: RkTimestamp | null;`: Normally `null` for an unchecked item; this app's logs store the event time here.
- `const base = max ?? -1;`: The app adds the reversed list at max+1, max+2, …, so the first name gets the top.
- `throw new ShoppingListPushError(`: The request may have reached the server before it failed.
- `export function addShoppingListItem(`: Adds an item made in this app (not from a recipe) on top of its list. Its `Position` is replaced with one above the list's highest as the server has it now, so items added elsewhere in the meantime stay below it. Throws if the server did not accept it.
- `export function shoppingListItemsIn(`: The current items of the lists in `listIds`.
- `export type ShoppingListItemChanges = Pick<`: The changes to an item that `updateShoppingListItems` pushes.
- `export function updateShoppingListItems(`: Applies `changes` (by item id) to the items as the server has them now, so fields changed elsewhere in the meantime survive. Items deleted in the meantime are left deleted. Throws if the server did not accept every change.
- `export function deleteShoppingListItems(`: Soft-deletes the items with `ids` that still exist; items deleted in the meantime are left as they are. Throws if the server did not accept every delete.
- `async function liveItems(`: The server's current version of those of `ids` that exist and are not deleted, and the watermark the pull ended at.
- `export function removeShoppingListItems({`: Soft-deletes items this app added: the same entities again with `IsDeleted: true` and the `LastModified` the server returned. Ids the server did not accept, and `unconfirmedIds` (items this app sent without learning whether they were saved), are looked up with a pull and deleted once more if they still exist (notes/protocol.md, (d)). Returns how many items were deleted, and the ids that still exist undeleted.
- `items.map((item) => item.LastModified).reduce((a, b) => maxRkTimestamp(a, b)),`: Only limits which server changes come back; any recent watermark will do.
- `const { items: live, watermark } = await liveItems(accessToken, retry);`: `retry` only holds ids this app created, so this never deletes anyone else's item.

## `src/entities/shopping-list/api/shopping-lists.ts`

- `import {`: Reading shopping lists (not their items; see shopping-list-items.ts).
- `export async function pullShoppingLists(accessToken: AccessToken): Promise<SyncShoppingList[]> {`: Every list of the account that is not deleted. Small enough to pull from scratch.

## `src/entities/shopping-list/model/groceries.ts`

- `import { createCollection } from "@tanstack/react-db";`: The items on the account's shopping lists (this app's logs have no list, so they are left out), as Recipe Keeper has them: what the shopping-list page shows and checks off.
- `initialData: stored.read,`: The items as this device last pulled them, so the shopping list shows at once. Stale from the outset, so the pull still runs.
- `onInsert: ({ transaction }) =>`: Items typed in on the shopping-list page. The pushes queue up, so each lands above the one before.
- `onUpdate: ({ transaction }) =>`: Checking, unchecking and renaming items. Only those fields are pushed.
- `onDelete: ({ transaction }) =>`: Clearing the checked items.
- `export function refreshGroceries(session: Session): void {`: Pulls the items again, after this app added or removed some.

## `src/entities/shopping-list/model/shopping-lists.ts`

- `import { createCollection } from "@tanstack/react-db";`: The account's shopping lists (a handful, e.g. "Groceries", "Sommerhus"), and which one a "yes" adds ingredients to. The choice is remembered per device.
- `retry: 3,`: Without the lists no "yes" can add ingredients, so a flaky request is worth repeating.
- `initialData: stored.read,`: The lists as this device last pulled them, so the pages start from them. Stale from the outset, so the pull still runs.
- `export function useShoppingListsLoad(session: Session) {`: Whether loading the lists failed (after its retries), and a way to try again.
- `export function useShoppingListChoice(lists: readonly SyncShoppingList[]) {`: The chosen list among `lists`: the remembered one if it still exists, else "Groceries", else the first. `null` while the lists are loading (or if there are none).

## `src/entities/shopping-list/model/swiper-lists.ts`

- `import { EntityIdSchema } from "@/shared/api";`: Where this app keeps its logs: skipped recipes (see pages/deck/model/skips.ts) and recipes whose ingredients were added (see pages/deck/model/additions.ts). Each log is a set of shopping-list items whose `ShoppingListId` is a fixed id that no shopping list has. The Recipe Keeper apps only show items through their list, so the logs stay out of their UI for everyone on the account.

## `src/entities/shopping-list/ui/ShoppingListPicker.tsx`

- `export function ShoppingListPicker({`: The shopping list a "yes" adds ingredients to. If the lists failed to load, a retry button takes its place (same hotkey).
- `failed: boolean;`: Loading the lists failed and none are available.

## `src/pages/deck/api/meals.ts`

- `import { z } from "zod";`: Reading and writing the meal planner. Same push protocol as shopping-list items (see notes/protocol.md, "Push"): the full entity, `LastModified` as last received from the server, no version check (last write wins).
- `export type PushedMeal = SyncMeal & { LastModified: RkTimestamp };`: A meal as the server accepted or last sent it: `LastModified` is set, which a delete sends back.
- `export async function pullMeals(`: Every meal of the account that is not deleted, and the watermark the pull ended at. The meal planner is small enough to pull from scratch every time.
- `export async function pushMeals(`: Pushes `meals` and returns those the server accepted, with their new `LastModified`.

## `src/pages/deck/lib/calendar-date.ts`

- `export const CalendarDateSchema = z`: A day without a time or time zone, e.g. "2026-10-05". Compares correctly as a string.
- `export function today(): CalendarDate {`: Today on this device's clock.
- `function utcMidnight(date: CalendarDate): Date {`: Days are handled as midnight UTC, so no daylight-saving change can skip or repeat one.
- `export function startOfDay(date: CalendarDate): EpochMs {`: Midnight at the start of the day on this device's clock.
- `export function toMealDate(date: CalendarDate): MealDate {`: The form the Recipe Keeper apps write: midnight UTC of the day.

## `src/pages/deck/lib/row-hotkeys.ts`

- `export const ROW_HOTKEYS = [`: One key per row of a list in a sheet, in keyboard order. R is skipped: it retries a failed sync.

## `src/pages/deck/lib/shopping-list-names.ts`

- `import {`: Turns a recipe's ingredients into shopping-list item names the way the Recipe Keeper app does when you add a recipe to a shopping list (`MealCollection.GetAddToShoppingListItemsForRecipe` in notes/decompiled): one item per line, formatting markers removed, empty lines dropped, names cut to 100 characters. Unlike the app, sub-recipe headers are dropped: our `Sub Recipe:` section lines, and lines ending in `:` (e.g. `*Dressing:*`).
- `function withoutFormatting(line: string): string {`: Port of `AttributedString.ParseFormattedString(...).UnformattedValue`: `*bold*` and `_italic_` markers are dropped when a matching marker follows later in the line; a lone marker stays as written.
- `export function shoppingListNames(ingredients: RecipeText | null): ShoppingListItemName[] {`: Ingredient names in recipe order. The app drops only empty lines; lines of whitespace are dropped here too, and names are trimmed, since a blank item is never what you want. `Sub Recipe:` lines and lines ending in `:` name a sub-recipe, not an ingredient, so they are dropped.

## `src/pages/deck/model/additions.ts`

- `import type { EntityId, EpochMs, SyncMeal, SyncShoppingListItem } from "@/shared/api";`: Recipes whose ingredients this app added to a shopping list, kept as a log in Recipe Keeper (log-list.ts), with the time of the addition on each entry. Whether a picked recipe's ingredients are added goes by this log, not by what is on the shopping lists, so checking off or deleting the items does not offer them again.
- `export const recordAddition = additions.record;`: Logs that the recipe's ingredients were added.
- `export const removeAdditionEntries = additions.remove;`: Removes log entries this app added.
- `export function recipesWithAddedIngredients({`: The recipes whose ingredients count as added. An addition counts like the "after a meal" cooldown: until `yesWeeks` after the first day the recipe is planned for on or after the addition, or after the addition itself if it is not planned since. The latest addition of a recipe is the one that counts longest.

## `src/pages/deck/model/cooldowns.ts`

- `import { useSyncExternalStore } from "react";`: How long a recipe stays out of the deck, from what Recipe Keeper holds: `yesWeeks` after the latest day it is planned for in the meal plan, `noWeeks` after its latest "no" in the skip log (skips.ts). The settings are kept in localStorage (per device). The moment a recipe may show again is derived from the current settings, so changing a setting applies to past swipes and meals too.
- `export function useCooldowns({`: `skippedAt`: each recipe's latest "no". `plannedUntil`: each recipe's latest day in the meal plan.

## `src/pages/deck/model/course-filter.ts`

- `import { useSyncExternalStore } from "react";`: The course filter the user picked, kept in localStorage (per device). Each course is included, excluded, or left alone ("neutral", not stored).
- `export type StoredCourseFilter = Readonly<Partial<Record<CourseName, CourseMode>>>;`: Course name -> mode. Neutral courses are absent.
- `export function nextCourseMode(mode: CourseMode | null): CourseMode | null {`: Tapping a course steps through neutral -> include -> exclude -> neutral.
- `export function missingCourses(`: Stored names that no longer exist in Recipe Keeper (renamed or deleted courses). `known` is null while the course list is still loading: nothing counts as missing yet.
- `export function effectiveCourseFilter(`: The filter the deck applies. Missing courses are ignored, so a filter that only included since-deleted courses falls back to showing every course instead of an empty deck.
- `export function courseOptions(`: Every course to offer in the filter: Recipe Keeper's course list plus any course name a recipe still carries, with how many recipes have it. Sorted by name.

## `src/pages/deck/model/deck.ts`

- `import type { CourseName, EntityId, EpochMs } from "@/shared/api";`: Which recipes are in the deck, and in what order. Pure functions, no React.
- `export type CourseFilter = {`: Include/exclude by course name. Empty `include` means "all courses". Recipes without a course are always shown.
- `export type Cooldowns = ReadonlyMap<EntityId, EpochMs>;`: Recipe id -> the moment the recipe may show up again.
- `function shuffleRank(day: CalendarDate, id: EntityId): number {`: A recipe's place in the day's shuffle: a hash (32-bit FNV-1a) of the day and the recipe id. The same day gives the same order, however the recipes arrive.
- `const WEIGHT_BASE = { low: 4, medium: 2, high: 1.1 } as const satisfies Record<`: Each star multiplies a recipe's weight by this. A recipe comes before another with probability weightA / (weightA + weightB): with 2, a 5-star recipe comes before a 3-star one 4 times in 5.
- `function weightedKey(day: CalendarDate, recipe: Recipe, base: number): number {`: A recipe's Efraimidis-Spirakis key, u^(1 / weight) with u from the day's shuffle, as its log (same order, better precision). Sorting by key, highest first, is the same as drawing the cards one at a time with chance proportional to their weight.
- `function comesBefore(`: Whether `a` comes before `b` in the deck. With no randomness: more stars first (unrated counts as 3), then the day's shuffle. Otherwise the day's shuffle weighted by stars.
- `export function keptOrder(`: The part of `order` to keep when the deck is sorted again (the shuffle setting changed): up to and including the cards on screen, so they stay put and an undo still brings a swiped card back on top. `extendOrder` sorts the rest in again.
- `export function extendOrder({`: The session's order of recipe ids, shuffled by `randomness` and seeded by `day`, so reopening the app on the same day gives the same order. Recipes that are not in `order` yet (the first load, a later sync page, an incremental pull) are inserted at their place, but never before the cards already on screen (`visible`), so arriving data does not swap the card under your finger. A rating that changes later (a swipe, an edit elsewhere) does not move its recipe until the next session. Returns `order` itself when nothing is new.
- `return (`: A recipe deleted since it was placed keeps its slot; nothing is compared with it.
- `export function buildDeck({`: The cards still to swipe, top card first: recipes whose cooldown ended before the session started, minus the ones `swiped` during it (their meal or skip may still be on its way).

## `src/pages/deck/model/groceries-setting.ts`

- `import { useSyncExternalStore } from "react";`: What a "yes" does with the recipe's ingredients, kept in localStorage (per device): ask first, always add them to the chosen shopping list, or never offer them.

## `src/pages/deck/model/log-list.ts`

- `import { createCollection } from "@tanstack/react-db";`: A log of recipe events kept in Recipe Keeper, so every device sees it: one unchecked shopping-list item per event, linked to the recipe by `RecipeId`, with the event time in `CheckedDate`, under a fixed `ShoppingListId` that no list has, so the Recipe Keeper apps never show it (entities/shopping-list/model/swiper-lists.ts). Entries are only appended; undo removes the entry it added. Used for skips (skips.ts) and added ingredients (additions.ts).
- `const MAX_ITEM_NAME_LENGTH = 100;`: The Recipe Keeper apps truncate item names to this length.
- `function toRkTimestamp(epochMs: EpochMs): RkTimestamp {`: The event time is our own value, written with millisecond precision, so unlike sync timestamps it can go through a JS `Date`.
- `export function latestEntries(items: readonly SyncShoppingListItem[]): Map<EntityId, EpochMs> {`: Each logged recipe's latest entry. Items without a `CheckedDate` (edited in Recipe Keeper) do not count.
- `export function logList(id: EntityId, storageName: LastPulledName) {`: `storageName` keys the rows this device last pulled, and the query.
- `retry: 3,`: The deck depends on the log, so a flaky request is worth repeating.
- `initialData: stored.read,`: The entries as this device last pulled them, so they apply from the start. Stale from the outset, so the pull still runs.
- `function useLoad(session: Session) {`: Whether loading the log failed (after its retries), and a way to try again.
- `async function record(`: Appends an entry for the recipe. Throws `ShoppingListPushError` like `addShoppingListItems`.
- `async function remove(`: Removes entries this app added. See `removeShoppingListItems`.
- `async function clear(session: Session): Promise<{ remaining: EntityId[] }> {`: Empties the list.
- `unconfirmedIds: items.map((item) => item.Id),`: Looked up again and deleted with their current `LastModified`.

## `src/pages/deck/model/meal-plan.ts`

- `import { createCollection } from "@tanstack/react-db";`: The Recipe Keeper meal planner: a "yes" plans the recipe on the first day without a meal, the picked recipes are the meals planned from today on, and every planned meal, past or future, keeps its recipe out of the deck for a while (see cooldowns.ts).
- `retry: 3,`: The deck's cooldowns need the meal plan, so a flaky request is worth repeating.
- `initialData: stored.read,`: The meal plan as this device last pulled it, so the cooldowns apply from the start. Stale from the outset, so the pull still runs.
- `onUpdate: ({ transaction }) =>`: Moves a meal to another day (see `reorderPicks`). Applies the new day and position to the meal as the server has it now.
- `export function useMealPlanLoad(session: Session) {`: Whether loading the meal plan failed (after its retries), and a way to try again.
- `export function latestPlannedDays(`: Each recipe's latest day in the meal plan, past or future. Meals refer to recipes by title, so a meal counts for every recipe with its title.
- `export type PlannedMeal = { meal: SyncMeal; day: CalendarDate };`: A planned meal, with its day.
- `export function plannedMeals(meals: readonly SyncMeal[]): PlannedMeal[] {`: Every planned meal, past days included, in the order the meal planner shows them.
- `function nextOpenDay(meals: readonly SyncMeal[], from: CalendarDate): CalendarDate {`: The first day from `from` on without any meal.
- `const DEFAULT_DINNER: MealType = {`: The app's built-in dinner type, named in English.
- `function dinnerType(meals: readonly SyncMeal[]): MealType {`: Dinner, as the latest planned dinner names it: the name is in the app's language, which this app does not know.
- `readonly mealId: EntityId;`: The meal that was sent. The server may have saved it anyway; undo looks it up.
- `let queue: Promise<unknown> = Promise.resolve();`: Writes go one at a time, so each one sees the days the previous one took.
- `export function planMeal(`: Plans the recipe as dinner on the first day from today without a meal. The meal refers to the recipe by title, as the Recipe Keeper apps do.
- `Position: PositionSchema.parse(0),`: The only meal of its day.
- `throw new MealPlanError(`: The request may have reached the server before it failed.
- `export function removeMeal(session: Session, id: EntityId): Promise<CalendarDate | null> {`: Soft-deletes the meal as the server has it now (the user may have moved it since). Does nothing if it does not exist (any more). Returns the day it was planned for, if it existed.
- `export async function removePlannedMeal(session: Session, planned: PlannedMeal): Promise<void> {`: Removes a meal from the picked recipes, with the outcome as a toast.
- `export async function reorderPicks(`: Puts the picked recipes in the order of `order` (meal ids), on the same days as before: the n-th meal takes the day and position the n-th pick had. Optimistic; the outcome of a failure is a toast.

## `src/pages/deck/model/recipe-search.ts`

- `import { z } from "zod";`: Finding recipes by text. Pure functions, no React.
- `export const SearchQuerySchema = z.string().brand<"SearchQuery">();`: What the user typed in the search field.
- `const FoldedTextSchema = z.string().brand<"FoldedText">();`: Text lowercased and without accents, so "creme" finds "Crème".
- `export function searchRecipes(recipes: readonly Recipe[], query: SearchQuery): Recipe[] {`: Recipes with every word of the query in their title, courses or ingredients. Recipes with every word in the title come first; each group is ordered by title. Empty for a blank query.

## `src/pages/deck/model/remove-after-groceries-setting.ts`

- `import { useSyncExternalStore } from "react";`: What adding a picked recipe's ingredients to the groceries does with its meal, kept in localStorage (per device): ask whether to remove it from the meal plan, always remove it, or never.

## `src/pages/deck/model/shuffle-setting.ts`

- `import { useSyncExternalStore } from "react";`: How much chance the deck's order leaves to ratings, kept in localStorage (per device). "none" sorts strictly by stars, shuffling only within a rating. The others shuffle the whole deck weighted by rating (see `deck.ts`): the lower the randomness, the more a higher rating pulls a recipe towards the top.

## `src/pages/deck/model/skips.ts`

- `import { SKIP_LOG_ID } from "@/entities/shopping-list";`: Skipped recipes ("no"), kept as a log in Recipe Keeper (log-list.ts), with the swipe time on each entry.
- `export const useSkipsLoad = skips.useLoad;`: Whether loading the skips failed (after its retries), and a way to try again.
- `export const recordSkip = skips.record;`: Adds the "no" to the skip log.
- `export const removeSkip = skips.remove;`: Removes skip items this app added.
- `export const clearSkips = skips.clear;`: "Show skipped recipes again": empties the skip log.
- `export const latestSkips = latestEntries;`: Each skipped recipe's latest "no".

## `src/pages/deck/model/swipe-session.ts`

- `import { useState } from "react";`: The swipes of this session, and the one place a swipe decision (and its undo) is handled.
- `type SettledLogEntry = { items: PushedShoppingListItem[]; unconfirmedIds: EntityId[] };`: A log-list entry (log-list.ts) a swipe added: `items` were accepted, `unconfirmedIds` may have been saved.
- `type SettledAddition =`: What a "yes" added to a shopping list. `items` are exactly the items this app pushed and the server accepted (with the server's `LastModified`); `unconfirmedIds` are items it sent without learning whether the server saved them. Undo removes these with `removeShoppingListItems`, and nothing else. `log` is the entry in the additions log, made once something reached the list. While `adding`, await `settled` for them.
- `type SettledPlanning =`: The meal a "yes" planned. `mealId` is `null` when it failed before sending a meal. A failed meal may still have been saved; undo looks it up. While `planning`, await `settled`.
- `export type SkipRecording =`: The skip-list item a "no" added. While `recording`, await `settled`.
- `type RatingChange = Promise<{ before: Rating; after: Rating } | null>;`: The rating a swipe saved: "yes" adds a star, "no" takes one away, from 3 for an unrated recipe. Resolves to `null` when the rating did not change (already at the end of the range, or the save failed).
- `title: RecipeText;`: For messages about the swipe after the card is gone.
- `swipedAt: EpochMs;`: When it happened; with `recipeId`, identifies the cooldown entry it wrote.
- `shoppingList: ShoppingListAddition | null;`: `null` for "no", and for a "yes" whose ingredients were not added.
- `mealPlan: MealPlanning | null;`: `null` for "no".
- `skip: SkipRecording | null;`: `null` for "yes".
- `export type IngredientsOffer = { swipeId: SwipeId; recipe: Recipe; itemCount: Count };`: A "yes" whose ingredients the user has not yet chosen to add. Only ever the latest swipe.
- `function failureDescription(error: Error, items: Count, unconfirmed: Count): DisplayText {`: Why a "yes" failed, and what it may have left on the list.
- `async function removeAddition(`: Removes what a "yes" added, once it is done adding. Shows the outcome as a toast.
- `async function removeLogEntry(`: Removes the additions-log entry of a "yes". Only failures show a toast.
- `async function removePlanning(`: Removes the meal a "yes" planned, once it is done planning. Shows the outcome as a toast.
- `async function removeSkipRecording(`: Removes the skip-log entry a "no" added, once it is recorded. Only failures show a toast.
- `function ratingAfter(rating: Rating, decision: Decision): Rating {`: The rating after a swipe, kept within 1 to 5.
- `let ratingQueue: Promise<unknown> = Promise.resolve();`: Rating saves run one after another, each from the rating the one before it saved. Otherwise an undo and a quick second swipe of the same card would both start from the same rating.
- `function changeRating(session: Session, recipe: Recipe, decision: Decision): RatingChange {`: Saves the rating a swipe gives the recipe. Only failures show a toast.
- `function revertRating(`: Puts back the rating a swipe changed, after its save. Only failures show a toast.
- `shoppingList: SyncShoppingList | null;`: Where the ingredients of a "yes" go, if the user adds them; `null` while the lists are loading.
- `groceriesOnPick: GroceriesOnPick;`: Whether a "yes" asks before adding its ingredients, adds them, or does neither.
- `const [history, setHistory] = useState<readonly Swipe[]>([]);`: Oldest first. Not persisted: a reload starts a new session.
- `const [restored, setRestored] = useState<Swipe | null>(null);`: The swipe the latest undo reverted, until the next swipe: its card comes back from the side it left on.
- `const [ownMealIds, setOwnMealIds] = useState<ReadonlySet<EntityId>>(new Set());`: Every meal a "yes" of this session planned, undone ones included (their delete may still be on its way). The deck keeps these recipes out by the history instead, so an undo brings the card back at once.
- `const [ownSkipIds, setOwnSkipIds] = useState<ReadonlySet<EntityId>>(new Set());`: The same for the skip-list items a "no" of this session added.
- `const [skipsClearedAt, setSkipsClearedAt] = useState<EpochMs | null>(null);`: When "Show skipped recipes again" last ran: earlier "no"s of this session no longer keep their card out.
- `const [ownAdditionIds, setOwnAdditionIds] = useState<ReadonlySet<EntityId>>(new Set());`: The same for the additions-log entries a "yes" of this session added.
- `const [ingredientsAdded, setIngredientsAdded] = useState<ReadonlySet<EntityId>>(new Set());`: The recipes whose ingredients this session is adding or added (and did not undo). The deck leaves this session's additions-log entries to this, so an undo offers them again at once.
- `function settle(id: SwipeId | null, addition: SettledAddition): SettledAddition {`: Puts what a "yes" added on its swipe in the history (if it is still there), so undo removes it. `id` is `null` for a pick from an earlier session.
- `async function logAddition(recipe: Recipe): Promise<SettledLogEntry> {`: Logs that the recipe's ingredients were added. A failure only shows a toast: the items are on the list either way.
- `function addToShoppingList(`: Adds the recipe's ingredients in the background; the next swipe does not wait for it. Marks them added at once, so nothing offers to add them a second time meanwhile.
- `const reachedList = items.length > 0 || unconfirmedIds.length > 0;`: Nothing reached the list: offer adding them again.
- `function addToMealPlan(id: SwipeId, recipe: Recipe): MealPlanning {`: Plans the recipe in the background; the next swipe does not wait for it.
- `function addSkip(id: SwipeId, recipe: Recipe, swipedAt: EpochMs): SkipRecording {`: Records the "no" in the background; the next swipe does not wait for it.
- `function swipe(recipe: Recipe, decision: Decision): void {`: Every swipe goes through here: the drag gesture, the buttons, their hotkeys and the detail view.
- `const hasIngredients = decision === "yes" && itemCount > 0;`: A recipe without ingredients has nothing to add.
- `const autoAdd = hasIngredients && groceriesOnPick === "always" && shoppingList !== null;`: "Always" asks instead while the lists are loading. The addition goes on the swipe's history entry as it is created, so undo removes it.
- `function addOfferedIngredients(): void {`: Adds the offered recipe's ingredients to the chosen shopping list. Does nothing while the lists are loading.
- `function addPickIngredients(recipe: Recipe): void {`: Adds the ingredients of a picked recipe, from this session or an earlier one. If its "yes" is in this session's history, undoing that swipe removes them. Does nothing while the lists are loading.
- `function undo(): void {`: Reverts the latest swipe still in the history: its card at once; the meal and shopping-list items of a "yes", or the skip of a "no", and the rating either changed, in the background. Repeated calls go further back.
- `function clearSkipped(): void {`: "Show skipped recipes again": empties the skip log, this session's "no"s included.
- `swiped: new Set(`: The recipes this session's swipes keep out of the deck, whatever their meal or skip item: those may still be on their way, or (meals planned for today) start before the session.
- `exitDecision: restored === null ? (history.at(-1)?.decision ?? null) : null,`: How the card that leaves the deck next should go: the side of the latest swipe, or `null` after an undo (the card that drops out behind the restored one just vanishes).

## `src/pages/deck/ui/AiViewSettings.tsx`

- `export function AiViewSettings() {`: The AI features of the recipe view, which change what is shown and never the recipe, and the answers this device keeps for them.

## `src/pages/deck/ui/AnthropicKeyField.tsx`

- `export function AnthropicKeyField({ userName }: { userName: UserName }) {`: The user's Anthropic API key, for the AI features. Saved per account in this browser.
- `<HotkeyButton`: Always rendered so the row does not reflow when a key is saved or removed.
- `hotkey="Mod+Shift+Backspace"`: Not Mod+Backspace: that deletes to the line start in the input.

## `src/pages/deck/ui/CleanPromptField.tsx`

- `export function CleanPromptField() {`: The instructions AI clean and the rewrite on view give Claude. Saved as the user types; an empty prompt is not saved, so the last saved one is used.
- `className="field-sizing-fixed h-40 resize-none font-mono text-xs md:text-xs"`: Fixed height so the sheet does not grow while typing.

## `src/pages/deck/ui/ConfirmRemovePick.tsx`

- `export function ConfirmRemovePick({`: Asks before removing a meal from the meal plan. `trigger` is the button that opens it. Escape or a click outside cancels.
- `<HotkeyButton`: D again confirms, so D D removes from the detail view.

## `src/pages/deck/ui/CourseFilterSheet.tsx`

- `missing: readonly CourseName[];`: Courses in the stored filter that Recipe Keeper no longer has (renamed or deleted).
- `if (hotkey === undefined) {`: Rows past the last hotkey are still reachable by Tab + Space.

## `src/pages/deck/ui/DeckPage.tsx`

- `const STACK_SIZE = 2;`: Cards rendered at once: the top card and the one peeking out behind it.
- `onOpenIngest: () => void;`: Opens the page for adding a recipe from a URL.
- `const uncheckedCount = countOf(`: What is left to buy on the chosen list, for the shopping-list button.
- `const { settings, cooldowns } = useCooldowns({`: This session's own meals and skips are left to `swiped`, so an undo brings the card back before their delete is through.
- `const withAddedIngredients =`: The recipes whose ingredients were added (and the addition has not expired), or are on their way. `null` until the log and the meal plan have loaded: until then, nothing offers to add them. This session's own entries are left to `ingredientsAdded`, so an undo offers them again at once.
- `const knownCourses = coursesReady ? new Set(options.map((option) => option.name)) : null;`: Until Recipe Keeper's course list has loaded, no stored course counts as missing.
- `const recipesByTitle = new Map(recipes.toReversed().map((recipe) => [recipe.title, recipe]));`: Meals refer to their recipe by title, like in Recipe Keeper. The first recipe with the title wins.
- `const [orderRandomness, setOrderRandomness] = useState(shuffleRandomness);`: The shuffle setting `order` was sorted with. When the setting changes, the cards behind the ones on screen are sorted again.
- `const deck = buildDeck({ recipes, order, courseFilter, cooldowns, sessionStart, swiped });`: Cards show before the meal plan and the skips are in: from what this device pulled last, and on the first visit without them. Recently planned or skipped recipes leave the deck when the pull brings them.
- `const nextOrder = extendOrder({`: Sort in recipes as they arrive, behind the cards already showing.
- `const [openId, setOpenId] = useState<EntityId | null>(null);`: The recipe open in the detail view. Only ever the top card: the view closes when that card leaves the top of the deck.
- `const [openPickId, setOpenPickId] = useState<EntityId | null>(null);`: The meal whose recipe is open from the picked recipes. The sheet closes under it and reopens after.
- `const [openSearchId, setOpenSearchId] = useState<EntityId | null>(null);`: The recipe open from the search results. Like a pick, the sheet closes under it and reopens after.
- `const overlayOpen =`: Something covers the deck; its buttons are not for the deck's own hotkeys.
- `function decide(recipe: Recipe, decision: Decision): void {`: Every swipe closes the detail view, so a stale `openId` cannot reopen it after an undo.
- `<div className="fixed inset-0 overflow-hidden overscroll-none">`: Clip at the viewport, not the centred column, so a swiped card flies off the screen instead of being cut at the column's edge. Fixed and without touch panning (header, cards and footer), so the page never scrolls or bounces under a swipe. The detail view's own scrolling is unaffected.
- `<header className="flex h-12 shrink-0 touch-none items-center gap-2">`: The sync status takes the free space, so the buttons do not move when it changes.
- `<span`: Always rendered so the button keeps its width when a filter turns on.
- `<footer className="flex shrink-0 touch-none items-center justify-center gap-4">`: Round buttons like Tinder's: undo, picks and shopping list small, no and yes large.
- `onDecide={deckDetail || (!pickDetail && searchDetail) ? decide : null}`: A picked recipe is already decided; its detail view only shows it. A searched one can be decided like a card.
- `onOpenSettings={() => {`: Settings opens over the detail view, so the AI clean is still there after.
- `function SyncStatus({`: Shown only while syncing or after a failed sync, in the free space of the header.
- `hasRecipes: boolean;`: Without recipes, the empty deck shows the sync instead.
- `history: { failed: boolean; onRetry: () => void };`: Pulling the meal plan and the skips. Until a pull succeeds, the deck goes by what this device pulled last, or shows recipes on cooldown if it never did.
- `historyReady: boolean;`: Whether the meal plan and the skips are in. A failure shows in the header.

## `src/pages/deck/ui/DetailActions.tsx`

- `export function DetailActions({`: The deck's actions on a recipe in the detail view's menu: yes and no for a card or a searched recipe, adding its ingredients and removing it for a picked one.
- `onDecide: ((recipe: Recipe, decision: Decision) => void) | null;`: Null hides the yes and no buttons.
- `removePick: { day: CalendarDate; onRemove: () => void } | null;`: For a picked recipe: its day in the meal plan, and removing it from there. Null hides the button.
- `onAddIngredients: (() => void) | null;`: For a picked recipe whose ingredients are not on a shopping list yet: adds them. Null hides the button.
- `shoppingList: SyncShoppingList | null;`: Where `onAddIngredients` adds them; `null` while the lists are loading.
- `removeAfterGroceries: RemoveAfterGroceries;`: Whether adding the ingredients asks to remove the pick from the meal plan, removes it, or leaves it.
- `const [askingRemove, setAskingRemove] = useState(false);`: The ingredients were just added and the menu asks whether to remove the pick.

## `src/pages/deck/ui/IngredientsPrompt.tsx`

- `export function IngredientsPrompt({`: After a "yes": asks whether to add the recipe's ingredients to the shopping list. Blocks the deck until answered.
- `shoppingList: SyncShoppingList | null;`: `null` while the lists are loading; adding waits for them.

## `src/pages/deck/ui/PicksSheet.tsx`

- `export type PickedRecipe = PlannedMeal & { recipe: Recipe | null };`: A planned meal and its recipe: the recipe with the meal's title, `null` while the recipes load or when no recipe has that title.
- `export function PicksSheet({`: The round button right of the deck's yes button, and the sheet it opens: the meals planned in Recipe Keeper, past days included.
- `onReorder: (order: readonly EntityId[]) => Promise<void>;`: The picks in their new order (meal ids). The days stay where they are; the meals move. Settles when the move is saved or has failed.
- `const [dragOrder, setDragOrder] = useState<readonly EntityId[] | null>(null);`: The order while a row is dragged, and until the move it commits on drop has settled, so the rows do not jump back in between. `null` shows the picks as they are.
- `setDragOrder((current) => (current === order ? null : current));`: A later drag keeps its own order.
- `function moveByKey(index: number, event: KeyboardEvent): void {`: Arrow up and down on a focused handle move its row by one.
- `day={picks[index]?.day ?? pick.day}`: The day of the row's place in the list: dragging moves the meal, not the day.
- `<ConfirmRemovePick`: Pointer shortcut; by keyboard, open the recipe and remove it there.
- `function PickItem({`: A row that is dragged by its handle only, so the rest of the row still scrolls the list on touch screens.
- `onClick: (() => void) | null;`: `null` when there is no recipe to open.
- `if (hotkey === undefined || onClick === null) {`: Rows past the last hotkey are still reachable by Tab + Space.

## `src/pages/deck/ui/RecipeThumbnail.tsx`

- `export function RecipeThumbnail({ recipe }: { recipe: Recipe | null }) {`: The recipe's photo as a small square for a list row; a placeholder without one.

## `src/pages/deck/ui/SearchSheet.tsx`

- `const MAX_RESULTS = 50;`: Rows rendered at most. Each has a photo; a short query matches most of the collection.
- `export function SearchSheet({`: The search button in the header, and the sheet it opens: every recipe, whether in the deck or not.
- `query: SearchQuery;`: Kept by the caller, so the results are still there after a recipe is closed.
- `className="mx-auto max-w-md rounded-t-3xl data-[side=bottom]:h-[85dvh]"`: The variant beats the sheet's own `data-[side=bottom]:h-auto`; a plain `h-*` would lose to it, and the sheet would grow past the screen instead of the list scrolling.
- `<ul className="flex min-h-0 flex-1 flex-col-reverse gap-1 overflow-y-auto px-2">`: Reversed, so the closest match sits right above the field and the list scrolls up towards worse matches. A reversed list also starts scrolled to its end.
- `<form`: At the bottom, within reach of the thumb and the keyboard. Enter leaves the field for the results, where the row hotkeys work.
- `if (hotkey === undefined) {`: Rows past the last hotkey are still reachable by Tab + Space.

## `src/pages/deck/ui/SettingsSheet.tsx`

- `const REMOVE_AFTER_GROCERIES_OPTIONS = [`: Shift, because the plain digits after 7 are taken; Shift+digit types a symbol, so these only work outside text fields.
- `const SHUFFLE_OPTIONS = [`: Shift, like the options above; Shift+5 to Shift+7 are taken.
- `failed: boolean;`: Loading the lists failed and none are available.
- `<span className="w-20 text-center tabular-nums">`: Fixed width so the buttons do not move as the number changes.

## `src/pages/deck/ui/SwipeCard.tsx`

- `const DISTANCE_THRESHOLD = 110;`: Drag at least this far (px) or flick at least this fast (px/s) to decide.
- `const TAP_SLOP = 8;`: A press that moves at most this far (px) before release is a tap, not a drag.
- `function offscreenX(decision: Decision): number {`: Where a card goes when swiped, and comes back from when the swipe is undone.
- `export const cardVariants = {`: Used by `AnimatePresence` (`custom` = the decision) when the card leaves the deck, so drag, buttons and hotkeys share one exit animation. Without a decision (after an undo, the card pushed out of the stack behind the restored one) the card just goes. Only `x` moves: `rotate` follows it, so a card that comes back mid-exit straightens up again.
- `isTop: boolean;`: Only the top card can be dragged; the next one waits behind it.
- `enterFrom: Decision | null;`: A card brought back by undo slides in from the side it was swiped to.
- `onOpen: (() => void) | null;`: Opens the detail view. Absent when the card cannot be opened (not on top, or already open).
- `const pressStart = useRef<Point | null>(null);`: A tap opens the card, a drag does not. Where the press started, to tell them apart.
- `const isPresent = useIsPresent();`: Back in the deck: on mount after an undo, or when an undo catches the card mid-exit.
- `const open = isPresent ? onOpen : null;`: A card on its way out keeps its last props until the exit animation ends; it must not open (its Details hotkey would compete with the new top card's).
- `<div className="absolute inset-0 flex items-center justify-center bg-linear-to-br from-amber-100 to-orange-200 pb-32 dark:from-amber-950 dark:to-orange-900">`: No photo: a plain placeholder; the title below stays where it always is.
- `<div className="flex h-6 items-center justify-between gap-3">`: Fixed-height rows, so cards with and without time or courses line up.
- `<HotkeyButton`: Tapping anywhere on the card opens it (see `onTap`); this button carries the hotkeys and shows them. It ignores the pointer so a drag that starts on it is still a drag. Not a touch target, so it keeps the row's height.

## `src/pages/ingest/api/photo.ts`

- `import { z } from "zod";`: The recipe's photo from the web, fetched through the `/image` Pages Function (the photo's site sends no CORS headers) and encoded the way Recipe Keeper stores photos.
- `const ProxiedPhotoUrlSchema = z.string().startsWith("/image?").brand<"ProxiedPhotoUrl">();`: Where the browser loads the photo from: a same-origin path of the proxy.
- `async function toJpeg(image: Blob): Promise<Blob> {`: Draws `image` on a white background (JPEG has no transparency) and encodes it as JPEG.
- `export async function fetchPhoto(url: RemotePhotoUrl): Promise<Base64Photo> {`: The photo as a base64 JPEG, for the new recipe's `Photo`. Throws if it cannot be fetched or decoded.

## `src/pages/ingest/api/read-recipe.ts`

- `import { z } from "zod";`: Reads a recipe from a web page: Claude fetches the page with the `web_fetch` server tool and answers with the recipe in Recipe Keeper's fields, its ingredients and directions already sorted into sub-recipes by AI clean's prompt.
- `function readPrompt(cleanPrompt: ClaudePrompt): ClaudePrompt {`: The read instructions, with AI clean's prompt for the ingredients and directions, so a read recipe comes back cleaned in one call.
- `const ReadFailureSchema = z.string().brand<"ReadFailure">();`: Why Claude could not read a recipe from the page, in its words.
- `photoUrl: z.string().nullable(),`: Checked after parsing, so a relative or malformed URL only loses the photo.
- `export async function readRecipe({`: The recipe on the page at `url`, cleaned following `cleanPrompt` (by default the stored AI clean prompt), with courses chosen from `courses`. Throws `ClaudeError`, or the abort error when `signal` aborts.
- `courses: readonly CourseName[];`: The account's existing courses; Claude picks from these only.

## `src/pages/ingest/model/create-recipe.ts`

- `import { useMutation } from "@tanstack/react-query";`: Creating the previewed recipe in Recipe Keeper, with its photo when that can be fetched.
- `const { photo, failure } = await draftPhoto(draft);`: A photo that cannot be fetched does not stop the recipe from being created.

## `src/pages/ingest/model/read-recipe.ts`

- `import { useMutation } from "@tanstack/react-query";`: Reading a recipe from a URL: started by the user, then previewed and edited. Nothing is written to Recipe Keeper here.
- `| { status: "read"; draft: RecipeDraft };`: `draft` is what Claude read, with the user's edits.
- `useEffect(`: Leaving the page stops a read that is still running.

## `src/pages/ingest/model/recipe-draft.ts`

- `import { z } from "zod";`: A recipe read from a web page, before it is created in Recipe Keeper. The user edits it in the preview.
- `export const RecipeUrlSchema = z.url({ protocol: /^https?$/u }).brand<"RecipeUrl">();`: The web page the recipe is read from.
- `export const RemotePhotoUrlSchema = z.url({ protocol: /^https?$/u }).brand<"RemotePhotoUrl">();`: Where the recipe's main photo is on the web. Not fetched yet; Recipe Keeper stores photos as base64 JPEGs, so it has to be downloaded and encoded before the recipe is created.
- `fields: EditableRecipeFields;`: Every field a new recipe takes except the photo, all set (empty text for none), so it can be passed to `createRecipe`.

## `src/pages/ingest/ui/DraftPreview.tsx`

- `export function DraftPreview({`: The recipe Claude read, as it will look (preview) or as a form (edit). Edits go to `onChange`; Discard drops the recipe; Create adds it to Recipe Keeper.
- `courses: readonly CourseName[];`: The account's courses, for choosing the recipe's.
- `creating: boolean;`: While the recipe is being created.
- `<HotkeyButton`: Not from a field: there Escape only leaves the field (see RecipeEditForm).
- `<HotkeyButton`: Mod+Enter, not Enter: Enter types a newline in the edit form.
- `{photoUrl !== null && <DraftPhoto key={photoUrl} url={photoUrl} />}`: Keyed so a new photo URL starts with a fresh load state.
- `function DraftPhoto({ url }: { url: RemotePhotoUrl }) {`: The photo the recipe will be created with. The box has a fixed ratio, so loading the photo does not move the text below it.

## `src/pages/ingest/ui/IngestPage.tsx`

- `export function IngestPage({ session, onClose }: { session: Session; onClose: () => void }) {`: Add a recipe from a web page: paste its URL, Claude reads it, AI clean sorts it into sub-recipes, and the user checks and edits the result.
- `const coursesSettled = isReady || isError;`: Claude picks from the existing courses only, so wait for them (or for their failure, which just means no courses are picked).
- `const creator = useCreateRecipe(session, onClose);`: A created recipe is in the deck, so the page closes.
- `autoFocus`: The page exists to take a URL; focus is where the user starts.

## `src/pages/shopping-list/api/categories.ts`

- `import { z } from "zod";`: Shopping-list categories (aisles) and the category items that say which category an item name belongs to. The server only has the user's own and changed ones; the defaults are built in (config/default-categories.ts).
- `export async function pullCategories(`: Every category the server has, hidden ones included (they hide a default). A few dozen.
- `export async function pullCategoryItems(`: Every category item the server has, hidden ones included. About a thousand, small enough to pull from scratch.
- `export async function pushCategoryItem(`: Creates or replaces a category item, the way the apps save one: the full entity, with the `LastModified` last seen for it (`null` for a new one or a built-in default). Returns the server's new `LastModified`.
- `MaxLastModified: item.LastModified ?? SYNC_FROM_SCRATCH,`: Only limits which server changes come back.

## `src/pages/shopping-list/config/default-categories.ts`

- `import {`: Recipe Keeper's built-in shopping-list categories and the item names that map to them, with Danish names. The apps ship these built in; the server only has the ones the user changed. Generated by notes/tools/gen_default_categories.py from the decompiled ShoppingListCategoryData.cs (ids, positions and order as written there). Names resolve like the app's ResourceManager with culture "da": the value from the app's da Localization.Core.resources.dll, else the English AppResources.resx value. Items whose name resolves to empty are dropped, as the app does.
- `const CATEGORIES = [`: [id, name, position]
- `const ITEMS = [`: [id, category id, name]. Every default item is a user item with a used count of 0.

## `src/pages/shopping-list/lib/category-match.ts`

- `import { z } from "zod";`: Port of how Recipe Keeper finds the category item for a shopping-list item name (RecipeKeeper.Core.DataModel/ShoppingListCategoryItemCollection.cs). The category is that item's `ShoppingListCategoryId`; with no item, the app uses its "Other" category. `items` stands for the app's `ShoppingListCategoryItemCollection.list`: the visible (not hidden, not deleted) category items, defaults merged with the user's, ordered by UsedCount descending with ties in the given order.
- `const OrdinalKeySchema = z.string().brand<"OrdinalKey">();`: A name or word in the form `StringComparison.OrdinalIgnoreCase` compares: two texts are equal ignoring case exactly when their keys are equal.
- `spaceWordCount: Count;`: `Name.Split(' ', RemoveEmptyEntries).Length`: words split on spaces only.
- `nameLength: Count;`: `Name.Length`, in UTF-16 code units.
- `byName: ReadonlyMap<OrdinalKey, SyncShoppingListCategoryItem>;`: The first item with the most uses, per name.
- `const IGNORE_CHARS = /[ ,.()'"/\\&+-]/u;`: `ShoppingListCategoryItemCollection.ignoreChars`, split with RemoveEmptyEntries.
- `function upperOrdinal(text: string): string {`: The simple (one-to-one) uppercase mapping per code point that OrdinalIgnoreCase uses. .NET never maps a non-ASCII character to an ASCII one (so "ı" is not "I").
- `function categoryIndex(items: readonly SyncShoppingListCategoryItem[]): CategoryIndex {`: Built once per `items` array, so pass the same array while the items are unchanged.
- `function exactMatch(`: `where Name.Equals(name, OrdinalIgnoreCase) orderby UsedCount descending`, first.
- `export function exactCategoryItem(`: GetExactShoppingListCategoryItemByName: the item named like `name` without its leading quantity, ignoring case; the most used one when there are several.
- `function isCharacterBased(language: AppLanguageCode): boolean {`: LocalizationCore.IsCharacterBasedLanguage.
- `function itemMatcher(`: Whether every word of the item is one of the name's words: equal ignoring case, or equal to its plural in the English app. In Japanese and Chinese, contained in one of the name's words, with case.
- `function ranksAbove(a: PreparedItem, b: PreparedItem): boolean {`: `orderby` space-separated word count, then name length, then UsedCount, all descending.
- `export function nearestCategoryItem(`: FindNearestMatchingShoppingListCategoryItem(RemoveLeadingNumericToken(name)): the exact match if there is one, else the most specific item all of whose words are in the name ("hakket oksekød" for "500 g hakket oksekød" over "oksekød"). Ties keep the first item. `language` is the app language. It matters in English, where the name's words also match their plurals ("egg" matches the item "eggs"), and in Japanese and Chinese.

## `src/pages/shopping-list/lib/leading-quantity.ts`

- `import { z } from "zod";`: Port of Recipe Keeper's `ShoppingListCategoryItemCollection.RemoveLeadingNumericToken`, and of the parts of its ingredient tokenizer (RecipeKeeper.Core.DataModel/RecipeScaler.cs) that `RecipeScaler.GetIngredientWithFirstNumericTokenRemoved` uses: "500 g hakket oksekød" -> "hakket oksekød". Units: the tokenizer only knows `RecipeScaler.AllUnitFormats`, a fixed list of English units, whatever the app language. The Danish units ("dl", "tsk", "spsk") are only in `RecipeImporterNodeParser.LanguageIngredientUnits`, which the web-page importer uses, and `LanguageKeywords`/`LanguageProfiles` are for detecting the language of imported text. So the Danish app turns "2 dl mælk" into "dl mælk", and so does this port; the category matcher still finds "mælk", since every word of "mælk" is in "dl mælk". Metric units ("g", "kg", "l", "ml") are in the English list, so "500 g hakket oksekød" loses its unit. .NET semantics kept: `\d` is any Unicode decimal digit (Nd) in the BMP, `\s` is .NET's whitespace class, `int.TryParse` and `float.TryParse(InvariantCulture)` only take ASCII digits, `char.IsDigit`/`char.IsLetter` look at one UTF-16 code unit, `Trim()` trims `char.IsWhiteSpace`, and `StartsWith(OrdinalIgnoreCase)` against the (ASCII) unit and number words only folds ASCII letters (.NET never maps a non-ASCII letter to an ASCII one).
- `const TokenLengthSchema = z.number().int().nonnegative().brand<"TokenLength">();`: How many UTF-16 code units of the text a token covers.
- `const NumberValueSchema = z.number().brand<"NumberValue">();`: A number's value, a single-precision float as in the C#.
- `const ALL_UNIT_FORMATS: readonly (readonly [Unit, readonly string[]])[] = [`: `RecipeScaler.AllUnitFormats`, in order: the first unit with a matching format wins.
- `const NUMBERS_AS_WORDS: readonly (readonly [string, number])[] = [`: `RecipeScaler.numbersAsWords`.
- `const VULGAR_FRACTIONS: ReadonlyMap<string, readonly [string, string]> = new Map([`: [numerator, denominator] of each vulgar fraction.
- ``const WS = String.raw`[\f\n\r\t\v\x85\p{Z}]`;``: .NET's `\s` (and `char.IsWhiteSpace`): [\f\n\r\t\v\x85\p{Z}].
- ``const D = String.raw`(?:(?![\u{10000}-\u{10FFFF}])\p{Nd})`;``: .NET's `\d`: a decimal digit, matched per UTF-16 code unit, so only BMP digits.
- ``const GENERIC = dotnetRegex(`(?:(?!${WS})(?!${D})[^])+`);``: Not anchored, as in the C#.
- ``const DECIMAL = dotnetRegex(`^${D}*[.|,]?${D}+`);``: `[.|,]` is as in the C#: "1|5" matches, then fails to parse.
- ``const TRIM = new RegExp(`^${WS}+|${WS}+$`, "gu");``: `Trim()`.
- `function startsWithWord(s: string, word: string): boolean {`: `s.StartsWith(word, OrdinalIgnoreCase)`, and `word` is not followed by a letter.
- `function tryParseInt(digits: string): number {`: `int.TryParse`: 0 when it fails.
- `function parseNumber(s: string): NumberToken | null {`: NumberToken.TryParse.
- `const improper = Number(`: int arithmetic, then `(float)numerator / (float)denominator`.
- `function parseUnit(s: string): UnitToken | null {`: UnitToken.TryParse.
- `function parseRangeSeparator(s: string): number | null {`: RangeSeparatorToken.TryParse.
- `function parseQuantity(s: string): number | null {`: QuantityToken.TryParse. A second quantity is folded in only for "1 lb 2 oz" and "1 cup 2 tbsp". The C# also sums their values, which nothing here needs.
- `function parseQuantityRange(s: string): number | null {`: QuantityRangeToken.TryParse: "2-3 cups".
- `function parseNumberRange(s: string): number | null {`: NumberRangeToken.TryParse: "3-4", "3 to 4", but not "4-3".
- `function getToken(s: string): Token | null {`: RecipeScaler.GetToken: the first parser that matches, in this order.
- `function ingredientWithFirstNumericTokenRemoved(s: string): string | null {`: RecipeScaler.GetIngredientWithFirstNumericTokenRemoved: the trimmed rest after a leading number or quantity, the text itself when it does not start with one, or null when the tokenizer gets stuck.
- `export function withoutLeadingQuantity(name: ShoppingListItemName): CategoryItemName {`: ShoppingListCategoryItemCollection.RemoveLeadingNumericToken: the name without a leading quantity ("2 cups flour" -> "flour"), or the name itself when nothing would be left.

## `src/pages/shopping-list/lib/pluralize.ts`

- `import { z } from "zod";`: Port of Recipe Keeper's `Vocabularies.Default.Pluralize(word, inputIsKnownToBeSingular: false)` (RecipeKeeper.Core.DataModel/Vocabularies.cs and Vocabulary.cs), a trimmed-down Humanizer vocabulary. English only: in any other app language it returns the word as is.
- `export const WordSchema = z.string().brand<"Word">();`: One word of an item name, as split by the category matcher, e.g. "tomato".
- `export const AppLanguageCodeSchema = z.enum([`: The app languages (LocalizationCore.languages).
- `function rule(pattern: string, replacement: string): Rule {`: `new Regex(pattern, IgnoreCase)`; `Apply` is `IsMatch` then `Replace`, which replaces every match. In .NET `$` also matches before a final "\n"; `(?=\n?$)` keeps that. Every pattern ends with `$`, and it only ever anchors the last alternative.
- `const GOOSE_PLURAL = rule("(g)oose$", "$1eese");`: AddIrregular(singular, plural, matchEnding: true).
- `const PLURALS: readonly Rule[] = [`: In the order they are added; `applyRules` tries the last one first.
- `const UNCOUNTABLES: ReadonlySet<string> = new Set([`: Stored with `ToLower()`, and looked up with `word.ToLower()`.
- `function applyRules(rulesLastFirst: readonly Rule[], word: Word | null): Word | null {`: The first rule that matches, last added first; null when none does. Uncountable words are returned as is.
- `export function pluralize(word: Word, language: AppLanguageCode): Word {`: `Vocabulary.Pluralize(word, inputIsKnownToBeSingular: false)`: the plural, or the word itself when it already looks plural ("knives" stays "knives", not "knifes").
- `const plural = applyRules(PLURALS_LAST_FIRST, word) ?? word;`: Never null: the "$" rule matches every word.

## `src/pages/shopping-list/model/categories.ts`

- `import { createCollection } from "@tanstack/react-db";`: The shopping-list categories (aisles) and which category each item name belongs to, the way the Recipe Keeper apps work it out (`ShoppingListCategoryCollection` and `ShoppingListCategoryItemCollection` in notes/decompiled): the built-in defaults, with the server's categories and category items laid over them.
- `initialData: stored.read,`: As this device last pulled them, so items are grouped at once. Stale from the outset, so the pull still runs.
- `onInsert: async ({ transaction }) => {`: A built-in default is inserted the first time it changes; after that it is the server's like any other.
- `await pushCategoryItem(session.accessToken, modified);`: One at a time, in order; there is rarely more than one.
- `export function useCategoriesLoad(session: Session) {`: Whether loading the categories failed (after their retries), and a way to try again. Until they load, items are grouped by the built-in defaults.
- `function overlay<T extends { Id: EntityId; IsHidden: boolean }>(`: The defaults with the server's entities laid over them by id: a hidden one hides the default, any other replaces it, and the rest are added. Like the apps, ids are compared as written. In id order, as the apps keep them.
- `selectable: SyncShoppingListCategory[];`: Every category an item can be put in, highest position first (the order on the list).
- `items: SyncShoppingListCategoryItem[];`: The category items the apps match against: most used first, ties in id order.
- `export function resolveCategories(`: `GetAll` of both collections, from what the server has.
- `export function byPosition(a: SyncShoppingListCategory, b: SyncShoppingListCategory): number {`: Highest position first; equal positions in id order.
- `export function categoryOf(`: The category to show `name` under, or "Other" when nothing matches (`GetNearestShoppingListCategoryByName`).
- `export async function moveToCategory(`: Puts every item named `name` in `categoryId` from now on, on every device, the way the apps do when you change an item's category (`AddOrUpdateShoppingListCategoryItemForEditItem`): the category item with exactly that name (quantity aside) moves and counts one more use, or a new one is created. Settles when the server has it; throws if it did not take it.

## `src/pages/shopping-list/model/recipe-filter.ts`

- `import { z } from "zod";`: Showing only the items of one recipe. Pure functions, no React.
- `export const RecipeFilterSchema = z.union([z.enum(["all", "by-hand"]), EntityIdSchema]);`: Every item, the items added by hand (no recipe), or the items of one recipe.
- `export function recipeFilterOptions(`: The filters that show something on this list: every item, then each recipe by title, then the items added by hand. Counts are of the items still to buy.
- `export function effectiveRecipeFilter(`: The filter to apply: `chosen`, or every item once nothing on the list matches it any more (its last item deleted, or another list chosen).

## `src/pages/shopping-list/model/shopping-list.ts`

- `import { useState } from "react";`: One shopping list grouped by category the way the Recipe Keeper apps show it with "group by category", manual sort and checked items at the bottom (`ShoppingList` in notes/decompiled), and adding, checking off and renaming its items.
- `const MAX_NAME_LENGTH = 100;`: The Recipe Keeper apps truncate item names to this length.
- `const LINGER_MS = 5000;`: How long a checked item stays where it was, struck through, before it moves to the checked group. Tapping it again in that time unchecks it.
- `export function groupItems(`: The unchecked items by category, highest category first and each category's items highest position first, and the checked items, most recently checked first. `lingering` items are checked but still shown in their category.
- `async function changeItem(`: Applies a change to an item, optimistically. A failure rolls it back and shows a toast.
- `export function setChecked(session: Session, id: EntityId, checked: boolean): Promise<void> {`: Checks or unchecks an item. Checking stamps the time, as the apps do.
- `export async function addItem(`: Adds an item on top of the list, optimistically. A failure removes it again and shows a toast.
- `items: readonly SyncShoppingListItem[],`: The list's current items, to put the new one above them until the server has placed it.
- `export async function clearItems(`: Deletes the items, optimistically. A failure brings them back and shows a toast.
- `export function editedName(draft: ShoppingListItemName): ShoppingListItemName | null {`: The name an edit saves: trimmed and cut to the apps' length. `null` if nothing is left.
- `export function useLingering() {`: The items checked in the last few seconds, which stay in place until they move to the checked group. Checking an item adds it; unchecking it, or the time running out, removes it.

## `src/pages/shopping-list/model/sync-status.ts`

- `import { useSyncExternalStore } from "react";`: Whether the shopping list is syncing with Recipe Keeper: a pull of the lists, items or categories is running, or a change made here has not reached the server yet.
- `export async function trackPush<T>(persisted: Promise<T>): Promise<T> {`: Counts `persisted` as a change on its way to the server until it settles.

## `src/pages/shopping-list/ui/AddItemForm.tsx`

- `export function AddItemForm({`: The field for typing in a new item, at the bottom of the page. A focuses it, Enter adds the item and keeps the field open for the next one, Escape leaves it.
- `hotkeysEnabled,`: False while something else owns the keyboard.
- `<Kbd className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 peer-focus:hidden pointer-coarse:hidden">`: Hidden while typing, and on touch screens like every key hint.

## `src/pages/shopping-list/ui/ClearChecked.tsx`

- `export function ClearChecked({`: Deletes the checked items shown, after asking. X opens it and X again confirms; Escape or a click outside cancels.

## `src/pages/shopping-list/ui/ItemMenu.tsx`

- `const CATEGORY_HOTKEYS = [`: One key per category, in keyboard order. The menu owns the keyboard while it is open, so these do not clash with the page's keys.
- `export function ItemMenu({`: The button at the end of an item's row, and the menu it opens: change the item's category, edit its name, or show the recipe it was added for. Each view focuses its first control (`autoFocus`): switching views removes the focused button, and focus must stay in the menu so its keys keep working and the page's stay off.
- `selected,`: Enter opens the menu of the selected row only.
- `categories: readonly SyncShoppingListCategory[];`: The categories to choose from, in list order.
- `onShowRecipe: (() => void) | null;`: Null hides the recipe button.
- `return hotkey === undefined ? (`: Categories past the last hotkey are still reachable by Tab + Space.
- `<HotkeyButton`: Enter in the field submits the form.

## `src/pages/shopping-list/ui/RecipeFilterPicker.tsx`

- `export function RecipeFilterPicker({`: Chooses whose items the list shows: every item, one recipe's, or those added by hand.

## `src/pages/shopping-list/ui/ShoppingListPage.tsx`

- `export function ShoppingListPage({ session, onBack }: { session: Session; onBack: () => void }) {`: The chosen shopping list, grouped by category like in Recipe Keeper. Tapping an item checks it off; it stays in place, struck through, for a few seconds (tap again to undo), then moves to the collapsed checked group at the bottom.
- `const store = recipesStore(session);`: The recipes the items were added for.
- `const ready =`: Grouping waits for the user's categories, so items do not jump between groups when they arrive. If they fail to load, the built-in ones do.
- `const [selectedId, setSelectedId] = useState<EntityId | null>(null);`: The row the keyboard acts on, and the row whose menu is open.
- `const overlayOpen = menuId !== null || openRecipe !== null;`: An item's menu or a recipe owns the keyboard; the page's keys are off meanwhile.
- `ignoreInputs`: Escape in the new-item field leaves the field instead.
- `<output`: Always laid out, so the header does not shift when it shows.
- `{ready && filterOptions.length > 2 && (`: Only when there is more than one thing to choose: all items and one other.
- `<ClearChecked`: Under a recipe filter, only that recipe's checked items.
- `{ready && rows.length > 0 && (`: Hidden on touch screens, like every key hint.
- `onOpenSettings={null}`: Settings live on the deck page.
- `recipeTitle: RecipeText | null;`: The recipe the item was added for; `null` if it was added by hand or the recipe is gone.
- `struck: boolean;`: Checked: struck through and faded, whether it is still in place or in the checked group.
- `selected: boolean;`: The row the keyboard acts on: Space checks it, Enter opens its menu.
- `hotkeysEnabled: boolean;`: False while a recipe is open over the page.
- `onShowRecipe: (() => void) | null;`: Null when the item has no recipe to show.

## `src/pages/sign-in/ui/SignInPage.tsx`

- `<Button type="submit" size="lg" disabled={mutation.isPending}>`: Enter in either field presses this button (implicit form submission).
- `<p role="alert" className="min-h-10 text-sm text-destructive">`: Reserves the line so an error does not shift the layout.

## `src/shared/api/anthropic-key.ts`

- `import { useSyncExternalStore } from "react";`: The user's own Anthropic API key, for calling Claude from the browser. Stored in localStorage per Recipe Keeper account. It outlives the session, so a token expiry does not lose it.
- `const stores = new Map<UserName, StoredValue<AnthropicApiKey | null>>();`: One store per account, so each keeps a stable snapshot for `useSyncExternalStore`.
- `export function readAnthropicApiKey(userName: UserName): AnthropicApiKey | null {`: The account's key, or `null` if none is set. For use outside React.
- `export function useAnthropicApiKey(userName: UserName): AnthropicApiKey | null {`: The account's key, or `null` if none is set. Re-renders when it changes.

## `src/shared/api/claude-abort-error.ts`

- `export class ClaudeAbortError extends Error {`: The caller's `signal` aborted the call. Ours rather than the SDK's `APIUserAbortError`, so checking for it does not load the SDK.

## `src/shared/api/claude-client.ts`

- `import Anthropic, {`: The only module that imports the Anthropic SDK's code. Load it through `askClaude`, never statically: the SDK is large and only the AI features need it.
- `const MAX_RESUMES = 4;`: How often a turn paused by a server tool (e.g. `web_fetch`) is resumed before giving up.
- `function answerText(content: BetaContentBlock[]): string | null {`: The answer's JSON: the last text block. With server tools, earlier text blocks can be remarks between tool calls, so the SDK's `parse` (which reads the first) does not fit.
- `export async function requestClaude<Output extends z.ZodType>({`: What `askClaude` runs.
- `const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });`: The key is the user's own, used from their own browser; nothing is proxied.
- `response = await client.beta.messages.create(`: Each request resumes the previous one's paused turn.
- `...(model === "claude-sonnet-5-5"`: On a safety decline, let the API retry on a fallback model. Haiku has no server-side fallback.
- `messages.push({ role: "assistant", content: response.content });`: Sending the paused turn back resumes it where it stopped.

## `src/shared/api/claude-request.ts`

- `export const ClaudeModelSchema = z.enum(["claude-sonnet-5-5", "claude-haiku-5-5"]);`: Sonnet for rewriting recipes; Haiku for small lookups where speed and price matter more.
- `export class ClaudeError extends Error {`: Why a Claude call failed, in words for the user.

## `src/shared/api/claude.ts`

- `import type { z } from "zod";`: A small client for calling Claude from the browser with the user's own API key. Every answer is structured output, parsed with a zod schema.
- `async function loadClient() {`: The SDK is a separate chunk. It can be missing only when the app is not installed yet and the connection drops.
- `export async function askClaude<Output extends z.ZodType>(`: Asks Claude and returns its answer parsed with `schema`. `system` holds the instructions, `user` the material to work on. `tools` are server tools Claude may use on the way (e.g. `web_fetch`); a turn they pause is resumed. Throws `ClaudeError`, or `ClaudeAbortError` when `signal` aborts.

## `src/shared/api/client.ts`

- `import { z } from "zod";`: Recipe Keeper cloud API client. All calls go through the `/rk` Pages Function proxy (functions/rk/[[path]].ts), since Recipe Keeper sends no CORS headers.
- `const CLIENT_HEADERS = {`: Only `X-RK-APIVersion` is required (without it the server answers 500). The others match what the Mac app sends.
- `export async function signIn(email: Email, password: Password): Promise<Session> {`: `POST /token`: exchanges email + password for a bearer token and stores the session.
- `async function readJsonWithProgress(`: Reads the body while reporting how many bytes have arrived. Recipe pages are 10+ MB.
- `const reader = response.body.getReader();`: A reader, not `for await`: Safari's ReadableStream is not async-iterable.
- `const { done, value } = await reader.read();`: Chunks arrive one after another; there is nothing to parallelize.
- `onProgress?: (received: ByteCount) => void;`: Called as the response body downloads, with the bytes received so far.
- `export async function sync<T extends z.ZodType>(`: `POST /api/sync`: one round of pull and/or push. Pass the schema of the response parts you requested (see `syncEntityResponseSchema`). On `401` the session is cleared.
- `clearSession();`: The token expired or was rejected. Clearing the session sends the user to sign-in.

## `src/shared/api/errors.ts`

- `readonly status: number | null;`: `null` when the request did not reach Recipe Keeper.

## `src/shared/api/pull.ts`

- `import { z } from "zod";`: Pulls one entity type from `/api/sync`, page by page. See notes/protocol.md, "Paging".
- `items: T[];`: Items created or changed since the previous page. Deleted ones are in `deletedIds`. Items at a page boundary can repeat on the next page: apply pages as upserts by id.
- `watermark: RkTimestamp;`: Resumes the pull after this page. Store it together with the items.
- `export async function* pullPages<T extends z.ZodType>(`: Yields every page of `type` items changed after `watermark`. Each page carries the watermark to resume from, so a caller can persist the pull one page at a time.
- `const responseSchema = z`: Items are parsed one by one below: tombstones may lack the entity's other fields.
- `const response = await sync(`: Sequential by design: each request starts from the previous page's watermark.
- `from = maxRkTimestamp(pageMax, response.MaxLastModified);`: Done: the server's own maximum is the watermark.
- `yield { items, deletedIds, watermark: from, hasMore: false };`: The server claims more but sent nothing newer: stop rather than ask again forever. The watermark stays put, so the next pull asks once more.
- `function nextPageWatermark(from: RkTimestamp, pageMax: RkTimestamp): RkTimestamp | null {`: Where the next page starts, or `null` if this page made no progress. The server compares strictly ("after the watermark"), and items sharing the page's newest `LastModified` may spill over to the next page. So the next page starts one tick before that newest timestamp: it repeats the boundary items (callers upsert by id) instead of skipping their spill-over. When the whole page shares one timestamp, stepping back would request the same page again; then it continues after that timestamp, which can only skip items if the server pages more than a full page of them.

## `src/shared/api/push.ts`

- `import { z } from "zod";`: Pushes recipes to `/api/sync`. See notes/protocol.md, "Push". The server has no version check (last write wins): push the full entity as last received from the server, with only the intended fields changed and `LastModified` as received (`null` for a new recipe).
- `const PushResponseSchema = z.object({`: Server items changed after the watermark come back too; they are left to the next pull.
- `export async function pushRecipe(`: Pushes one recipe (create or update) and returns the `LastModified` the server gave it. Throws if the server did not list the recipe in `UpdatedLocalItems`. `watermark` only limits which server changes come back in the response; pass the newest one known so the response stays small.

## `src/shared/api/query-client.ts`

- `export const queryClient = new QueryClient();`: The app's single TanStack Query client. TanStack DB query collections use it too.

## `src/shared/api/schemas.ts`

- `import { z } from "zod";`: Wire format of Recipe Keeper's cloud API. See notes/protocol.md.
- `export const EmailSchema = z.email().brand<"Email">();`: --- sign-in ---
- `export const UserNameSchema = z.string().min(1).brand<"UserName">();`: The account name Recipe Keeper reports after sign-in (normally the email address). Display only, so it is not validated as an email.
- `expires_in: z.number().nullish(),`: Seconds until the token expires. The live server can send 0 or less, which we read as "unknown"; the Mac app ignores this field too and relies on `401`.
- `userName: UserNameSchema.nullish(),`: `null` on the live server.
- `export const ErrorResponseSchema = z.object({`: Body of a failed request, e.g. `400` from `/token` on wrong credentials. The proxy answers its own errors in the same shape.
- `export const EntityIdSchema = z.guid().brand<"EntityId">();`: --- sync ---
- `export const RkTimestampSchema = z`: .NET DateTime in UTC with 1-7 fractional digits (100 ns ticks). Opaque: never parse it into a JS `Date` (millisecond precision) and never compare as plain strings; send it back verbatim.
- `export function compareRkTimestamps(a: RkTimestamp, b: RkTimestamp): number {`: Orders two timestamps by instant. The server trims trailing zeros from the fraction, so plain string comparison is wrong ("…36.28Z" sorts after "…36.2876613Z").
- `const aTicks = aFraction.padEnd(7, "0");`: Right-padded to the same length, the fractions compare correctly as strings.
- `export function previousRkTimestampTick(timestamp: RkTimestamp): RkTimestamp {`: The timestamp one tick (100 ns) earlier. Only the whole seconds go through a JS `Date`, which is exact at that precision; the fraction is decremented as digits.
- `export const SYNC_FROM_SCRATCH = RkTimestampSchema.parse("1601-01-01T00:00:00Z");`: Watermark for a pull from scratch (`DateTime.FromFileTimeUtc(0)`).
- `function lenientArray<T extends z.ZodType>(item: T) {`: Newtonsoft may send `null` for empty arrays.
- `export const RecipeTextSchema = z.string().brand<"RecipeText">();`: Free text from a recipe (title, ingredients, directions, …). Lines are separated by `\r\n`, `\r` or `\n`.
- `export const MinutesSchema = z.number().int().nonnegative().brand<"Minutes">();`: Whole minutes; 0 means unset.
- `export const MIN_RATING = 1;`: Whole stars, 0 to 5; 0 means unrated. The Mac app has no half stars and clamps imported ratings to this range (`RecipeImporter`).
- `export const Base64PhotoSchema = z.string().min(1).brand<"Base64Photo">();`: A JPEG, base64-encoded (Newtonsoft serializes `byte[]` that way).
- `const OptionalPhotoSchema = z`: `null` or `""` when the slot is empty.
- `export const SyncRecipeSchema = SyncEntityBaseSchema.extend({`: Only the fields the app uses; zod drops the rest (nutrition, share id, …).
- `Courses: lenientArray(CourseNameSchema),`: Course names, not ids. Join with `SyncCourse.Name`.
- `Rating: z`: Clamped, so a rating out of range from another client does not fail the whole page.
- `Photo: OptionalPhotoSchema,`: The main photo; `Photo1`…`Photo9` are extra photos.
- `export const SyncRecipeEntitySchema = SyncRecipeSchema.loose();`: A recipe with every field the server sent, the unread ones (nutrition, share id, categories, …) passed through untouched. A push sends this back with only the intended fields changed, so the fields this app does not read survive the round trip.
- `export const RECIPE_PHOTO_KEYS = [`: The photo slots of a recipe, main photo first.
- `MaxLastModified: RkTimestampSchema,`: Watermark: the server returns items with `LastModified` strictly after it.
- `SyncEntities: z.array(entity),`: Local changes to push; empty for a pure pull.
- `LocalChangesIds: z.array(EntityIdSchema),`: Ids of all local changes in this sync session; empty for a pure pull.
- `UpdatedLocalItems: lenientArray(`: Pushed items the server accepted, with their new server `LastModified`.
- `UpdatedServerItems: lenientArray(entity),`: Server items changed after the watermark, including `IsDeleted` tombstones.
- `export const SyncEntityTypeSchema = z.enum([`: Entity types a `/api/sync` request can carry. A request has one optional `<Type>SyncEntityRequest` per type; the response has `<Type>SyncEntityResponse` (`null` for the types not requested).
- `export const ShoppingListNameSchema = z.string().brand<"ShoppingListName">();`: --- shopping lists ---
- `export const PositionSchema = z.number().int().brand<"Position">();`: Order of lists and of items within a list. Items are shown highest first.
- `export const ExternalListTypeSchema = z.number().int().brand<"ExternalListType">();`: Which external list (e.g. Alexa) a list mirrors.
- `export const SyncShoppingListSchema = SyncEntityBaseSchema.extend({`: Every field is listed: a push sends the full entity.
- `export const SyncShoppingListItemSchema = SyncEntityBaseSchema.extend({`: Every field is listed: a push sends the full entity, and Newtonsoft sends `null`s.
- `export const ShoppingListCategoryNameSchema = z.string().brand<"ShoppingListCategoryName">();`: --- shopping-list categories ---
- `export const ShoppingListCategoryNameSchema = z.string().brand<"ShoppingListCategoryName">();`: A shopping-list category (aisle), e.g. "Mejeri". The Recipe Keeper apps ship the default categories built in; the server only has those the user changed (renamed, reordered, hidden) and those the user created.
- `export const SyncShoppingListCategorySchema = SyncEntityBaseSchema.extend({`: Every field is listed: a push sends the full entity.
- `Position: PositionSchema,`: Categories are shown highest first.
- `export const CategoryItemNameSchema = z.string().brand<"CategoryItemName">();`: The name a shopping-list item is matched against to find its category, e.g. "Mælk".
- `export const UsedCountSchema = z.number().int().nonnegative().brand<"UsedCount">();`: How often an item name was added or put in a category. The best match with the highest count wins.
- `export const SyncShoppingListCategoryItemSchema = SyncEntityBaseSchema.extend({`: Which category an item name belongs to. Like the categories, the apps ship defaults built in and the server has only the user's own and changed ones. Every field is listed: a push sends the full entity.
- `ShoppingListCategoryId: EntityIdSchema,`: Compared as written: the apps send default ids in upper case and new ones in lower case, and the server keeps them as sent.
- `export const MealDateSchema = z`: --- meal plan ---
- `export const MealDateSchema = z`: The day a meal is planned for: midnight UTC of that calendar day, e.g. "2024-07-25T00:00:00Z". Send it back verbatim.
- `export const MealTypeCodeSchema = z.number().int().brand<"MealTypeCode">();`: The legacy meal type: 0 breakfast, 1 lunch, 2 dinner, 3 snack. The app derives it from `MealTypeName` and `MealTime`.
- `export const MealTypeNameSchema = z.string().brand<"MealTypeName">();`: The meal type's display name, in the app's language (e.g. "Middag" for dinner).
- `export const MealTimeSchema = z.number().int().brand<"MealTime">();`: Minutes after midnight, e.g. 1080 for 18:00.
- `export const MealColourSchema = z.number().int().brand<"MealColour">();`: Index into the app's meal-type palette.
- `export const MealScaleSchema = z.string().brand<"MealScale">();`: Free text, e.g. "1" or "0,5".
- `export const SyncMealSchema = SyncEntityBaseSchema.extend({`: A meal in the meal planner. It refers to its recipe by title, not id (the app looks the recipe up by exact title). Every field is listed: a push sends the full entity.
- `Position: PositionSchema,`: Order among the meals of the same day.

## `src/shared/api/session.ts`

- `import { z } from "zod";`: The signed-in session: Recipe Keeper's bearer token, kept in localStorage so a reload keeps you signed in. Nothing else (no password) is stored.
- `export const EpochMsSchema = z.number().int().brand<"EpochMs">();`: Milliseconds since the Unix epoch.
- `expiresAt: EpochMsSchema.nullable(),`: `null` when Recipe Keeper did not report a usable lifetime; a `401` ends the session.
- `export const subscribeSession = storedSession.subscribe;`: Fires when the session changes in this tab (sign-in, sign-out, 401) or in another tab.
- `export function readSession(): Session | null {`: The stored session, or `null` if signed out, unreadable or expired.
- `export const clearSession: () => void = storedSession.remove;`: Signs out: removes the session. The account's Anthropic API key stays, so a token expiry (a `401`) does not lose it.
- `export function deviceId(): DeviceId {`: Our own stable `X-RK-DeviceId`, so the server never mixes us up with the Mac app.

## `src/shared/lib/ai-cache.ts`

- `import { useSyncExternalStore } from "react";`: Answers from Claude kept on this device, in localStorage, so the same question is asked once. An entry's key is a hash of everything the answer depends on (model, prompt, input), so a change to any of them asks again. Entries are never synced.
- `export const AiCacheKindSchema = z`: What an answer is for, e.g. a recipe clean. Part of the key, so kinds never collide.
- `export async function aiCacheKey(`: A key for `parts`: what the answer is for (`kind`), and its SHA-256 over the parts.
- `export function readAiCache<T>(key: AiCacheKey, schema: z.ZodType<T>): T | null {`: The cached answer, or `null` when there is none or it no longer matches `schema`.
- `export function writeAiCache(key: AiCacheKey, value: unknown): void {`: Keeps the answer. A full localStorage only loses the cache entry; the answer is still used.
- `export function useAiCacheEntryCount(): AiCacheEntryCount {`: How many answers this device keeps. Re-renders when that changes in this tab.

## `src/shared/lib/count.ts`

- `export const CountSchema = z.number().int().nonnegative().brand<"Count">();`: How many of something (recipes, items, pages).

## `src/shared/lib/display-text.ts`

- `export const DisplayTextSchema = z.string().brand<"DisplayText">();`: Text built for the user to read (labels, toast messages).

## `src/shared/lib/format-minutes.ts`

- `export function formatMinutes(minutes: Minutes): DisplayText {`: "45 min", "1 h", "1 h 15 min".

## `src/shared/lib/last-pulled.ts`

- `import { z } from "zod";`: The rows a collection last pulled, kept in localStorage per account, so a reload starts from them while the next pull runs. Only read once per collection, so no subscription.
- `export const LastPulledNameSchema = z.enum([`: One key per collection kept this way.
- `read: (): T[] | undefined => store.read() ?? undefined,`: `undefined` when nothing is stored (or it no longer parses), as `initialData` wants it.
- `try {`: A full localStorage only costs the head start on the next reload.

## `src/shared/lib/stored-value.ts`

- `import { z } from "zod";`: A JSON value in localStorage that React can subscribe to (`useSyncExternalStore`). It notifies on writes in this tab and, through the `storage` event, in other tabs.
- `read: () => T;`: The stored value, or `fallback` if it is missing or does not match the schema. Cached per raw string, so repeated reads return the same object (a stable snapshot).

## `src/shared/ui/hotkey-button.tsx`

- `import { formatForDisplay, useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";`: A button with a hotkey. The hotkey presses the button rather than calling the action: key down shows the pressed state, key up clicks it, so keyboard and pointer give the same feedback and run the same `onClick`.
- `const POPUP_SELECTOR = "[role=listbox], [role=menu], [role=dialog], [role=alertdialog]";`: Open popups (a select's list, a menu, a dialog) own the keyboard: while focus is in one, only the buttons inside it answer their hotkeys. Arrow keys in a select's list must not also swipe the card behind it.
- `hotkey: Hotkey;`: Shown in the button's kbd hint.
- `alternativeHotkeys?: readonly Hotkey[];`: More keys that press the same button (e.g. Enter next to Space). Not shown in the hint.
- `showHotkeyHint?: boolean;`: False hides the kbd hint, for buttons whose icon already says what they do.
- `ignoreInputs?: boolean;`: True makes the hotkey do nothing while focus is in a text field. Hotkeys with a modifier and Escape otherwise fire there too.
- `hotkeyEnabled?: boolean;`: False turns the hotkey off while the button stays usable, e.g. when another button takes the key for a while. Disabling the button turns its hotkey off too.
- `const inputOptions = ignoreInputs === undefined ? {} : { ignoreInputs };`: Unset leaves the library's default for the key.
- `useHotkeys(`: Conflicts are allowed: buttons may share a key as long as only one of them is enabled at a time (the deck's yes/no and the detail view's yes/no). The key-down and key-up registrations below are the same hotkeys too; the conflict check does not tell key down and key up apart.
- `if (typeof forwardedRef === "function") forwardedRef(node);`: Components that render through this button (e.g. a select trigger) need it too.

## `src/shared/ui/kbd.tsx`

- `function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {`: Hidden on touch screens, which have no keyboard to press the keys on.

## `src/widgets/recipe-detail/model/ai-clean.ts`

- `import { useMutation } from "@tanstack/react-query";`: The AI clean of the recipe open in the detail view: started by the user, who picks which texts it replaces, previewed, then either discarded or committed to Recipe Keeper. It shares cached answers with the rewrite on view, so committing a rewrite already shown is instant.
- `export const CleanTargetSchema = z.enum(["ingredients", "both", "directions"]);`: Which texts a clean replaces. Kept per device, so the last choice is the default.
- `| { status: "choosing" }`: Picking which texts to replace, before running.
- `| { status: "cleaned"; cleaned: CleanedText; target: CleanTarget; saving: boolean };`: `saving` while the commit is being pushed.
- `export type SaveRecipe = (`: Pushes changes to one recipe, unless its `basis` fields changed elsewhere, and returns it as saved (the store's `updateRecipe`).
- `const basis: RecipeChanges = {`: The text the clean is made from: the save refuses if the recipe has changed since.
- `mutation.reset();`: The store writes the saved recipe to the collection, so the detail view shows it.
- `useEffect(`: Closing the detail view stops a clean that is still running.

## `src/widgets/recipe-detail/model/recipe-ai.ts`

- `import { useQuery } from "@tanstack/react-query";`: The AI features of the detail view that change what is shown, not the recipe: the rewrite on view (Sonnet, the AI clean prompt) and the amounts in the steps (Haiku). Both answers are kept on this device.
- `export function useShownTexts(`: The texts to show: the rewrite when it is on and ready, else the recipe's own.
- `export function useStepAmounts({`: The amounts to show in `steps`, once they are known; empty until then, or when off.
- `enabled: boolean;`: False while the shown texts are about to change (a rewrite on its way).

## `src/widgets/recipe-detail/model/recipe-edit.ts`

- `import { useMutation } from "@tanstack/react-query";`: Editing the recipe open in the detail view: started by the user, then either cancelled or saved to Recipe Keeper.
- `| { status: "editing"; fields: EditableRecipeFields; changed: boolean; saving: boolean };`: `saving` while the changes are being pushed; `changed` when the fields differ from the recipe's.
- `const [fields, setFields] = useState<EditableRecipeFields | null>(null);`: The fields as edited; `null` while not editing.
- `setFields(null);`: The store writes the saved recipe to the collection, so the detail view shows it.

## `src/widgets/recipe-detail/model/view-settings.ts`

- `import { useSyncExternalStore } from "react";`: How the detail view shows a recipe, per device: which texts, how the split divides the screen, and the AI features that change what is shown without changing the recipe.
- `export const TextsShownSchema = z.enum(["ingredients", "both", "directions"]);`: Ingredients and Directions on top of each other ("both"), or one of them at a time.
- `export const MIN_SPLIT = 0.15;`: The share of the height the Ingredients get when both are shown.
- `const rewriteOnView = storedValue(`: Rewrite the shown recipe with the AI clean prompt, without saving it.
- `const amountsInSteps = storedValue(`: Show ingredient amounts in the steps.

## `src/widgets/recipe-detail/ui/ActionMenu.tsx`

- `import { Ellipsis } from "lucide-react";`: The detail view's actions, behind one floating button so the recipe gets the whole screen. The menu stays mounted while closed, so every action's hotkey works without opening it.
- `{open && (`: The backdrop is a button, so Escape and a tap outside close the menu alike.
- `export function MenuGroup({ children }: { children: ReactNode }) {`: A group of menu items, divided from the next one by a line.
- `export function MenuItem({`: One action in the menu: full width, its hotkey at the right.

## `src/widgets/recipe-detail/ui/AiCleanPreview.tsx`

- `export function AiCleanPreview({`: The AI clean in the detail view, in place of the recipe: first which texts to replace, then what Claude made of them, next to the original. Discard closes it without saving; Commit saves the cleaned texts to Recipe Keeper.
- `<fieldset className="flex gap-1">`: Rendered while cleaning too, so the header does not reflow when the answer lands.
- `<HotkeyButton`: Rendered before the answer lands too, so the footer does not reflow.
- `function afterClean(`: The recipe as the commit would leave it: the cleaned texts the target replaces, the original ones otherwise.

## `src/widgets/recipe-detail/ui/CookingView.tsx`

- `import {`: The recipe for cooking from: Ingredients and Directions on top of each other with a draggable divider, or one at a time (switch with the menu or a sideways swipe). Each list scrolls on its own and keeps its place when the view changes. The title and facts open the Directions and scroll away with them; every action sits behind the menu button.
- `const SECTION_TINTS = [`: A pale background per sub-recipe, in order; they repeat after the last.
- `const SWIPE_DISTANCE = 60;`: A sideways swipe of at least this many pixels, mostly sideways, switches the shown text.
- `actions: ReactNode;`: The page's own actions on the recipe.
- `const [current, setCurrent] = useState<{`: The step being cooked, for the Directions it was picked in; other Directions (a rewrite arriving) have no current step.
- `aria-hidden`: Pointer only: dragging is the one way to resize.
- `<MenuItem hotkey="Escape" hotkeyEnabled={!menuOpen} onClick={onClose}>`: Escape closes the menu while it is open, and the recipe otherwise.
- `<section key={position} className={cn("-mx-3 rounded-xl px-3 py-1", sectionTint)}>`: Names can repeat, so the position is the key.
- `function StepText({`: The step's text, with each matched ingredient's amount right after its mention.
- `{recipe.preparationMinutes > 0 && recipe.cookingMinutes > 0 && (`: The total only adds information when both parts are set.
- `function sourceHref(source: RecipeText): URL | null {`: The source as a link target, when it is a web address. Recipe Keeper also stores plain text here, like a cookbook title.
- `function Extras({ recipe }: { recipe: Recipe }) {`: Notes, source and photos, after the steps: useful, but not while cooking.
- `function Photos({ recipe }: { recipe: Recipe }) {`: The main photo, then the extra ones, side by side; swipe or scroll sideways between them. A fixed aspect ratio, so nothing moves while photos load. Nothing without photos.
- `<ul`: Swiping the photos must not also switch the shown text.
- `function Stars({ rating }: { rating: Rating }) {`: Always five stars, so a change of rating does not move the facts after it.

## `src/widgets/recipe-detail/ui/RecipeDetail.tsx`

- `export function RecipeDetail({`: Full-screen detail of one recipe, over the page. `recipe` null means closed.
- `actions?: ReactNode;`: The page's actions on the recipe, in the menu. Hidden while AI clean or editing. An action that leaves the recipe open closes the menu with `useCloseRecipeMenu`.
- `anthropicApiKey: AnthropicApiKey | null;`: For the AI features; `null` makes them ask for a key in Settings.
- `courses: readonly CourseName[];`: The account's courses, to choose from when editing.
- `onSaveRecipe: SaveRecipe;`: Saves a committed AI clean or edit.
- `onOpenSettings: (() => void) | null;`: Null when the page has no Settings to open.
- `function DetailContent({`: The open recipe. Keyed by recipe, so an AI clean or edit does not carry over to the next one.
- `const courseChoices = [...new Set([...courses, ...recipe.courses])].toSorted((a, b) =>`: The recipe's own courses too, so one Recipe Keeper no longer has can still be removed.

## `src/widgets/recipe-detail/ui/RecipeEditor.tsx`

- `export function RecipeEditor({`: The recipe as a form in the detail view, in place of the recipe. Cancel closes it without saving; Save pushes the changed fields to Recipe Keeper.
- `courses: readonly CourseName[];`: The courses to choose from.
- `<HotkeyButton`: Not from a field: there Escape only leaves the field (see RecipeEditForm).
- `<HotkeyButton`: Mod+Enter, not Enter: Enter types a newline in the form.

## `src/widgets/recipe-detail/ui/menu-context.ts`

- `import { createContext, useContext } from "react";`: Lets the page's own actions in the detail view's menu close it, for an action that leaves the recipe open.

## `vite.config.ts`

- `const FUNCTIONS_ORIGIN = "http://localhost:8788";`: `moon run swiper:dev` serves the Pages Functions here (wrangler pages dev).
- `const FUNCTIONS_ROUTES = ["/health", "/image", "/rk"];`: Paths handled by a Pages Function (files in `functions/`), forwarded in dev.

## `vite.config.ts`

- `navigateFallbackDenylist: FUNCTIONS_ROUTES.map(`: Opening a Pages Functions address must reach the Function, not the precached `index.html`. Covers paths below it (`/rk/token`) and queries (`/image?url=`).
