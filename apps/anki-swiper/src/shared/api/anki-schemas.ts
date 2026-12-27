import { z } from "zod";

const ENTITY_ID_PATTERN = /^[1-9]\d{0,18}$/u;

export const CardIdSchema = z.string().regex(ENTITY_ID_PATTERN).brand<"CardId">();
export type CardId = z.infer<typeof CardIdSchema>;

export const DeckIdSchema = z.string().regex(ENTITY_ID_PATTERN).brand<"DeckId">();
export type DeckId = z.infer<typeof DeckIdSchema>;

export const ReviewIdSchema = z.string().regex(ENTITY_ID_PATTERN).brand<"ReviewId">();
export type ReviewId = z.infer<typeof ReviewIdSchema>;

export const PresetIdSchema = z.string().regex(ENTITY_ID_PATTERN).brand<"PresetId">();
export type PresetId = z.infer<typeof PresetIdSchema>;

export const DeckNameSchema = z.string().min(1).brand<"DeckName">();
export type DeckName = z.infer<typeof DeckNameSchema>;

export const DeckReferenceSchema = z.union([
  z.object({ id: DeckIdSchema }).strict(),
  z.object({ name: DeckNameSchema }).strict(),
]);
export type DeckReference = z.infer<typeof DeckReferenceSchema>;

export const CardCountSchema = z.number().int().nonnegative().brand<"CardCount">();
export type CardCount = z.infer<typeof CardCountSchema>;

export const TimestampSchema = z.iso.datetime({ offset: true }).brand<"Timestamp">();
export type Timestamp = z.infer<typeof TimestampSchema>;

export const KNOWN_RPC_ERROR_TYPES = [
  "parseError",
  "invalidRequest",
  "methodNotFound",
  "invalidParams",
  "internalError",
  "notFound",
  "validationFailed",
  "editorConflict",
  "collectionUnavailable",
  "staleSession",
  "unsupportedCapability",
  "cancelled",
  "conflict",
  "invalidState",
  "busy",
  "authenticationRequired",
  "ioError",
  "invalidSearch",
  "staleCursor",
  "vetoed",
  "compatibilityError",
] as const;
export const KnownRpcErrorTypeSchema = z.enum(KNOWN_RPC_ERROR_TYPES);
export type KnownRpcErrorType = z.infer<typeof KnownRpcErrorTypeSchema>;

const UnknownRpcErrorTypeSchema = z.string().min(1).brand<"UnknownRpcErrorType">();
export const RpcErrorTypeSchema = z.union([KnownRpcErrorTypeSchema, UnknownRpcErrorTypeSchema]);
export type RpcErrorType = z.infer<typeof RpcErrorTypeSchema>;

export const RpcErrorCodeSchema = z.number().int().brand<"RpcErrorCode">();
export type RpcErrorCode = z.infer<typeof RpcErrorCodeSchema>;

export const RpcErrorMessageSchema = z.string().brand<"RpcErrorMessage">();
export type RpcErrorMessage = z.infer<typeof RpcErrorMessageSchema>;

export const RpcErrorSchema = z.object({
  code: RpcErrorCodeSchema,
  message: RpcErrorMessageSchema,
  data: z
    .object({
      type: RpcErrorTypeSchema,
      details: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});
export type RpcError = z.infer<typeof RpcErrorSchema>;

export const RpcIdSchema = z.number().int().nonnegative().brand<"RpcId">();
export type RpcId = z.infer<typeof RpcIdSchema>;

export const RpcResponseSchema = z.union([
  z.object({ id: RpcIdSchema.nullable(), error: RpcErrorSchema }),
  z.object({ id: RpcIdSchema.nullable(), result: z.unknown() }),
]);
export type RpcResponse = z.infer<typeof RpcResponseSchema>;

export const OperationIdSchema = z.string().min(1).brand<"OperationId">();
export type OperationId = z.infer<typeof OperationIdSchema>;

export const RpcMethodNameSchema = z.string().min(1).brand<"RpcMethodName">();
export type RpcMethodName = z.infer<typeof RpcMethodNameSchema>;

export const OperationHandleSchema = z.object({
  operationId: OperationIdSchema,
  method: RpcMethodNameSchema,
});
export type OperationHandle = z.infer<typeof OperationHandleSchema>;

const OperationBaseSchema = z.object({
  operationId: OperationIdSchema,
  method: RpcMethodNameSchema,
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});

export const OperationSchema = z.discriminatedUnion("state", [
  OperationBaseSchema.extend({ state: z.enum(["queued", "running", "waitingForUser"]) }),
  OperationBaseSchema.extend({ state: z.literal("succeeded"), result: z.unknown() }),
  OperationBaseSchema.extend({ state: z.enum(["failed", "cancelled"]), error: RpcErrorSchema }),
]);
export type Operation = z.infer<typeof OperationSchema>;

export const AckSchema = z.object({ changed: z.boolean() });
export type Ack = z.infer<typeof AckSchema>;

export const UndoLabelSchema = z.string().brand<"UndoLabel">();
export type UndoLabel = z.infer<typeof UndoLabelSchema>;

export const UndoResultSchema = z.object({ label: UndoLabelSchema, changed: z.boolean() });
export type UndoResult = z.infer<typeof UndoResultSchema>;

export const SyncResultSchema = z.object({
  collectionComplete: z.boolean(),
  mediaComplete: z.boolean(),
});
export type SyncResult = z.infer<typeof SyncResultSchema>;

export const DeckSchema = z.object({
  id: DeckIdSchema,
  name: DeckNameSchema,
  kind: z.enum(["normal", "filtered"]),
  presetId: PresetIdSchema.nullable(),
});
export type Deck = z.infer<typeof DeckSchema>;

export const DeckCountsSchema = z.object({
  deckId: DeckIdSchema,
  new: CardCountSchema,
  learning: CardCountSchema,
  review: CardCountSchema,
  total: CardCountSchema,
});
export type DeckCounts = z.infer<typeof DeckCountsSchema>;

export const NewMixSchema = z.enum(["mixed", "afterReviews", "beforeReviews"]);
export type NewMix = z.infer<typeof NewMixSchema>;

export const NewGatherOrderSchema = z.enum([
  "deck",
  "lowestPosition",
  "highestPosition",
  "randomNotes",
  "randomCards",
  "deckThenRandomNotes",
]);
export type NewGatherOrder = z.infer<typeof NewGatherOrderSchema>;

export const NewSortOrderSchema = z.enum([
  "template",
  "none",
  "templateThenRandom",
  "randomNoteThenTemplate",
  "randomCard",
]);
export type NewSortOrder = z.infer<typeof NewSortOrderSchema>;

export const NewPerDaySchema = z.number().int().nonnegative().brand<"NewPerDay">();
export type NewPerDay = z.infer<typeof NewPerDaySchema>;

export const PresetSettingsSchema = z.object({
  newPerDay: NewPerDaySchema,
  newGatherOrder: NewGatherOrderSchema,
  newSortOrder: NewSortOrderSchema,
  newMix: NewMixSchema,
});
export type PresetSettings = z.infer<typeof PresetSettingsSchema>;

export const PresetNameSchema = z.string().min(1).brand<"PresetName">();
export type PresetName = z.infer<typeof PresetNameSchema>;

export const DeckPresetSchema = z.object({
  id: PresetIdSchema,
  name: PresetNameSchema,
  settings: PresetSettingsSchema,
});
export type DeckPreset = z.infer<typeof DeckPresetSchema>;

export const SearchQuerySchema = z.string().min(1).brand<"SearchQuery">();
export type SearchQuery = z.infer<typeof SearchQuerySchema>;

export const PageCursorSchema = z.string().min(1).brand<"PageCursor">();
export type PageCursor = z.infer<typeof PageCursorSchema>;

export const PageSizeSchema = z.number().int().min(1).max(1000).brand<"PageSize">();
export type PageSize = z.infer<typeof PageSizeSchema>;

export const CardSearchPageSchema = z.object({
  ids: z.array(CardIdSchema),
  nextCursor: PageCursorSchema.nullable(),
});
export type CardSearchPage = z.infer<typeof CardSearchPageSchema>;

export const ReviewKindSchema = z.enum([
  "learning",
  "review",
  "relearning",
  "filtered",
  "manual",
  "rescheduled",
]);
export type ReviewKind = z.infer<typeof ReviewKindSchema>;

export const QueueKindSchema = z.enum(["new", "learning", "review"]);
export type QueueKind = z.infer<typeof QueueKindSchema>;

export const FetchLimitSchema = z.number().int().min(1).max(1000).brand<"FetchLimit">();
export type FetchLimit = z.infer<typeof FetchLimitSchema>;

export const SchedulingQueueSchema = z.object({
  cards: z.array(z.object({ cardId: CardIdSchema, queue: QueueKindSchema })),
  newCount: CardCountSchema,
  learningCount: CardCountSchema,
  reviewCount: CardCountSchema,
});
export type SchedulingQueue = z.infer<typeof SchedulingQueueSchema>;

export const RatingSchema = z.enum(["again", "hard", "good", "easy"]);
export type Rating = z.infer<typeof RatingSchema>;

export const StateTokenSchema = z.string().min(1).brand<"StateToken">();
export type StateToken = z.infer<typeof StateTokenSchema>;

export const IntervalLabelSchema = z.string().brand<"IntervalLabel">();
export type IntervalLabel = z.infer<typeof IntervalLabelSchema>;

export const IntervalValueSchema = z.number().int().nonnegative().brand<"IntervalValue">();
export type IntervalValue = z.infer<typeof IntervalValueSchema>;

export const PredictionSchema = z.object({
  rating: RatingSchema,
  label: IntervalLabelSchema,
  interval: z.object({ value: IntervalValueSchema, unit: z.enum(["seconds", "days"]) }).nullable(),
});
export type Prediction = z.infer<typeof PredictionSchema>;

export const PredictionsSchema = z.object({
  cardId: CardIdSchema,
  stateToken: StateTokenSchema,
  answers: z.array(PredictionSchema).min(1),
});
export type Predictions = z.infer<typeof PredictionsSchema>;

export const ElapsedMsSchema = z.number().int().nonnegative().brand<"ElapsedMs">();
export type ElapsedMs = z.infer<typeof ElapsedMsSchema>;

const DueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("position"), position: z.number().int().nonnegative() }),
  z.object({ kind: z.literal("timestamp"), at: TimestampSchema }),
  z.object({ kind: z.literal("day"), day: z.number().int() }),
]);

export const SchedulingStateSchema = z.object({
  type: z.enum(["new", "learning", "review", "relearning"]),
  queue: z.enum([
    "new",
    "learning",
    "review",
    "dayLearning",
    "preview",
    "suspended",
    "buriedByScheduler",
    "buriedByUser",
  ]),
  due: DueSchema,
  intervalDays: z.number().int().nonnegative(),
  learningIntervalSeconds: z.number().int().nonnegative().nullable(),
  remainingSteps: z.number().int().nonnegative(),
  repetitions: z.number().int().nonnegative(),
  lapses: z.number().int().nonnegative(),
});
export type SchedulingState = z.infer<typeof SchedulingStateSchema>;

export const AnswerResultSchema = z.object({
  cardId: CardIdSchema,
  reviewId: ReviewIdSchema.nullable(),
  scheduling: SchedulingStateSchema,
});
export type AnswerResult = z.infer<typeof AnswerResultSchema>;

export const ReviewRecordSchema = z.object({
  id: ReviewIdSchema,
  cardId: CardIdSchema,
  rating: RatingSchema.nullable(),
  kind: ReviewKindSchema,
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;

export const ReviewsPageSchema = z.object({
  items: z.array(ReviewRecordSchema),
  nextCursor: PageCursorSchema.nullable(),
});
export type ReviewsPage = z.infer<typeof ReviewsPageSchema>;

export const CardSuspensionResultSchema = z.object({
  items: z.array(
    z.union([
      z.object({
        index: z.number().int().nonnegative(),
        result: z.object({ changed: z.boolean() }),
      }),
      z.object({ index: z.number().int().nonnegative(), error: RpcErrorSchema }),
    ]),
  ),
});
export type CardSuspensionResult = z.infer<typeof CardSuspensionResultSchema>;

export const CardHtmlSchema = z.string().brand<"CardHtml">();
export type CardHtml = z.infer<typeof CardHtmlSchema>;

export const CardCssSchema = z.string().brand<"CardCss">();
export type CardCss = z.infer<typeof CardCssSchema>;

export const RenderedCardSchema = z.object({
  cardId: CardIdSchema,
  questionHtml: CardHtmlSchema,
  answerHtml: CardHtmlSchema,
  css: CardCssSchema,
});
export type RenderedCard = z.infer<typeof RenderedCardSchema>;

export const MediaFilenameSchema = z
  .string()
  .min(1)
  .refine((name) => !/[/\\\0]/u.test(name) && name !== "." && name !== "..")
  .brand<"MediaFilename">();
export type MediaFilename = z.infer<typeof MediaFilenameSchema>;

export const Base64DataSchema = z.string().brand<"Base64Data">();
export type Base64Data = z.infer<typeof Base64DataSchema>;

export const MediaFileSchema = z.object({ filename: MediaFilenameSchema, data: Base64DataSchema });
export type MediaFile = z.infer<typeof MediaFileSchema>;

export const PermissionSchema = z.object({
  permission: z.enum(["granted", "denied"]),
  requireApiKey: z.boolean(),
});
export type Permission = z.infer<typeof PermissionSchema>;
