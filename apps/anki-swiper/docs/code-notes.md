# Code notes

Why the code is the way it is, per file. Each note is anchored to the line of code it explains.

## `functions/health.ts`

- `export const onRequestGet: PagesFunction = () => new Response("ok");`: `GET /health`: confirms that Pages Functions are deployed and running.

## `src/app/main.tsx`

- `await router.load();`: Match the route before the first render, so the outline in `index.html` is replaced by the page, not by a blank frame.
- `void start();`: Not a top-level `await`: that makes the bundler split the main bundle into many chunks.

## `src/app/model/blocking-failure.ts`

- `import { useRouter, useRouterState } from "@tanstack/react-router";`: The root shows the full-screen state (`AnkiFailurePage`) for blocking failures (`isBlockingFailure`).
- `export function useBackgroundBlockingFailure(): { error: unknown; dismiss: () => void } | null {`: A blocking failure that did not reach an error boundary: a failed query or mutation, or a rejected promise nobody caught (e.g. from an event handler). Only counts on the page it happened on, so navigating away (e.g. to settings) dismisses it.

## `src/app/router.tsx`

- `defaultErrorComponent: ({ error, reset }) => <AnkiFailurePage error={error} onDismiss={reset} />,`: Errors thrown from loaders, `beforeLoad` and rendering (including suspense queries). Set as the default because routes do not fall back to a parent's `errorComponent`.

## `src/app/routes/__root.tsx`

- `beforeLoad: ({ location }) => {`: Nothing works without an address, so start in settings.

## `src/app/routes/index.tsx`

- `codeSplitGroupings: [],`: The page the app opens on: in the main bundle, so it does not wait for a second download.
- `const DeckIdParamSchema = z.preprocess(`: The router parses a numeric value as a number.
- `const ReviewSearchSchema = z.object({`: What to review instead of the default deck or mix: one deck, a saved mix, or a one-off set of decks taking turns, each of `turns` cards (in the order of `decks`).
- `function ReviewRoute() {`: The page sends the user to the deck switcher while nothing is picked and nothing is default.

## `src/features/collection-sync/model/collection-sync.ts`

- `import { useEffect, useSyncExternalStore } from "react";`: App sync: asks Anki to sync the collection with AnkiWeb in the background, when the deck list opens and when a review session ends. Nothing waits for it: requests made meanwhile wait on `busy` in the client. Its state is shown by `SyncIndicator`. Mid-session, the Anki server syncs by itself once answering pauses (`services/anki/addon/idle_sync.py` in the `infra` repository).
- `const SyncNoticeSchema = z.string().min(1).brand<"SyncNotice">();`: Text shown to the user about a failed sync.
- `const SyncTriggerSchema = z.enum(["deckListOpened", "sessionEnded", "userRequested"]);`: What asked for a sync: the deck list opened, a review session ended, or the user pressed the sync button.
- `const SyncResultSchema = z.enum(["synced", "notStarted", "failed"]);`: What `requestSync` did: synced, did not start one (one was already running, or Anki was busy), or started one that failed.
- `const SessionProgressSchema = z.enum(["reviewing", "finished"]);`: Whether a review session still has cards to show.
- `export async function requestSync(`: Starts a sync unless one is running: Anki runs one sync at a time. Never rejects: failures are shown by `SyncIndicator`.
- `if (rpcErrorType(error) === "busy") {`: `busy`: another sync (e.g. Anki's own) or collection operation is running; nothing failed.
- `if (!isBlockingFailure(error)) reportError(error);`: Anki unreachable or the key rejected: the user's setup, not a bug.
- `export function useSyncWhenSessionEnds(`: Syncs when a review session ends: when nothing is left to review (`finished`), and when the session's page closes. Depends on the address and key, not the connection object, which is new on every render.

## `src/pages/anki-failure/ui/AnkiFailurePage.tsx`

- `import { useQueryErrorResetBoundary } from "@tanstack/react-query";`: Full-screen state for failures no page can work around: Anki is unreachable, or it rejects the API key. Anything else that reaches an error boundary gets a generic version. Rendered by the app in place of the failed page, not routed to.
- `onDismiss: () => void;`: Clears the failure so the page behind it renders again (e.g. an error boundary's reset).
- `queryErrorResetBoundary.reset();`: Failed queries fetch again when they remount; loaders run again.

## `src/pages/decks/model/deck-overlap.ts`

- `import type { Deck } from "@/shared/api";`: Decks reviewed together must not contain each other: Anki includes a deck's subdecks in its queue, so a card would be in two of them.
- `export type Overlap = { relation: "inside" | "contains"; other: Deck };`: How `deck` relates to a selected deck it overlaps: inside it, or containing it.

## `src/pages/decks/model/deck-tree.ts`

- `import { z } from "zod";`: The deck tree as a flat list of rows in display order, built from the `::` in deck names.
- `const DEFAULT_DECK_ID = "1";`: Anki's built-in "Default" deck, which it hides while it is empty and has no subdecks.
- `export const DeckLabelSchema = z.string().min(1).brand<"DeckLabel">();`: The last segment of a deck's name, e.g. "Danish" for "Languages::Danish".
- `export const DeckDepthSchema = z.number().int().nonnegative().brand<"DeckDepth">();`: 0 for top-level decks.
- `(item.counts === null || item.counts.total === 0) &&`: `total` counts all its cards, due or not. No counts: Anki left it out of its due tree.
- `export function deckTreeRows(items: readonly DeckWithCounts[]): DeckRow[] {`: Parents come before their subdecks; siblings are sorted by name. Comparing whole names would not do: "A B" sorts between "A" and "A::B".

## `src/pages/decks/model/decks-collection.ts`

- `import { createCollection } from "@tanstack/react-db";`: Every deck with its due counts (including subdecks), fetched as one list: `decks.list`, then `decks.getCounts` for all decks in batches. The switcher refetches it whenever it opens.
- `export type DeckWithCounts = { deck: Deck; counts: DeckCounts | null };`: `counts` is `null` when Anki has no due-tree node for the deck (`notFound`).
- `if (!isBlockingFailure(error) && error instanceof Error) toast.error(error.message);`: Blocking failures get the root's full-screen state instead.
- `export function discardDecksCollection(): void {`: Drops the cached collection, so the next `decksCollection` call starts a fresh fetch. Used after a failed load: a query collection does not recover from its error state on its own.

## `src/pages/decks/ui/DecksPage.tsx`

- `const RowOffsetSchema = z.number().int().brand<"RowOffset">();`: Rows to move the active row by: negative is up.
- `type RowRef = { kind: "mix"; id: MixId } | { kind: "deck"; id: DeckId };`: A row in the switcher: a saved mix, or a deck.
- `const MIX_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const satisfies Hotkey[];`: The first nine mixes open with a digit.
- `export function DecksPage() {`: The deck switcher: saved mixes, then the deck tree, with due counts. Picking a deck or mix opens its review; the star makes it the default, which the app opens on launch on this device. The first deck picked becomes the default. Checking decks starts a selection, to study them together once or save them as a mix.
- `if (connection === null) throw new Error("No AnkiConnect address is set.");`: The root route sends the user to the settings before this page renders without an address.
- `const [, reload] = useReducer((attempt: number) => attempt + 1, 0);`: Bumped to render again after dropping a failed collection.
- `const [draft, setDraft] = useState<Draft | null>(null);`: The decks checked for a one-off session or a mix; `null` while none are.
- `const activeIndex = Math.max(`: The row Enter opens: the last one moved to, else the default, else the first.
- `useEffect(() => {`: Every time the switcher opens: fetch the counts again, since reviews (here or on the desktop) change them. A collection that failed does not recover on its own, so it is replaced instead; e.g. after the root's "Can't reach Anki" Retry renders this page again.
- `const { address, apiKey } = connection;`: Every time the switcher opens: sync with AnkiWeb in the background, then show the synced counts.
- `const turns =`: Decks deleted in Anki drop out, once the deck list is read.
- `<Button`: Escape clears the selection first.
- `<span`: Kept in the layout on deck rows too, so moving between rows does not shift it.
- `hotkey: Hotkey | null;`: The digit that opens it, for the first nine mixes.
- `const shown = hotkey ?? (active ? "Enter" : null);`: A digit for the first nine, and Enter while active. The others keep an invisible hint, so moving the active row does not shift the layout.
- `overlap: Overlap | null;`: A checked deck this one is inside or contains; it cannot be checked too.
- `selecting: boolean;`: Decks are being checked: picking one checks it instead of opening it.
- `return active ? (`: Only the active row answers Enter. The others keep an invisible hint, so moving the active row does not shift the layout.
- `function SelectButton({`: The checkbox that adds a deck to the selection. Disabled for a deck inside or containing a checked one. Only the active row answers Space.
- `function EditButton({`: The pencil that loads a mix into the selection, to change or delete it. Only the active row answers E.
- `function DefaultButton({`: The star: filled on the default deck or mix. Only the active row answers F; the others keep an invisible hint, so moving the active row does not shift the layout.

## `src/pages/decks/ui/SelectionBar.tsx`

- `import { Minus, Plus } from "lucide-react";`: The decks picked for a one-off session over several decks, or for a mix being made or edited: their names, how many cards each deck's turn lasts (and so its share of the cards), and what to do with them.
- `export type Draft = {`: `editing`: the saved mix being changed, if any. `naming`: the name field is open, to save the decks as a new mix.
- `const MAX_ROUND_DRAWN = 40;`: Above this many cards per round, the round is not drawn card by card.
- `export function SelectionBar({`: `activeDeckId`: the deck on the list's active row. If it is checked, its share answers the hotkeys.
- `const [name, setName] = useState<string>(editing?.name ?? "");`: The parent keys this bar by the mix being edited, so the field starts from its name.
- `autoFocus={naming && editing === null}`: Opened on purpose, to type the name. oxlint-disable-next-line jsx-a11y/no-autofocus
- `function TurnRow({`: A checked deck, and the −/+ for its cards per turn. On the active row, [ and ] press them.
- `share: number;`: Of the cards in a round.
- `<span className={cn("flex gap-0.5", !active && "invisible")} aria-hidden={!active}>`: Kept in the layout on the other rows, so moving between rows does not shift it.

## `src/pages/review/lib/card-document.ts`

- `import { z } from "zod";`: Turns the HTML from `cards.render` into documents for a sandboxed iframe: audio and type-in placeholders and Obsidian links stripped, images inlined from Anki's media folder, wrapped in `<body class="card">` so the note type's CSS applies.
- `const CardDocumentSchema = z.string().brand<"CardDocument">();`: A complete HTML document for an iframe's `srcdoc`.
- `const AUDIO_PLACEHOLDER = /\[anki:play:[qa]:\d+\]/gu;`: Anki's own patterns: `[anki:play:q:0]` (audio and TTS, `anki/sound.py`) and `[[type:Field]]` (type-in answers, `aqt/reviewer.py`). Neither is supported here.
- `const URL_SCHEME = /^[a-z][\d+.a-z-]*:/iu;`: `http:`, `data:` and the like are left to the browser.
- `const BASE_STYLE = [`: Mirrors the reviewer's defaults (no page margin), and keeps the content within the card's width so it wraps instead of being cut off: a note type's fixed `.card` width, wide images, tables and preformatted text. `body.card …` outranks the note type's own `.card` and `img` rules without `!important`.
- `function inertTemplate(html: CardHtml): HTMLTemplateElement {`: A `<template>` keeps the markup inert: images do not load and scripts do not run while the sources are rewritten.
- `function stripObsidianLinks(template: HTMLTemplateElement): void {`: Removes links to Obsidian (the review screen has its own button for them), and the elements that held only the link, e.g. the `<div class="edit_button">` around an Obsidian-to-Anki pill.
- `function localMediaName(image: HTMLImageElement): MediaFilename | null {`: The media file an `<img src>` names, or `null` for a URL the browser can load itself.
- `const src = image.getAttribute("src");`: `getAttribute` decodes HTML entities but, unlike `image.src`, does not resolve the URL.
- `async function fetchImage(client: AnkiClient, filename: MediaFilename): Promise<DataUrl | null> {`: The image as a data URL, or `null` if Anki does not have it (the image shows as broken). Names pasted from the web can be percent-encoded in the field: those are retried decoded.
- `const mobile = window.matchMedia("(pointer: coarse)").matches;`: Note types style phones with `.mobile .card`, as Anki's mobile apps set `mobile` on the root element.
- `export async function cardDocuments(`: Both sides of the card, ready to show. Images both sides use are fetched once.

## `src/pages/review/lib/obsidian-link.ts`

- `import { z } from "zod";`: Finds the Obsidian note a card links to, so the review screen can open it.
- `const ObsidianUrlSchema = z`: An `obsidian://` URI, e.g. `obsidian://open?vault=Notes&file=Topic`.
- `const OBSIDIAN_URL_IN_TEXT = /obsidian:\/\/[^\s"'<>]+/iu;`: A bare URI in the text ends at whitespace, a quote or a tag.
- `export function obsidianUrlIn(html: CardHtml): ObsidianUrl | null {`: The first Obsidian link in the card's HTML: a link's `href`, else a URI written out in the text. `null` if there is none.
- `const template = document.createElement("template");`: A `<template>` keeps the markup inert while it is searched.

## `src/pages/review/lib/short-name.ts`

- `export function shortName(name: DeckName): string {`: The last part of a deck's name, e.g. "Danish" for "Languages::Danish".

## `src/pages/review/model/deck-stats.ts`

- `import { useQueries, useQuery, type QueryClient } from "@tanstack/react-query";`: A deck's numbers for the new:review mix, including its subdecks: the new-card backlog, the cards introduced and added in the last 14 days, and the recent answers on review cards. Read again every minute while the review page is open.
- `const AGAIN_RATE_ANSWERS = 200;`: The again rate is the share of Again among this many of the latest answers on review cards in the window.
- `type ReviewAnswer = { at: EpochMs; again: boolean };`: An answer on a review card (not a learning or relearning step).
- `type ReviewHistory = { answers: readonly ReviewAnswer[]; readUpTo: EpochMs };`: The answers on review cards in the window, oldest first. `readUpTo`: the newest review log entry read so far, of any kind; the next read continues after it.
- `function answeredAt(record: ReviewRecord): EpochMs {`: Review log IDs are answer times in ms since the epoch.
- `async function readHistory(`: Reads only the log entries added since the last read, so a minute's refresh stays small. Answers undone in Anki stay counted until they leave the window.
- `async function deckCounter(`: Counts the cards in the deck and its subdecks that match a search.
- `export function againRate(stats: DeckStats): Share | null {`: The share of Again among the latest `AGAIN_RATE_ANSWERS` answers on review cards, or `null` without any.
- `export function againRateSample(stats: DeckStats): AnswerCount {`: The number of answers the again rate is computed from.
- `export function againTrend(stats: DeckStats): readonly (Share | null)[] {`: The again rate at the end of each of the last `WINDOW_DAYS` days, oldest first, ending now. `null` for a day without answers. Earlier days have fewer answers in the window to draw on.
- `async function loadWaitTrend(`: The new-card wait at the start of each of the last `WINDOW_DAYS` days, oldest first, rebuilt from when cards were added and introduced. `null` where none were introduced in the window before. Assumes new cards were not suspended, buried, deleted or reset since; the read is about 3 searches per day shown, so it runs at most hourly. One day at a time: AnkiConnect accepts one connection per poll, so ~40 parallel searches overflow its listen queue and Fly answers the dropped ones with 502.
- `for (let since = WINDOW_DAYS; since >= 1; since -= 1) {`: `introduced:n` and `added:n`: in the last n Anki days, today included.
- `const [stillNew, introducedNotAdded, introduced] = await Promise.all([`: New then: still new now, or introduced since, and not added since. oxlint-disable-next-line no-await-in-loop
- ``count(`introduced:${since + WINDOW_DAYS} -introduced:${since}`),``: Introduced in the window before.
- `export function useDecksStats(`: Each deck's stats, in the order of `deckIds`. `enabled`: off until the first card shows, because AnkiConnect accepts one connection per poll and the searches would delay the card.
- `export function useDeckNames(connection: AnkiConnection) {`: Every deck's full name, e.g. "Languages::Danish", by ID.

## `src/pages/review/model/review-mix.ts`

- `import { z } from "zod";`: How a review session divides its answers between new cards and review cards. Anki still orders the cards within each category and schedules every answer; this only decides which category the next card comes from. The target new:review ratio follows the projected wait for new cards (Little's law: the backlog divided by the cards introduced per day). At the goal it is the ratio that keeps the backlog level (cards added per review answer); it rises linearly to 2:1 at twice the goal.
- `export const WINDOW_DAYS = 14;`: The trailing window for the introduction, add and review rates.
- `export const CategorySchema = z.enum(["new", "review"]);`: The categories the ratio divides answers between. Learning cards are in neither: Anki shows them first whenever they are due.
- `export const MixRatioSchema = z.number().nonnegative().brand<"MixRatio">();`: New-card answers per review-card answer, e.g. 2 for 2:1.
- `export const MAX_RATIO = MixRatioSchema.parse(2);`: The most new cards per review the target goes up to.
- `const MAX_STEP_SHARE = 0.1;`: How much the ratio the session uses may change per answer, as a share of its value. Ratios below `SMALLEST_STEP_BASE` change by the share of that instead, so a ratio of 0 can grow.
- `export const WaitDaysSchema = z.number().nonnegative().brand<"WaitDays">();`: Days, possibly fractional.
- `export const ShareSchema = z.number().min(0).max(1).brand<"Share">();`: A share from 0 to 1.
- `export type MixInputs = {`: What the ratio is computed from, over the last `WINDOW_DAYS`.
- `backlog: CardCount;`: New cards not suspended or buried.
- `introduced: CardCount;`: Cards answered for the first time.
- `reviewAnswers: AnswerCount;`: Answers on review cards (not learning or relearning steps).
- `export function projectedWait({ backlog, introduced }: MixInputs): WaitDays | null {`: The average number of days a new card waits before it is first shown, if introductions go on at the window's rate. `null` when cards are waiting but none were introduced: the wait has no bound.
- `function levelRatio({ added, reviewAnswers }: MixInputs): MixRatio {`: The ratio that keeps the backlog level: cards added per review answer.
- `export function targetRatio(inputs: MixInputs, targets: DeckTargets): MixRatio {`: The level ratio while the wait is at or below the goal, rising linearly to `MAX_RATIO` at twice the goal.
- `export function stepRatio(current: MixRatio, target: MixRatio): MixRatio {`: `current` moved toward `target`, by at most `MAX_STEP_SHARE` of it.
- `export type SessionTally = { new: AnswerCount; review: AnswerCount; lastAnswerAt: EpochMs | null };`: Answers on new and review cards in the current session. `lastAnswerAt`: `null` before the first.
- `export function nextCategory(tally: SessionTally, ratio: MixRatio): Category {`: New when the session has had fewer new cards than the ratio asks for by the next answer, rounded to the nearest card; otherwise review. Following this from the first answer keeps the session at the ratio throughout, so a session stopped early is still in proportion.
- `export type AgainBand = "below" | "within" | "above";`: Where the again rate is relative to the acceptable range.

## `src/pages/review/model/review-session.ts`

- `import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";`: The review loop for one deck, or several taking turns. Desktop Anki orders the cards and decides the intervals; this asks it (`getQueue`, `predict`) and reports the user's choice. The session only decides which deck the next card comes from, and whether it is a new card or a review (see `review-mix.ts`). It steers Anki to the category by setting the deck preset's `newMix` to put it first. `getQueue` reads only the deck selected in Anki, and selecting one navigates Anki, so the session reads one deck at a time: it moves on to the next deck after the deck's cards per turn, or when the deck has nothing due, once Anki has saved every action on the current one.
- `export type ReviewAction = { kind: "answer"; rating: Rating } | { kind: "suspend" };`: What the user can do with the card on screen. Buttons, hotkeys and swipes all go through `act`.
- `obsidianUrl: ObsidianUrl | null;`: The Obsidian note the question links to, if any.
- `first: Category | null;`: The category Anki must put first for the card to be at the front of its queue, or `null` when it is there either way.
- `export type ReviewStep = { counts: QueueCounts; card: ReviewCard | null };`: The decks' counts and the card to show next, or `null` when nothing is due now.
- `export type SessionPlan = { turns: readonly Turn[] };`: The decks a session reviews, in turn order, and how many cards each deck's turn lasts. One deck for a plain session.
- `const DeckTurnSchema = z.number().int().nonnegative().brand<"DeckTurn">();`: An index into `SessionPlan.deckIds`.
- `type Rotation = { turn: DeckTurn; inTurn: CardCountInTurn };`: Whose turn it is, and how many cards were acted on in it.
- `const FailureNoticeSchema = z.string().min(1).brand<"FailureNotice">();`: Text shown to the user about a failure.
- `const QUEUE_DEPTH = FetchLimitSchema.parse(50);`: How many of the cards Anki shows next each read lists. Enough to usually list both categories when `newMix` puts the other one first.
- `const PREPARE_DEPTH = 3;`: How many of the cards that may be shown next are rendered and predicted ahead, so the next card shows as soon as the current one is answered: of the category shown, and of the other one, for when the session switches.
- `const SESSION_IDLE_TIMEOUT = DurationMsSchema.parse(30 * 60_000);`: A session ends after this long without answers: the next answer starts a new tally.
- `const MIX_FOR: Record<Category, NewMix> = { new: "beforeReviews", review: "afterReviews" };`: Where `newMix` puts each category: first. Intraday learning cards due now still come before both; interday learning cards are mixed with reviews, so they come first only with reviews.
- `const SESSION_PRESET_SETTINGS = {`: Set in the deck's preset when a session starts: no daily limit on new cards, so the ratio is the only limit, and new cards in random order. The order stays the same through the day, also when `newMix` changes.
- `const SESSION_UNDO_LABELS: ReadonlySet<UndoLabel> = new Set([`: Anki's undo step names (in English) for a preset change, and for selecting another deck, which the session does when it moves on to the next deck.
- `const MAX_UNDO_STEPS = 10;`: The most preset changes and deck selections undone along with one action.
- `export type MixTarget = { ratio: MixRatio; targets: DeckTargets };`: What a mix target is computed from, and the target.
- `const UNDO_DEPTH = 10;`: How many of the cards acted on are kept, so undo can show them again straight away.
- `type LinedUpCard = QueuedCard & { first: Category | null };`: A card that may be shown next, with the category Anki must put first for it to be at the front of its queue (see `ReviewCard.first`).
- `type ListedCards = { cards: readonly QueuedCard[]; fetchedFrom: EpochMs };`: Cards in Anki's order. `fetchedFrom`: when the read that listed them started; actions finished before then are reflected in it.
- `type QueueSnapshot = {`: The latest queue read, with what Anki shows with each category first. Either way, Anki shows the intraday learning cards due now first. Then, with reviews first: the reviews and interday learning cards, mixed in an order that does not depend on `newMix`, then the new cards. With new cards first: the new cards, then the rest. A category's cards come from the latest read that listed any, since the other category may fill the read.
- `listed: ListedCards;`: Everything the latest read listed, in Anki's current order.
- `intraday: ListedCards;`: The intraday learning cards due now: those a read with new cards first listed before them, and still at the front. Only a read with new cards first tells them from interday learning cards at the front of the reviews, so one that came due since is missed until the next.
- `review: ListedCards;`: The learning and review cards, in Anki's order.
- `steered: boolean;`: Whether the session steers the category (false for a filtered deck, which has no preset).
- `type Steering = { presetOf: Map<DeckId, PresetId | null>; first: Map<PresetId, Category> };`: The presets the session steers: each started deck's preset (`null` for a filtered deck), and the category each preset's last `newMix` change put first. Keyed by preset, since decks can share one. A preset missing from `first` is unknown, e.g. after an undo, which may have set it back.
- `type Selection = { deckId: DeckId | null };`: The deck the session last selected in Anki, or `null` when unknown.
- `async function loadQueue(`: `getQueue` reads whichever deck is selected in Anki, and the desktop may select another one at any time, so this selects ours before every read. `previous`: the deck's last snapshot in the session. A deck's first read is `startDeck`.
- `if (isRpcError(error, "notFound") && readSettings().defaultDeckId === deckId) {`: The default deck was deleted in Anki: forget it, so the page sends the user to the decks.
- `async function startDeck(`: Sets the deck's preset up for the session, then reads the queue with each category first, so both have cards ready from the start. The category the first card comes from is read first, and `showFirstCard` shows that card before the other category is read. Each preset change is a step on Anki's undo stack.
- `const firstCategory = firstFor(steering, deckId) === first ? first : null;`: The category this read put first, if `newMix` did not change while it ran.
- `const categoryCards = (category: Category): ListedCards => {`: A category this read did not reach keeps the cards an earlier read listed.
- `async function steerTo(`: Sets `newMix` in the deck's preset so Anki puts `category` first, unless it already does.
- `function inOwnCategory(queued: QueuedCard): LinedUpCard {`: A new or review card is at the front of Anki's queue with its own category first.
- `function lineUp(`: The cards that may be shown next, in order, and the other category's next cards.
- `if (category === null || !snapshot.steered) return { lineup: inAnkiOrder, alternate: [] };`: Before the first decision, and in a filtered deck: Anki's order.
- `const withFirst = (shown: Category): readonly LinedUpCard[] =>`: What Anki shows with the category first.
- `const hasCards = (shown: Category) =>`: Whether the category has cards left besides intraday learning cards.
- `if (hasCards(category)) {`: A category with no cards left falls back to the other.
- `class QueueChangedError extends Error {`: Anki answers only the card at the front of its queue, and the order can change while a card is on screen: a sync rebuilds the queue (the Anki server syncs 30 s after the last answer), and learning cards come due. Answering any other card fails with Anki's `not at top of queue`, which AnkiConnect reports as `internalError`.
- `if (card.first !== null) await steerTo(client, steering, card.deckId, card.first);`: Puts the card's category first, so it is at the front of the queue. Predictions made before the change stay valid.
- `if (selection.deckId !== card.deckId) {`: Reads the queue without selecting the deck first when it is still selected: `selectDeck` navigates Anki, which makes the card's `stateToken` stale. Usually the deck was selected for the read that listed the card. A card from another deck (one that undo showed again after the session moved on) needs its deck selected; `answerCard` then predicts again if the token went stale.
- `async function undoAction(client: AnkiClient): Promise<UndoResult> {`: Undoes the top of Anki's undo stack, and keeps going while what it undid was a preset change or a deck selection: those the session made after the action being undone are above it on the stack. Undoing them also puts `newMix` back to what it was when the action's card was shown. One made on the desktop is undone too.
- `const result = await client.undo();`: Each undo needs the previous one's result; there is nothing to parallelize. oxlint-disable-next-line no-await-in-loop
- `function throwIfBlocking(error: Error): boolean {`: Blocking failures go to the app's full-screen state; the page shows the rest. Typed for `Error`, so the query and mutations below report their errors as `Error`.
- `type ActedCards = ReadonlyMap<CardId, EpochMs | null>;`: Cards acted on in the app, with when the action finished (`null` while it runs). A card is left out of a queue snapshot read before its action finished: Anki may not have moved on from it yet.
- `type ActedEntry = { card: ReviewCard; saved: Promise<boolean>; counted: Category | null };`: A card acted on in the app. `saved`: whether Anki saved the action. `counted`: the category the answer counted for in the session's tally, if any.
- `type RestoredCard = { card: ReviewCard; undoneAt: EpochMs | null };`: A card put back by an undo or a failed action, with when the undo finished (`null` while it runs) or the action failed. It is shown ahead of the queue until a queue read that started after then.
- `function countedCategory(card: ReviewCard, action: ReviewAction): Category | null {`: The category an action counts for in the session's tally: answers on new and review cards.
- `type DeckBalance = { tally: SessionTally; limited: MixTarget | null; category: Category | null };`: A deck's new:review state in the session: its answers on new and review cards, the ratio it uses (see `limited` below), and the category its next card comes from (`null` before the first decision).
- `function lastAnswerIn(balances: Balances): EpochMs | null {`: The latest answer in any deck, or `null` before the first.
- `function nextTurn(`: The next turn after `turn` whose deck is not in `skipped`, going round; `null` if every deck is.
- `export type ReviewDebugState = {`: What the review loop is doing, for the debug pane.
- `export function useReviewSession({`: `mixTargets`: each deck's new:review ratio to aim for, or `null` while unknown (then the deck's cards come in Anki's order). `onFailure`: shows a failed action or undo to the user.
- `const snapshots = useRef<Map<DeckId, QueueSnapshot>>(new Map());`: Each deck's latest queue read in this session, so a deck the session comes back to is not set up again.
- `const ratioOf = (deckId: DeckId): MixRatio | null => {`: The ratio a deck uses: it follows the target by at most 10% per answer, so it stays smooth while the stats behind the target are read again. Edited targets apply at once.
- `const uncount = (deckId: DeckId, counted: Category): void => {`: Takes an answer out of a deck's tally, e.g. when it failed or was undone.
- `const [rotation, setRotation] = useState<Rotation>(FIRST_TURN);`: Whose turn it is. The session reads the turn's deck once nothing is being saved on the deck read before (`loaded`).
- `const turnLength = turns[rotation.turn]?.cardsPerTurn ?? null;`: Read when a card is acted on, so a change to the plan applies to the turn under way.
- `const [finished, setFinished] = useState<ReadonlySet<DeckId>>(NO_DECKS);`: Decks found with nothing due since the last turn ended; turns skip them. Each turn's end clears it, so learning cards that come due later in a skipped deck are not missed.
- `const [finishedCounts, setFinishedCounts] = useState<ReadonlyMap<DeckId, QueueCounts>>(new Map());`: The counts of the decks in `finished`, as of when they were found empty.
- `const lastAnswerAt = lastAnswerIn(balances);`: A new session after 30 minutes without answers.
- `const [undoable, setUndoable] = useState<readonly ActedEntry[]>([]);`: The latest answers and suspends made in the app on this visit and not undone yet, oldest first. Undo is offered only while there are some, though Anki undoes whatever is on top of its own undo stack.
- `const [restored, setRestored] = useState<readonly RestoredCard[]>([]);`: Most recently undone first.
- `const queue = useQuery({`: Read again after every action, and when the app regains focus: Anki's order may have changed meanwhile (e.g. the server synced). Not kept after the page unmounts, so a later visit starts fresh.
- `const startLoaded = (): Promise<QueueSnapshot> => {`: Decides the deck's first category once, before the first read, so the card shown first is not replaced when the second read or the stats arrive. Reviews come first while the ratio is unknown, as it is for the session's first card: the stats load after it. Later cards make up for it.
- `started.current = Promise.allSettled([starting]);`: Actions and undo wait for this. The first card can be answered while the deck is still being set up, and both change the preset.
- `const moving = turnDeck !== loaded;`: The loaded deck's turn is over, and the session waits to read the next deck.
- `const snapshot = queue.isError ? null : (queue.data ?? null);`: After a failed read (e.g. following an answer, while Anki is `busy`) the last snapshot is still in `queue.data`, but its cards may already be answered: they are not offered again.
- `const prepared = useQueries({`: The cards that may come next are rendered and predicted ahead. A card's entry is dropped once it is acted on, since its intervals change.
- `const ahead: readonly (ReviewCard | null)[] = [`: Restored cards first, then the lineup; `null` for a card not prepared yet.
- `const next = card === null ? null : (ahead[1] ?? null);`: The card after it, once prepared, so the page can load it out of sight.
- `const [shown, setShown] = useState<{ cardId: CardId | null; at: EpochMs }>(() => ({`: When the card on screen was shown. Every card shown gets a new time, also when the same card comes back (e.g. a learning card answered Again): it is off screen in between, while its answer is saved.
- `const finish = (cardId: CardId, failed: boolean): Promise<void> => {`: `failed`: the card is unchanged unless it changed in Anki meanwhile, so it keeps showing while it is prepared again.
- ``const scope = { id: `review ${connection.address}` };``: One scope: actions and undo reach Anki one at a time, in the order the user made them.
- `steering.current.first.clear();`: A preset change or deck selection may have timed out and still run.
- `const counted = countedCategory(target, reviewAction);`: Nothing in Anki to undo for it, and the answer does not count.
- `setRestored((current) => [`: Shown again until the next read decides whether it is still Anki's next card.
- `onSettled: (_result, error, { card: target }) => finish(target.cardId, error !== null),`: After a failure too: the card may have changed in Anki (e.g. answered on the desktop), and the next read decides whether it comes back.
- `const undo = useMutation({`: Runs after the action it undoes (same scope), and only if Anki saved that action.
- `steering.current.first.clear();`: The undo may have changed the presets, or the selected deck, back.
- `const { cardId, documents, obsidianUrl, predictions } = entry.card;`: Kept for when the queue lists the card again. The other prepared cards are kept too: if the undo changed one of them (e.g. it undid a desktop edit), answering it fails with `conflict` and the queue is read again.
- ``toast.success(label === "" ? "Undone in Anki." : `Undid ${label} in Anki.`);``: Named, since it may be a desktop edit made after the app's last action.
- `onSettled: (_result, _error, entry) => {`: After a failure too: an operation that timed out may still have run. The next read decides which card is shown.
- `const busy = pending || queue.isFetching || action.isPending || undo.isPending;`: Moves on to the turn's deck once Anki has saved everything on the loaded one: the next read selects the new deck, and an answer still being saved would then find the wrong queue in Anki.
- `const deckEmpty = !moving && snapshot !== null && ahead.length === 0 && !busy;`: The loaded deck has nothing due: the latest read is empty and reflects every action.
- `const done = deckEmpty && deckIds.every((deckId) => finished.has(deckId));`: Nothing due in any deck.
- `const currentDeck = card?.deckId ?? loaded;`: The deck of the card on screen, else the one being read.
- `debug,`: What the loop is doing, for the debug pane.
- `step: done ? { counts: doneCounts, card: null } : null,`: `null` while loading; `card` is `null` when nothing is due.
- `card,`: The card to act on, or `null` while loading, after a failed load, or when nothing is due.
- `next,`: The card Anki shows after `card`, if it is prepared. Not acted on; only for preloading.
- `previous: undoable.at(-1)?.card ?? null,`: The card undo would show again, if any. Not acted on; only kept loaded, so undo shows it straight away.
- `shownAt: shown.at,`: When the current card was shown. Changes with every card shown, also when the same card comes back.
- `deckId: currentDeck,`: The deck of the card on screen, else the deck being read.
- `tally: currentBalance.tally,`: That deck's answers on new and review cards in this session.
- `tallies: new Map(deckIds.map((deckId) => [deckId, balanceOf(deckId).tally])),`: Every deck's answers on new and review cards in this session.
- `ratios: new Map(deckIds.map((deckId) => [deckId, ratioOf(deckId)])),`: Every deck's new:review ratio, as `ratio`.
- `ratio: ratioOf(currentDeck),`: The new:review ratio that deck aims for now, or `null` while unknown.
- `error,`: A non-blocking failure while selecting the deck or loading a card.
- `act: (reviewAction: ReviewAction): void => {`: Answers or suspends the card on screen and shows the next one straight away; Anki is told in the background. `elapsedMs` is measured from when the card was shown. Ends the deck's turn after its cards per turn.
- `const now = epochNow();`: The timer may not have run while the phone slept.
- `undo: (): void => {`: Shows the last card acted on again straight away, and undoes the top of Anki's undo stack after any answers still being saved. The next queue read decides whether the card stays. The turns go on as they were.
- `retry: (): void => {`: Selects the deck again and loads the cards Anki shows next, rendering them afresh. Decks found empty are read again when their turn comes.

## `src/pages/review/ui/AnswerBar.tsx`

- `export function AnswerBar({`: The bottom bar: More (Again), the middle button, Less (Easy). The buttons show only icons, with their names for screen readers: a bean (More), a sprout (Good) and a tree (Less) for how far the card has grown, and an eye for show answer. The middle button shows the answer, then answers Good in the same place, so tapping it twice rates the card Good. More and Less are greyed out until the answer shows. Keys: D More, F show answer / Good, G Less; Anki's number keys also work. Hard has no button: `2` answers Hard. Whether the ratings show their intervals is a per-device setting. Always the same height, so the card does not jump. Without `predictions` (loading, nothing due) every button is disabled.
- `alternativeHotkeys={["3", "Space", "Enter"]}`: Like Anki: the key that showed the answer also answers Good.

## `src/pages/review/ui/CardActions.tsx`

- `export function CardActions({`: The row below the answer bar, filling the space down to the bottom of the screen: Undo on the left, Edit (opens the card's Obsidian note) in the middle, Suspend on the right. They show only icons, with their names for screen readers. All are always there, so the card does not jump; Edit is disabled when the question has no Obsidian link. Without a card (loading, nothing due) Suspend and Edit are disabled; Undo still undoes the last action.

## `src/pages/review/ui/CardView.tsx`

- `export function CardView({`: The card's face: question or answer, each in its own sandboxed iframe. Both are loaded up front, so showing the answer swaps them without a reload or a layout shift. The card stays hidden until the question has loaded, so it never shows as a blank card. Fills its parent; a swipe gesture can wrap it as is.
- `onReveal: () => void;`: Tapping the question shows the answer.
- `const ZOOMS: readonly Zoom[] = [1, 0.9, 0.8, 0.7, 0.6].map((zoom) => ZoomSchema.parse(zoom));`: Tried in order until the content fits the face. Below the last, the content scrolls.
- `function fitFace(face: HTMLElement | null, frame: HTMLIFrameElement | null): FaceSize | null {`: Scales the iframe's content down until it fits the face (in height, and in width for content that cannot wrap), and returns how tall the content then is, and whether it still overflows. `null` before the iframe has loaded. The zoom is on `body`, so `html` is measured in the face's own pixels. Reading and styling the content needs `allow-same-origin`; without `allow-scripts` the card still runs no code, so it cannot reach the app.
- `function traceFace(cardId: CardId, title: string, event: string, size: FaceSize | null): void {`: One side of the card. An iframe keeps its pointer events to itself, so a transparent layer covers it: it catches taps and lets a drag reach the swipe gesture around the card. The iframe is as tall as its content and scrolls in the face instead of inside itself, so the layer can cover all of it. Where the content is taller than the card, the layer lets the browser have vertical pans (native scrolling, with momentum) and only horizontal drags reach the swipe; otherwise it keeps every direction for the swipe.
- `onLoaded?: () => void;`: Called once the content has loaded and been fitted.
- `children: (className: string) => ReactNode;`: The layer over the iframe, given the classes that position it and set its touch handling.
- `const [loaded, setLoaded] = useState(false);`: Before the content loads, the iframe holds an empty `about:blank`, which can be measured too (e.g. by the resize observer) but must not show.
- `useEffect(() => {`: The content reflows when the card changes size (e.g. the phone is rotated).
- `<div className="relative flex min-h-full flex-col">`: At least as tall as the card, so a short card's own centring still works.
- `className={cn(`: A light iframe in a dark page gets an opaque white backdrop, which flashes before the content draws. Hidden until the content is fitted, so it does not jump either. `w-px min-w-full`: iOS Safari otherwise widens an iframe to its content's width.

## `src/pages/review/ui/DebugPane.tsx`

- `export function DebugPane({`: What the review loop is doing right now, and the log of what led there: requests to Anki, review steps, and each card face's loading and fitting. "Copy" puts both on the clipboard, to paste into a bug report.

## `src/pages/review/ui/MixOverview.tsx`

- `import { useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";`: The stats sheet's overview of a session over several decks: each deck's share of the cards (planned, and so far in this session), and its again rate and new-card wait against its targets as small gauges with their numbers. A deck's share can be changed here; picking a deck shows its stats in detail.
- `export type SheetDeck = {`: A deck in the session, as the stats sheet shows it. `null`s while reading.
- `const DECK_HOTKEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"] as const satisfies Hotkey[];`: The first nine decks open in detail with a digit.
- `const AGAIN_SCALE_MAX = 0.4;`: The again-rate gauge runs from 0 to this share.
- `const WAIT_SCALE_GOALS = 2;`: The wait gauge runs from 0 to this many times the goal: where the target ratio reaches its maximum.
- `function along(value: number, max: number): string {`: A share of a scale, as a CSS percentage, kept inside the scale.
- `export function MixOverview({`: `onTurnChange`: changes a deck's cards per turn. `savedTo`: the saved mix that keeps the change; `null` for a one-off session, which keeps it until the session ends.
- `const [activeId, setActiveId] = useState<DeckId | null>(null);`: The row whose share [ and ] change: the last one moved to, else the deck on screen.
- `share: number;`: Of the cards in a round.
- `hotkey: Hotkey | null;`: The digit that opens it in detail, for the first nine decks.
- `current: boolean;`: The deck of the card on screen.
- `function AgainGauge({ stats, targets }: { stats: DeckStats | null; targets: DeckTargets }) {`: The target band shaded, and a dot at the current rate: blue below the band, red above it. Followed by the rate.
- `function WaitGauge({ stats, targets }: { stats: DeckStats | null; targets: DeckTargets }) {`: Filled up to the wait, with a notch at the goal; amber past the goal, striped when no new cards were introduced lately (the wait has no end). Followed by the wait in days.

## `src/pages/review/ui/ReviewPage.tsx`

- `export type ReviewRequest = {`: What to review, from the address: one deck, a saved mix, or a one-off set of decks taking turns, each of `turns` cards (in the order of `decks`).
- `type PagePlan = SessionPlan & {`: The session's plan, and where it came from: where a change to the decks' turns is kept.
- `return { turns: [{ deckId, cardsPerTurn: DEFAULT_CARDS_PER_TURN }], source: { kind: "deck" } };`: A single deck has no turns to take.
- `function planFor(request: ReviewRequest, settings: AppSettings): PagePlan | null {`: The request, else the default mix or deck; `null` when there is nothing to review (e.g. the mix was deleted).
- `function activeLabel(`: What the user chose to study, not the deck of the card on screen (which may be a subdeck, or one of several decks). `null` until the deck names have loaded, which is after the first card.
- `export function ReviewPage({ request }: { request: ReviewRequest }) {`: Reviews what the request names, else the default mix or deck. Without either (e.g. the default deck was deleted in Anki), sends the user to pick one.
- `<Review`: Not keyed by the turns' lengths: changing one goes on with the session under way.
- `const [statsDeckId, setStatsDeckId] = useState<DeckId | null>(null);`: The deck the stats sheet shows in detail; `null` for the overview of a session over several decks.
- `const detailDeckId = several ? statsDeckId : (deckIds[0] ?? null);`: One deck has no overview: the sheet shows it in detail.
- `const syncing = useSyncStatus().state === "syncing";`: Also the background syncs (on opening the deck list, ending a session).
- `const syncThenReload = async (): Promise<void> => {`: The sync may change any card, so the cards are read again, as Reload did.
- `const { source } = plan;`: A saved mix keeps the change; a one-off session keeps it in the address, for this visit.
- `<div className="fixed inset-0 overflow-hidden overscroll-none">`: Fixed and without touch panning, so the page never scrolls or bounces under the card.
- `function showFailure(failure: FailureNotice, openLog: () => void): void {`: An error toast that opens the debug log when pressed anywhere.
- `className="text-left after:absolute after:inset-0 after:content-['']"`: Stretched over the whole toast, which sonner positions absolutely.
- `}`: Nothing to do without a card.
- `function CardSession({ card, session }: { card: ReviewCard; session: ReviewSession }) {`: One card on screen, from question to answer, with the next card loading out of sight behind it.
- `const [revealedAt, setRevealedAt] = useState<EpochMs | null>(null);`: Revealed for the card shown at this time, so every card shown starts on its question, also when Anki shows the same card twice in a row.
- `const stacked = new Map<CardId, ReviewCard>();`: Keyed by card, so the next card's iframes are already loaded and fitted when it becomes the current one, and the last card acted on is still loaded when undo shows it again. In card ID order, not by role: React then never moves a card's element when its role changes, which would reload its iframes.
- `function Placeholder({ session, plan }: { session: ReviewSession; plan: SessionPlan }) {`: The card area without a card: loading, a failed load, or nothing due.
- `const dueLater = step.counts.new + step.counts.learning + step.counts.review > 0;`: Learning cards due later than Anki's learn-ahead limit are counted but not shown yet.

## `src/pages/review/ui/StatsSheet.tsx`

- `const AGAIN_SCALE_MAX = 50;`: The again-rate scale runs from 0 to this percentage.
- `function position(value: number, max: number): string {`: A position on a scale from 0 to `max`, as a CSS percentage. Kept inside the scale.
- `export function StatsSheet({`: The session's stats. With several decks: an overview of them, where each deck's share of the cards can be changed, and each deck in detail. With one deck: that deck in detail. In detail: the deck's again rate and new-card wait against its targets, the ratio they lead to, and this session's mix. The targets can be edited there; each step applies at once. `detailDeckId`: the deck shown in detail, `null` for the overview. `onTurnChange`: `null` with one deck, which has no turns to take.
- `waitTrend: readonly (WaitDays | null)[] | null;`: The detailed deck's wait at the start of each recent day, oldest first; `null` while reading.
- `className="w-32"`: One width for both labels, so the header does not shift.
- `const scaleMax = Math.max(`: Wide enough for the goal, twice the goal (where the ratio reaches its maximum) and the wait, in whole weeks.
- `function Sparkline({`: A small line of recent values, oldest first, over the part of the target band it reaches. Scaled to the values' own range, so a slow drift is visible. Gaps where a value is `null`; a dot on the latest value. Same size while `values` is `null` (reading), so the row does not shift.
- `const span = Math.max(Math.max(...known) - bottom, 1e-9);`: A flat line sits in the middle.
- `const runs: string[] = [];`: Runs of consecutive values, drawn as separate lines.
- `function Stepper({`: −/+ buttons around a whole number. No hotkeys: the targets are rarely changed.

## `src/pages/review/ui/SwipeCard.tsx`

- `const DISTANCE_THRESHOLD = 110;`: Drag at least this far (px) or flick at least this fast (px/s) to act.
- `const LABEL_START = 20;`: Below this (px) no label shows, so a tap or a small wobble stays quiet.
- `function actionFor(axis: Axis | null, { offset, velocity }: PanInfo): ReviewAction | null {`: Left = Again, right = Good, up = suspend. Dragging locks to the first axis moved along and the card only moves along it, so only that axis counts (`null` if the drag never locked).
- `export function SwipeCard({`: Wraps the card in the swipe gesture. Off until the answer shows (`enabled`). A swipe calls `onAct`, the same path as the buttons; the card flies off and stays off screen until the next card replaces it. A drag short of the threshold springs back. `shownAt`: when the card was shown, `null` while it is kept out of sight. The card is back in place every time it is shown, also after it was swiped (e.g. undo shows it again).
- `const [swiped, setSwiped] = useState(false);`: Once swiped, the card is gone for good: it must not be dragged back while Anki answers.
- `useLayoutEffect(() => {`: Before paint, so the card never shows where it was swiped to. Also stops the exit.
- `const lockedAxis = useRef<Axis | null>(null);`: The axis the current drag is locked to. Read only in drag handlers, so not state.
- `function SwipeLabel({`: "Good · 4d" over the top of the card, fading in as the drag nears the threshold. Always rendered, so nothing reflows while dragging.

## `src/pages/settings/ui/SettingsPage.tsx`

- `apiKey: z`: An empty field means "no API key".
- `const [settings] = useState(readSettings);`: Read once: the fields are uncontrolled, so their defaults must not change after mount.
- `const canGoBack = settings.address !== null;`: Without an address there is nothing to go back to: every other page needs one.
- `void queryClient.invalidateQueries();`: Data loaded from the old connection is stale (and may be errors from a wrong address).
- `<HotkeyButton`: Enter in a field submits the form natively; the hotkey covers focus elsewhere.
- `<p role="alert" className="min-h-10 text-sm text-destructive">`: Reserves the lines so an error does not shift the layout.

## `src/shared/api/anki-client.ts`

- `import type { z } from "zod";`: AnkiConnect JSON-RPC v1 client: `POST <address>/api/v1` with an optional Bearer key. Every response is parsed with zod; every failure is thrown as an `AnkiConnectError`.
- `export type BatchItem<T> = { ok: true; value: T } | { ok: false; error: AnkiConnectError };`: One entry of a JSON-RPC batch: AnkiConnect answers each item on its own.
- `const REQUEST_TIMEOUT = DurationMsSchema.parse(20_000);`: A request that has not answered in this time counts as unreachable (e.g. a sleeping Mac on the tailnet can leave the connection hanging).
- `const MAX_BATCH_ITEMS = 100;`: AnkiConnect rejects batches above this size.
- `const MAX_PAGE_SIZE = PageSizeSchema.parse(1000);`: The largest page AnkiConnect returns from a paged read.
- `const POLL_FIRST_DELAY = DurationMsSchema.parse(100);`: The wait after the first poll, which is sent at once: navigate, preset changes and undo run before AnkiConnect reads its next request.
- `const SYNC_DEADLINE = DurationMsSchema.parse(600_000);`: A sync can take long, e.g. a full download of a large collection.
- `const BUSY_FIRST_DELAY = DurationMsSchema.parse(250);`: Waiting out `busy` (e.g. while a sync runs), with backoff.
- `throw new AnkiConnectError({ kind: "unreachable" });`: Network failure, timeout, or CORS rejection (indistinguishable in the browser).
- `type RpcOutcome = { ok: true } | { ok: false; error: unknown };`: What a call or batch item came back with, for the debug log.
- `function traceRpc(request: RpcCall, outcome: RpcOutcome, started: EpochMs): void {`: One debug log line per call: method, params, outcome and how long it took.
- `async function whileBusy<T>(attempt: () => Promise<T>): Promise<T> {`: AnkiConnect turns collection requests away with `busy` while a sync (or another collection lifecycle operation) runs, before running them. Retries `attempt` until it is not `busy`, so requests made during a sync wait for it. Throws `busy` after 2 minutes.
- `return await attempt();`: Each attempt waits for the previous one; there is nothing to parallelize. oxlint-disable-next-line no-await-in-loop
- oxlint-disable-next-line no-await-in-loop
- `function call<T>(`: One JSON-RPC call, waiting while Anki is `busy`. Throws `AnkiConnectError` on any failure.
- `async function callOnce<T>(`: One JSON-RPC call. Throws `AnkiConnectError` on any failure.
- `function batchRaw(connection: AnkiConnection, calls: RpcCall[]): Promise<RpcResponse[]> {`: Sends up to 100 calls in one HTTP request. The replies are matched to the calls by `id`. AnkiConnect runs batch items in no particular order and not transactionally, so only batch independent reads. Sent again while any item is `busy`. Throws only if the whole request fails.
- `if (single.success) {`: A batch-level error (e.g. too many items) is one object with `id: null`.
- `async function batch<T>(`: The same method called with many params, chunked into batches of 100 and run in parallel.
- `async function readAllPages<Page extends { nextCursor: PageCursor | null }>(`: Every page of a paged read, following `nextCursor`. A cursor only continues a read with the same params, so every page is asked for with the same `params` and `limit`.
- `const page: Page = await call(`: Each page needs the previous page's cursor; there is nothing to parallelize. oxlint-disable-next-line no-await-in-loop
- `function getOperation(connection: AnkiConnection, operationId: OperationId): Promise<Operation> {`: `operations.get` once.
- `async function waitForOperation<T>(`: Polls `operations.get` until the operation ends. Returns its result parsed with `schema`; throws the operation's error if it failed or was cancelled, and a `timeout` failure if it is still running after `deadline`.
- `await delay(wait);`: Each poll depends on the previous one finishing; there is nothing to parallelize. oxlint-disable-next-line no-await-in-loop
- oxlint-disable-next-line no-await-in-loop
- `async function startOperation<T>(`: Starts an operation-completing method and waits for it to finish.
- `function runOperation<T>(`: `startOperation`, started again while Anki is `busy` (also when the operation fails with `busy` before it ran).
- `function sameOutcome(a: Prediction, b: Prediction): boolean {`: Interval values in days may differ: Anki's load balancer spreads reviews over the days around the ideal interval, so they shift as other cards are answered.
- `function sameOutcomes(a: Predictions, b: Predictions): boolean {`: Whether two predictions for a card offer the same outcomes, up to the load balancer's choice of day. They differ once the card's scheduling state has changed.
- `export function createAnkiClient(connection: AnkiConnection) {`: A client bound to one connection. Every method throws `AnkiConnectError` on failure.
- `requestPermission: (): Promise<Permission> =>`: `access.requestPermission`: asks the user on the Mac to allow this origin, if it is not allowed yet. Its reply is readable even from a blocked origin, so it also tells a blocked origin apart from an unreachable Anki.
- `selectDeck: async (deck: DeckReference): Promise<void> => {`: `application.navigate` to the deck's overview, then waits for the operation. Selects the deck that `getQueue` reads from. Moves the desktop Anki window to the overview.
- `listDecks: (): Promise<Deck[]> => call(connection, "decks.list", {}, DeckSchema.array()),`: `decks.list`: all decks in name order, without counts.
- `getDeck: (deckId: DeckId): Promise<Deck> =>`: `decks.get`: one deck, with the preset it uses.
- `updatePreset: (presetId: PresetId, settings: Partial<PresetSettings>): Promise<DeckPreset> =>`: `deckPresets.update` with `settings`, then waits for the operation. Changes every deck that uses the preset, also on the desktop. It is a step on Anki's undo stack ("Deck Options"), unless nothing changed.
- `countCards: async (query: SearchQuery): Promise<CardCount> => {`: `cards.search`, counting the cards found. Reads 1000 IDs per request.
- `listReviews: async (deckId: DeckId, since: EpochMs): Promise<ReviewRecord[]> => {`: `reviews.list`: the answers in a deck and its subdecks since `since`, oldest first. Leaves out manual changes (e.g. set due date).
- `afterId: ReviewIdSchema.parse(String(since)),`: Review IDs are answer times in ms since the epoch.
- `getDeckCountsMany: (deckIds: DeckId[]): Promise<BatchItem<DeckCounts>[]> =>`: `decks.getCounts` for many decks in batches, including subdecks. One item per deck, in input order; a deck missing from Anki's due tree gives a `notFound` item.
- `getQueue: (fetchLimit?: FetchLimit): Promise<SchedulingQueue> =>`: `scheduling.getQueue` for the deck last selected with `selectDeck`.
- `predict,`: `scheduling.predict`: button labels and the `stateToken` needed to answer.
- `loadCard: async (cardId: CardId): Promise<LoadedCard> => {`: `cards.render` and `scheduling.predict` in one request.
- `answerCard: async (request: AnswerRequest): Promise<AnswerResult> => {`: `scheduling.answer` with the token from `predictions`. AnkiConnect answers `conflict` whenever the card's predicted outcomes differ from the token's: when the card changed (e.g. answered on the desktop), but also when the token expired (10 minutes), the scheduler day rolled over, Anki reopened the collection, an undo restored the card, or answers on other cards moved its load-balanced intervals. So a `conflict` is retried with a fresh token if the fresh prediction offers the same outcomes. Otherwise it is thrown, and the caller should load the queue again.
- `suspendCard: async (cardId: CardId): Promise<void> => {`: `cards.setSuspended` to suspend one card (already suspended is fine). Throws the per-item error (e.g. `notFound`). Undo it with `undo`.
- `getMedia: (filename: MediaFilename): Promise<MediaFile> =>`: `media.get`: a media file as base64.
- `undo: (): Promise<UndoResult> =>`: `collection.undo`, then waits for the operation. Undoes the top of Anki's native undo stack, which may be a desktop edit made after the app's last action. Fails with `invalidState` if there is nothing to undo, `editorConflict` if an editor is open.
- `sync: (): Promise<SyncResult> =>`: `collection.sync` with AnkiWeb, then waits for it (up to 10 minutes). Not retried on `busy`: then another sync or lifecycle operation is already running. Leaves media out, so Anki stays busy only for the collection sync; Anki's own syncs carry the media. While it runs, the other methods wait. A required full sync waits for the user to choose in Anki. Fails with `authenticationRequired` if Anki is not logged in to AnkiWeb.

## `src/shared/api/anki-error.ts`

- `import { z } from "zod";`: Every failure of an AnkiConnect call is an `AnkiConnectError`; `failure.kind` says why.
- `| { kind: "unreachable" }`: The request never got a readable response: no network, Mac asleep, Anki or `tailscale serve` not running, a timeout, or the app's origin missing from `webCorsOriginList`. The browser reports a blocked origin exactly like a dead host, so these cannot be told apart.
- `| { kind: "unauthorized" }`: HTTP 401: AnkiConnect has an `apiKey` and ours is missing or wrong.
- `| { kind: "http"; status: HttpStatus }`: Any other non-2xx HTTP status (e.g. 403, 404 for a wrong address path, 500).
- `| { kind: "rpc"; type: RpcErrorType; code: RpcErrorCode }`: A JSON-RPC error from AnkiConnect, or a failed/cancelled operation. Match on `type`.
- `| { kind: "invalidResponse" }`: The response did not match the expected shape (e.g. not AnkiConnect, or an old build).
- `| { kind: "timeout" };`: An operation did not finish within the polling deadline.
- `export function ankiFailureKind(error: unknown): AnkiFailureKind | null {`: The failure kind, or `null` if `error` is not an `AnkiConnectError`.
- `export function rpcErrorType(error: unknown): RpcErrorType | null {`: The JSON-RPC `data.type` if `error` is an AnkiConnect RPC error, else `null`.
- `export function isRpcError(error: unknown, type: KnownRpcErrorType): boolean {`: Whether `error` is an AnkiConnect RPC error of the given `data.type`.
- `export function isConnectionFailure(error: unknown): boolean {`: Whether the failure means "Can't reach Anki" (full-screen with Retry) rather than an error AnkiConnect reported (toast). `collectionUnavailable` (no profile open) is grouped with unreachable, since the fix is the same: open Anki on the Mac.
- `export function isBlockingFailure(error: unknown): boolean {`: Failures that stop every page: Anki is unreachable, or it rejects the API key. Pages let these throw; the app shows a full-screen state for them. Everything else is the page's to show.

## `src/shared/api/anki-schemas.ts`

- `import { z } from "zod";`: Zod schemas for the AnkiConnect JSON-RPC API v1, taken from its `api-v1.schema.json` (git.sr.ht/~foosoft/anki-connect). Only the methods this app calls are modelled. Response objects are not `strict`, so fields added by newer AnkiConnect builds do not break parsing.
- `// AnkiConnect sends every entity ID (card, deck, review, preset) as a decimal string.`: --- Primitives ---
- `const ENTITY_ID_PATTERN = /^[1-9]\d{0,18}$/u;`: AnkiConnect sends every entity ID (card, deck, review, preset) as a decimal string.
- `export const DeckNameSchema = z.string().min(1).brand<"DeckName">();`: Full `::`-separated deck path, e.g. "Languages::Danish".
- `export const KNOWN_RPC_ERROR_TYPES = [`: --- Errors ---
- `const UnknownRpcErrorTypeSchema = z.string().min(1).brand<"UnknownRpcErrorType">();`: A `data.type` this client does not know about (from a newer AnkiConnect build).
- `data: z`: Always present from this server, but optional in the schema. Without it, the type is derived from `code` by the client.
- `export const RpcIdSchema = z.number().int().nonnegative().brand<"RpcId">();`: --- JSON-RPC envelope ---
- `export const RpcResponseSchema = z.union([`: The error branch comes first: `result: z.unknown()` would also accept an object without it.
- `export const OperationIdSchema = z.string().min(1).brand<"OperationId">();`: --- Operations (`application.navigate`, `collection.undo`, `collection.sync`) ---
- `export const OperationSchema = z.discriminatedUnion("state", [`: `result` is validated per method by `waitForOperation`.
- `export const AckSchema = z.object({ changed: z.boolean() });`: `application.navigate`'s operation result.
- `export const UndoLabelSchema = z.string().brand<"UndoLabel">();`: Anki's native undo step name, e.g. "Answer Card".
- `export const UndoResultSchema = z.object({ label: UndoLabelSchema, changed: z.boolean() });`: `collection.undo`'s operation result.
- `export const SyncResultSchema = z.object({`: `collection.sync`'s operation result. `mediaComplete` is false when media was not synced.
- `export const DeckSchema = z.object({`: --- Decks ---
- `presetId: PresetIdSchema.nullable(),`: `null` for filtered decks.
- `export const DeckCountsSchema = z.object({`: Native due-tree counts (daily limits applied, as in Anki's deck list). `total` is the raw card count.
- `// Where the queue puts new cards: spread among the reviews, after them, or before them.`: --- Deck presets ---
- `export const NewMixSchema = z.enum(["mixed", "afterReviews", "beforeReviews"]);`: Where the queue puts new cards: spread among the reviews, after them, or before them. Intraday learning cards come first in all three.
- `export const NewPerDaySchema = z.number().int().nonnegative().brand<"NewPerDay">();`: The daily limit on new cards.
- `export const PresetSettingsSchema = z.object({`: The preset settings this app reads and writes. The preset has many more; they are left out of parsing and are kept as they are by an update.
- ``// Anki search syntax, e.g. `did:1 is:new`.``: --- Search and review history ---
- `export const SearchQuerySchema = z.string().min(1).brand<"SearchQuery">();`: Anki search syntax, e.g. `did:1 is:new`.
- `export const PageCursorSchema = z.string().min(1).brand<"PageCursor">();`: Continues a paged read. Valid for 10 minutes.
- `export const ReviewKindSchema = z.enum([`: What a review log entry records: a learning step of a new card, a review, a relearning step, an answer in a filtered deck, or a manual change (`manual`, `rescheduled`).
- `export const QueueKindSchema = z.enum(["new", "learning", "review"]);`: --- Scheduling ---
- `export const SchedulingQueueSchema = z.object({`: The selected deck's queue in Anki's native order. `cards` is empty when nothing is due now (the counts can still be non-zero, e.g. learning cards due later than the learn-ahead limit).
- `export const RatingSchema = z.enum(["again", "hard", "good", "easy"]);`: A string enum on the wire, not 1-4.
- `export const StateTokenSchema = z.string().min(1).brand<"StateToken">();`: Opaque token from `scheduling.predict`; valid for at most 600 s and until the card changes.
- `export const IntervalLabelSchema = z.string().brand<"IntervalLabel">();`: Anki's native button text, e.g. "<1m", "10m", "4d", "1.2mo".
- `interval: z.object({ value: IntervalValueSchema, unit: z.enum(["seconds", "days"]) }).nullable(),`: Days for review states, seconds for (re)learning; `null` for other native kinds.
- `export const PredictionsSchema = z.object({`: `answers` is always again, hard, good, easy, in that order.
- `export const ElapsedMsSchema = z.number().int().nonnegative().brand<"ElapsedMs">();`: Milliseconds the user spent on the card, measured on the phone.
- `export const SchedulingStateSchema = z.object({`: The card's scheduling state after an answer.
- `export const ReviewRecordSchema = z.object({`: One review log entry. `id` is when it was answered, in ms since the epoch. `rating` is `null` for manual changes.
- ``// `cards.setSuspended` result: one item per requested ID, each a result or a per-item error``: --- Cards ---
- `export const CardSuspensionResultSchema = z.object({`: `cards.setSuspended` result: one item per requested ID, each a result or a per-item error (e.g. `notFound`); the RPC itself succeeds.
- `export const CardHtmlSchema = z.string().brand<"CardHtml">();`: Rendered card HTML. Both sides already start with `<style>{css}</style>`; the answer includes the expanded `{{FrontSide}}`.
- ``// A media folder basename: no `/`, `\`, NUL, and not `.` or `..`.``: --- Media ---
- `export const MediaFilenameSchema = z`: A media folder basename: no `/`, `\`, NUL, and not `.` or `..`.
- `export const MediaFileSchema = z.object({ filename: MediaFilenameSchema, data: Base64DataSchema });`: `filename` is the server's normalised name. No MIME type: infer it from the extension.
- `export const PermissionSchema = z.object({`: --- Access ---

## `src/shared/api/query-client.ts`

- `export const queryClient = new QueryClient();`: The app's single TanStack Query client. TanStack DB query collections use it too.

## `src/shared/api/settings.ts`

- `import { useSyncExternalStore } from "react";`: User settings, kept in localStorage, so each device has its own: the AnkiConnect address, an optional API key, the deck or mix the app opens on launch, the saved mixes, whether the answer buttons show their intervals, and each deck's targets.
- `export const AnkiAddressSchema = z`: The base URL AnkiConnect is reachable at, e.g. `https://mac.tailnet.ts.net`. The client appends `/api/v1`. Trailing slashes are dropped.
- `export const ApiKeySchema = z.string().min(1).brand<"ApiKey">();`: AnkiConnect's `apiKey` config value, sent as `Authorization: Bearer <key>`.
- `export const AnkiConnectionSchema = z.object({`: What the client needs to reach AnkiConnect.
- `export const ShowDurationsSchema = z.boolean().brand<"ShowDurations">();`: Whether the answer buttons show the interval each answer would schedule.
- `export const GoalDaysSchema = z.number().int().min(1).max(365).brand<"GoalDays">();`: The average number of days a new card waits before it is first shown.
- `export const PercentSchema = z.number().int().min(0).max(100).brand<"Percent">();`: A share of answers in whole percent.
- `export const DeckTargetsSchema = z`: What a deck's review mix aims for: the new-card wait goal, and the range of again rates on review cards that is acceptable.
- `export const CardsPerTurnSchema = z.number().int().min(1).max(50).brand<"CardsPerTurn">();`: In a session over several decks: how many cards in a row come from one deck before the session moves on to the next. Across the decks, these set each deck's share of the cards.
- `export function stepCardsPerTurn(cardsPerTurn: CardsPerTurn, step: "fewer" | "more"): CardsPerTurn {`: `cardsPerTurn` one step up or down, kept within its bounds.
- `export const TurnSchema = z.object({ deckId: DeckIdSchema, cardsPerTurn: CardsPerTurnSchema });`: A deck in a session over several decks, and how many cards each of its turns lasts.
- `const LegacyMixSchema = z.looseObject({`: Mixes saved before each deck had its own turn length: `deckIds` with one `every` for all.
- `export const MixSchema = z.preprocess(`: A saved set of decks reviewed together, taking turns in order. None of its decks contains another: Anki includes a deck's subdecks in its queue, so a card would be in two.
- `address: AnkiAddressSchema.nullable(),`: `null` until the user has entered one.
- `defaultDeckId: DeckIdSchema.nullable().default(null),`: The deck the app opens on launch. `null` until one is set; the first deck picked becomes the default. At most one of it and `defaultMixId` is set.
- `defaultMixId: MixIdSchema.nullable().default(null),`: The mix the app opens on launch, if any.
- `deckTargets: z.partialRecord(DeckIdSchema, DeckTargetsSchema).default({}),`: Decks without an entry use `DEFAULT_DECK_TARGETS`.
- `export const readSettings: () => Settings = storedSettings.read;`: Returns the same object until the settings change, so it is a stable snapshot.
- `export const subscribeSettings = storedSettings.subscribe;`: Fires on changes in this tab and in other tabs.
- `export function makeDefaultDeck(deckId: DeckId): void {`: The deck or mix the app opens on launch.
- `export function saveMix(mix: Mix): void {`: Adds the mix, or replaces the saved one with its ID.
- `export function connectionFrom(settings: Settings): AnkiConnection | null {`: The connection from the settings, or `null` if no address is set.

## `src/shared/lib/debug-log.ts`

- `import { reportBreadcrumb } from "./error-reporting";`: An in-memory log of what the app did (requests to Anki, review steps, card rendering), for the debug pane. Kept for the life of the page; a reload starts it empty.
- `const DebugTopicSchema = z.enum(["rpc", "review", "card", "sync"]);`: Where an entry comes from: a request to Anki, the review loop, a card's rendering, or a collection sync.
- `const MAX_ENTRIES = 500;`: Older entries are dropped.
- `export function debugLog(topic: DebugTopic, message: DebugMessage): void {`: Safe to call while rendering: subscribers hear about it after the current task. Also kept as a breadcrumb for error reports (`error-reporting.ts`).
- `export function formatDebugEntry(entry: DebugEntry): DebugLine {`: The entry as one line, e.g. "10:42:01.123 rpc cards.render ok 84ms".

## `src/shared/lib/error-reporting.ts`

- `import type { SentryClient } from "./sentry-client";`: Error reports to Sentry (project `anki-swiper` in org `martin-bernstorff`). Only production builds report. Reports carry the debug log as breadcrumbs (requests to Anki with card IDs, review steps), never card content, the address or the API key.
- `let reporting: Reporting = import.meta.env.PROD`: Sentry loads after the page, so it does not delay the first card. Reports made before that are queued and sent once it is ready. If it cannot be loaded, reporting is off until the next launch.
- `function onEarlyError(event: ErrorEvent): void {`: Uncaught errors before Sentry is ready; its own handlers take over after that.
- `export function reportRenderError(`: React render errors, for `createRoot`'s `onUncaughtError`, `onCaughtError` and `onRecoverableError`.
- `export function reportError(error: unknown): void {`: A failure the app showed the user (e.g. an answer Anki rejected), sent with the debug log.

## `src/shared/lib/sentry-client.ts`

- `const DSN =`: Public by design: a DSN only lets a client send events to the project.
- `defaultIntegrations: false,`: Only the debug log's breadcrumbs: the default ones record the UI's text (clicks) and request URLs (Anki's address).

## `src/shared/lib/stored-value.ts`

- `import { z } from "zod";`: A JSON value in localStorage that React can subscribe to (`useSyncExternalStore`). It notifies on writes in this tab and, through the `storage` event, in other tabs.
- `read: () => T;`: The stored value, or `fallback` if it is missing or does not match the schema. Cached per raw string, so repeated reads return the same object (a stable snapshot).

## `src/shared/lib/time.ts`

- `export const EpochMsSchema = z.number().int().nonnegative().brand<"EpochMs">();`: Milliseconds since the Unix epoch.
- `export const DurationMsSchema = z.number().int().nonnegative().brand<"DurationMs">();`: A length of time in milliseconds.
- `export function durationSince(start: EpochMs): DurationMs {`: Time since `start`, never negative (the clock can be set back).

## `src/shared/ui/hotkey-button.tsx`

- `import { formatForDisplay, useHotkeys, type Hotkey } from "@tanstack/react-hotkeys";`: A button with a hotkey. The hotkey presses the button rather than calling the action: key down shows the pressed state, key up clicks it, so keyboard and pointer give the same feedback and run the same `onClick`.
- `const POPUP_SELECTOR = "[role=listbox], [role=menu], [role=dialog], [role=alertdialog]";`: Open popups (a select's list, a menu, a dialog) own the keyboard: while focus is in one, only the buttons inside it answer their hotkeys. Arrow keys in a select's list must not also swipe the card behind it.
- `hotkey: Hotkey;`: Shown in the button's kbd hint.
- `alternativeHotkeys?: readonly Hotkey[];`: More keys that press the same button (e.g. Enter next to Space). Not shown in the hint.
- `showHotkeyHint?: boolean;`: False hides the kbd hint, for buttons whose icon already says what they do.
- `ignoreInputs?: boolean;`: True makes the hotkey do nothing while focus is in a text field. Hotkeys with a modifier and Escape otherwise fire there too.
- `const inputOptions = ignoreInputs === undefined ? {} : { ignoreInputs };`: Unset leaves the library's default for the key.
- `useHotkeys(`: Conflicts are allowed: buttons may share a key as long as only one of them is enabled at a time. The key-down and key-up registrations below are the same hotkeys too; the conflict check does not tell key down and key up apart.
- `if (typeof forwardedRef === "function") forwardedRef(node);`: Components that render through this button (e.g. a select trigger) need it too.

## `src/shared/ui/kbd.tsx`

- `function Kbd({ className, ...props }: React.ComponentProps<"kbd">) {`: Hidden on touch screens, which have no keyboard to press the keys on.

## `src/shared/ui/share-bar.tsx`

- `import { cn } from "@/shared/lib/utils";`: Parts of a whole as one stacked bar, a colour per part in order. `shareColor` gives the colour of a part, for a swatch next to its name elsewhere.
- `export function ShareBar({`: `weights`: each part's size, in any unit. Empty (all muted) while they add up to nothing. Hidden from screen readers: show the shares as text next to it.
- `key={index}`: The parts are positional: the same index is the same part. oxlint-disable-next-line react/no-array-index-key

## `vite.config.ts`

- `const FUNCTIONS_ORIGIN = "http://localhost:8788";`: `moon run anki-swiper:dev` serves the Pages Functions here (wrangler pages dev).
- `const FUNCTIONS_ROUTES = ["/health"];`: Paths handled by a Pages Function (files in `functions/`), forwarded in dev.
