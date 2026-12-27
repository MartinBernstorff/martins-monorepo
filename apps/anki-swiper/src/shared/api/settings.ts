import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";
import { DeckIdSchema, type DeckId } from "./anki-schemas";

export const AnkiAddressSchema = z
  .url({ protocol: /^https?$/u })
  .transform((url) => url.replace(/\/+$/u, ""))
  .brand<"AnkiAddress">();
export type AnkiAddress = z.infer<typeof AnkiAddressSchema>;

export const ApiKeySchema = z.string().min(1).brand<"ApiKey">();
export type ApiKey = z.infer<typeof ApiKeySchema>;

export const AnkiConnectionSchema = z.object({
  address: AnkiAddressSchema,
  apiKey: ApiKeySchema.nullable(),
});
export type AnkiConnection = z.infer<typeof AnkiConnectionSchema>;

export const ShowDurationsSchema = z.boolean().brand<"ShowDurations">();
export type ShowDurations = z.infer<typeof ShowDurationsSchema>;

export const GoalDaysSchema = z.number().int().min(1).max(365).brand<"GoalDays">();
export type GoalDays = z.infer<typeof GoalDaysSchema>;

export const PercentSchema = z.number().int().min(0).max(100).brand<"Percent">();
export type Percent = z.infer<typeof PercentSchema>;

export const DeckTargetsSchema = z
  .object({ goalDays: GoalDaysSchema, againLow: PercentSchema, againHigh: PercentSchema })
  .refine(({ againLow, againHigh }) => againLow < againHigh);
export type DeckTargets = z.infer<typeof DeckTargetsSchema>;

export const DEFAULT_DECK_TARGETS: DeckTargets = {
  goalDays: GoalDaysSchema.parse(14),
  againLow: PercentSchema.parse(10),
  againHigh: PercentSchema.parse(20),
};

export const CardsPerTurnSchema = z.number().int().min(1).max(50).brand<"CardsPerTurn">();
export type CardsPerTurn = z.infer<typeof CardsPerTurnSchema>;

export const MIN_CARDS_PER_TURN = CardsPerTurnSchema.parse(1);
export const MAX_CARDS_PER_TURN = CardsPerTurnSchema.parse(50);
export const DEFAULT_CARDS_PER_TURN = CardsPerTurnSchema.parse(5);

export function stepCardsPerTurn(cardsPerTurn: CardsPerTurn, step: "fewer" | "more"): CardsPerTurn {
  const next = cardsPerTurn + (step === "more" ? 1 : -1);
  return CardsPerTurnSchema.parse(Math.min(Math.max(next, MIN_CARDS_PER_TURN), MAX_CARDS_PER_TURN));
}

export const TurnSchema = z.object({ deckId: DeckIdSchema, cardsPerTurn: CardsPerTurnSchema });
export type Turn = z.infer<typeof TurnSchema>;

export const MixIdSchema = z.uuid().brand<"MixId">();
export type MixId = z.infer<typeof MixIdSchema>;

export const MixNameSchema = z.string().trim().min(1).max(60).brand<"MixName">();
export type MixName = z.infer<typeof MixNameSchema>;

const LegacyMixSchema = z.looseObject({
  deckIds: z.array(z.unknown()),
  every: z.unknown(),
});

export const MixSchema = z.preprocess(
  (value) => {
    const legacy = LegacyMixSchema.safeParse(value);
    if (!legacy.success) return value;
    const { deckIds, every, ...rest } = legacy.data;
    return { ...rest, turns: deckIds.map((deckId) => ({ deckId, cardsPerTurn: every })) };
  },
  z.object({
    id: MixIdSchema,
    name: MixNameSchema,
    turns: z.array(TurnSchema).min(1),
  }),
);
export type Mix = z.infer<typeof MixSchema>;

export const SettingsSchema = z.object({
  address: AnkiAddressSchema.nullable(),
  apiKey: ApiKeySchema.nullable(),
  defaultDeckId: DeckIdSchema.nullable().default(null),
  defaultMixId: MixIdSchema.nullable().default(null),
  mixes: z.array(MixSchema).default([]),
  showDurations: ShowDurationsSchema.default(ShowDurationsSchema.parse(true)),
  deckTargets: z.partialRecord(DeckIdSchema, DeckTargetsSchema).default({}),
});
export type Settings = z.infer<typeof SettingsSchema>;

const EMPTY_SETTINGS: Settings = {
  address: null,
  apiKey: null,
  defaultDeckId: null,
  defaultMixId: null,
  mixes: [],
  showDurations: ShowDurationsSchema.parse(true),
  deckTargets: {},
};

const storedSettings = storedValue(
  StorageKeySchema.parse("anki-swiper.settings"),
  SettingsSchema,
  EMPTY_SETTINGS,
);

export const readSettings: () => Settings = storedSettings.read;

export const subscribeSettings = storedSettings.subscribe;

export function updateSettings(patch: Partial<Settings>): void {
  storedSettings.write({ ...readSettings(), ...patch });
}

export function deckTargetsIn(settings: Settings, deckId: DeckId): DeckTargets {
  return settings.deckTargets[deckId] ?? DEFAULT_DECK_TARGETS;
}

export function updateDeckTargets(deckId: DeckId, targets: DeckTargets): void {
  const { deckTargets } = readSettings();
  updateSettings({ deckTargets: { ...deckTargets, [deckId]: targets } });
}

export function makeDefaultDeck(deckId: DeckId): void {
  updateSettings({ defaultDeckId: deckId, defaultMixId: null });
}

export function makeDefaultMix(mixId: MixId): void {
  updateSettings({ defaultDeckId: null, defaultMixId: mixId });
}

export function saveMix(mix: Mix): void {
  const { mixes } = readSettings();
  const exists = mixes.some(({ id }) => id === mix.id);
  updateSettings({
    mixes: exists ? mixes.map((saved) => (saved.id === mix.id ? mix : saved)) : [...mixes, mix],
  });
}

export function deleteMix(mixId: MixId): void {
  const { mixes, defaultMixId } = readSettings();
  updateSettings({
    mixes: mixes.filter(({ id }) => id !== mixId),
    defaultMixId: defaultMixId === mixId ? null : defaultMixId,
  });
}

export function newMixId(): MixId {
  return MixIdSchema.parse(crypto.randomUUID());
}

export const clearSettings: () => void = storedSettings.remove;

export function connectionFrom(settings: Settings): AnkiConnection | null {
  return settings.address === null ? null : { address: settings.address, apiKey: settings.apiKey };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, readSettings);
}
