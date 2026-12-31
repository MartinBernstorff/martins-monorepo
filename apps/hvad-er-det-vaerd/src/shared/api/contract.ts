import { z } from "zod";

export const QuizIdSchema = z.uuid().brand<"QuizId">();
export const ItemIdSchema = z.uuid().brand<"ItemId">();
export const ImageIdSchema = z.uuid().brand<"ImageId">();
export const TeamIdSchema = z.uuid().brand<"TeamId">();
export const TeamTokenSchema = z.uuid().brand<"TeamToken">();
export const GameCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/u, "Spilkoden er fire bogstaver.")
  .brand<"GameCode">();
export const KronerSchema = z
  .int("Beløbet skal være i hele kroner.")
  .min(1, "Beløbet skal være mindst 1 kr.")
  .max(100_000_000, "Beløbet er for højt.")
  .brand<"Kroner">();
export const QuestIdSchema = z.uuid().brand<"QuestId">();
export const GuessSchema = z
  .number("Svaret skal være et tal.")
  .min(0, "Svaret kan ikke være negativt.")
  .max(1_000_000_000, "Tallet er for højt.")
  .brand<"Guess">();
export const QuestionSchema = z
  .string()
  .trim()
  .min(1, "Skriv et spørgsmål.")
  .max(80)
  .brand<"Question">();
export const UnitSchema = z.string().trim().max(12).brand<"Unit">();
export const PointsSchema = z.int().min(0).brand<"Points">();
export const ClosenessSchema = z.number().min(0).max(1).brand<"Closeness">();
export const RankSchema = z.int().min(1).brand<"Rank">();
export const TimestampSchema = z.number().brand<"Timestamp">();
export const QuizTitleSchema = z
  .string()
  .trim()
  .min(1, "Quizzen skal have en titel.")
  .max(100)
  .brand<"QuizTitle">();
export const ItemTitleSchema = z
  .string()
  .trim()
  .min(1, "Tingen skal have en titel.")
  .max(200)
  .brand<"ItemTitle">();
export const DescriptionSchema = z.string().trim().max(5000).brand<"Description">();
export const LocationSchema = z.string().trim().max(100).brand<"Location">();
export const TeamNameSchema = z
  .string()
  .trim()
  .min(1, "Skriv et holdnavn.")
  .max(24, "Holdnavnet må højst være 24 tegn.")
  .brand<"TeamName">();
export const EmojiSchema = z
  .string()
  .regex(/^\p{RGI_Emoji}$/v, "Vælg en emoji.")
  .brand<"Emoji">();
export const ListingUrlSchema = z.url().brand<"ListingUrl">();
export const VideoIdSchema = z
  .string()
  .regex(/^[\w-]{11}$/u, "Indsæt et link til en YouTube-video.")
  .brand<"VideoId">();
const YOUTUBE_LINK =
  /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/))(?<id>[\w-]{11})/u;
export const VideoLinkSchema = z
  .string()
  .trim()
  .transform((link) => YOUTUBE_LINK.exec(link)?.groups?.["id"] ?? link)
  .pipe(VideoIdSchema);

export const MechanicSchema = z.enum([
  "hourglass",
  "high-roller",
  "backstabber",
  "castration",
  "peeper",
  "blind",
  "untitled",
  "striptease",
  "baller",
  "wheel",
]);
export const TokenSchema = MechanicSchema.extract([
  "high-roller",
  "backstabber",
  "castration",
  "peeper",
]);
export const WheelSchema = z.enum(["double", "triple", "half", "reversed"]);
export const FactorSchema = z.number().min(0).brand<"Factor">();

export const MAX_ITEM_IMAGES = 6;
export const MAX_SIDE_QUESTS = 4;

export const SideQuestSchema = z.object({
  id: QuestIdSchema,
  question: QuestionSchema,
  unit: UnitSchema,
  answer: GuessSchema,
});

export const ItemDraftSchema = z.object({
  title: ItemTitleSchema,
  description: DescriptionSchema,
  location: LocationSchema,
  price: KronerSchema,
  images: z.array(ImageIdSchema).max(MAX_ITEM_IMAGES),
  video: VideoIdSchema.nullable(),
  sourceUrl: ListingUrlSchema.nullable(),
  sideQuests: z.array(SideQuestSchema).max(MAX_SIDE_QUESTS),
  mechanics: z.array(MechanicSchema).max(MechanicSchema.options.length),
});
export const ItemSchema = ItemDraftSchema.extend({
  id: ItemIdSchema,
  video: ItemDraftSchema.shape.video.default(null),
  sideQuests: ItemDraftSchema.shape.sideQuests.default([]),
  mechanics: ItemDraftSchema.shape.mechanics.default([]),
});
export const QuizSchema = z.object({
  id: QuizIdSchema,
  title: QuizTitleSchema,
  createdAt: TimestampSchema,
  items: z.array(ItemSchema),
});

export const ItemFieldsSchema = ItemDraftSchema.omit({ sourceUrl: true }).partial();
export const QuizChangeSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rename"), title: QuizTitleSchema }),
  z.object({ type: z.literal("add-item"), item: ItemDraftSchema }),
  z.object({ type: z.literal("update-item"), itemId: ItemIdSchema, fields: ItemFieldsSchema }),
  z.object({ type: z.literal("remove-item"), itemId: ItemIdSchema }),
  z.object({
    type: z.literal("move-item"),
    itemId: ItemIdSchema,
    position: z.int().min(1).describe("New 1-based position in the quiz"),
  }),
]);

export const SearchQuerySchema = z.string().trim().min(1).max(100).brand<"SearchQuery">();
export const SearchHitSchema = z.object({
  title: ItemTitleSchema,
  price: KronerSchema,
  url: ListingUrlSchema,
  thumbnail: z.url().nullable(),
});

export const PhaseSchema = z.enum([
  "lobby",
  "intro",
  "bidding",
  "closed",
  "wheel",
  "revealed",
  "finished",
]);
export const HostActionSchema = z.enum([
  "advance",
  "countdown",
  "hourglass",
  "reopen",
  "reveal-all",
  "play-video",
  "stop-video",
  "previous",
  "next",
]);
export const HostCommandSchema = z.object({
  action: HostActionSchema,
  phase: PhaseSchema,
  itemNumber: z.int().min(0),
  questsShown: z.int().min(0),
  revealCount: z.int().min(0),
});

export const TeamRoundSchema = z.object({
  teamId: TeamIdSchema,
  name: TeamNameSchema,
  emoji: EmojiSchema,
  bid: KronerSchema.nullable(),
  placedBid: KronerSchema.nullable(),
  isBust: z.boolean(),
  factor: FactorSchema,
  marks: z.array(z.object({ token: TokenSchema, by: EmojiSchema.nullable() })),
  difference: z.int().nullable(),
  closeness: ClosenessSchema,
  rank: RankSchema.nullable(),
  distancePoints: PointsSchema,
  placementPoints: PointsSchema,
});
export const QuestRoundSchema = SideQuestSchema.extend({
  teams: z.array(
    z.object({
      teamId: TeamIdSchema,
      name: TeamNameSchema,
      emoji: EmojiSchema,
      guess: GuessSchema.nullable(),
      rank: RankSchema.nullable(),
      points: PointsSchema,
    }),
  ),
});
export const RoundSchema = z.object({
  itemId: ItemIdSchema,
  title: ItemTitleSchema,
  image: ImageIdSchema.nullable(),
  price: KronerSchema,
  teams: z.array(TeamRoundSchema),
  quests: z.array(QuestRoundSchema),
});
export const RevealSchema = RoundSchema.extend({
  price: KronerSchema.nullable(),
  hiddenBids: z.int().min(0),
  quests: z.array(
    QuestRoundSchema.extend({
      answer: GuessSchema.nullable(),
      hiddenGuesses: z.int().min(0),
    }),
  ),
});
export const CheerSchema = z.object({ cheer: EmojiSchema, count: z.int().min(1) });
export const StandingSchema = z.object({
  teamId: TeamIdSchema,
  name: TeamNameSchema,
  emoji: EmojiSchema,
  rank: RankSchema,
  points: PointsSchema,
  gained: PointsSchema,
});
export const AwardsSchema = z.object({
  bestBid: z
    .object({
      name: TeamNameSchema,
      title: ItemTitleSchema,
      bid: KronerSchema,
      price: KronerSchema,
    })
    .nullable(),
  optimist: z.object({ name: TeamNameSchema, percent: z.int() }).nullable(),
  pessimist: z.object({ name: TeamNameSchema, percent: z.int() }).nullable(),
});
export const GameViewSchema = z.object({
  code: GameCodeSchema,
  quizTitle: QuizTitleSchema,
  phase: PhaseSchema,
  itemNumber: z.int().min(0),
  itemCount: z.int().min(0),
  closesInMs: z.number().nullable(),
  biddingMs: z.number().nullable(),
  hourglassMs: z.number().nullable(),
  hasHourglass: z.boolean(),
  videoStartedAt: TimestampSchema.nullable(),
  introduction: MechanicSchema.nullable(),
  mechanics: z.array(MechanicSchema),
  wheel: WheelSchema.nullable(),
  plays: z.array(
    z.object({
      token: TokenSchema,
      name: TeamNameSchema.nullable(),
      emoji: EmojiSchema.nullable(),
    }),
  ),
  item: ItemDraftSchema.pick({
    title: true,
    location: true,
    images: true,
    video: true,
  })
    .extend({
      title: ItemTitleSchema.nullable(),
      sideQuests: z.array(SideQuestSchema.omit({ answer: true })),
    })
    .nullable(),
  questsShown: z.int().min(0),
  teams: z.array(
    z.object({
      id: TeamIdSchema,
      name: TeamNameSchema,
      emoji: EmojiSchema,
      hasBid: z.boolean(),
    }),
  ),
  round: RevealSchema.nullable(),
  hasResults: z.boolean(),
  revealCount: z.int().min(0),
  hiddenCards: z.int().min(0),
  isHistoryShown: z.boolean(),
  rounds: z.array(RoundSchema),
  distance: z.array(StandingSchema),
  placement: z.array(StandingSchema),
  sideQuests: z.array(StandingSchema).nullable(),
  awards: AwardsSchema.nullable(),
  you: z
    .object({
      teamId: TeamIdSchema,
      bid: KronerSchema.nullable(),
      guesses: z.array(z.object({ questId: QuestIdSchema, value: GuessSchema })),
      tokens: z.array(z.object({ token: TokenSchema, isUsed: z.boolean() })),
      hasPlayed: z.boolean(),
      peek: z
        .object({ name: TeamNameSchema, emoji: EmojiSchema, bid: KronerSchema.nullable() })
        .nullable(),
    })
    .nullable(),
});

export const PresenterNoteSchema = z.object({
  itemNumber: z.int().min(1),
  description: DescriptionSchema,
});
export const GameSummarySchema = z.object({
  code: GameCodeSchema,
  quizTitle: QuizTitleSchema,
  phase: PhaseSchema,
  teamCount: z.int().min(0),
  createdAt: TimestampSchema,
});
export const NewTeamSchema = z.object({ name: TeamNameSchema, emoji: EmojiSchema });
export const TeamSessionSchema = z.object({ teamId: TeamIdSchema, token: TeamTokenSchema });
export const BidSchema = z.object({
  token: TeamTokenSchema,
  amount: KronerSchema.nullable(),
  guesses: z.array(z.object({ questId: QuestIdSchema, value: GuessSchema })).max(MAX_SIDE_QUESTS),
});

export const PlaySchema = z.object({
  token: TeamTokenSchema,
  play: TokenSchema,
  targetId: TeamIdSchema.nullable(),
});

export type Cheer = z.infer<typeof CheerSchema>;
export type Mechanic = z.infer<typeof MechanicSchema>;
export type Token = z.infer<typeof TokenSchema>;
export type Wheel = z.infer<typeof WheelSchema>;
export type Factor = z.infer<typeof FactorSchema>;
export type Play = z.infer<typeof PlaySchema>;
export type QuizId = z.infer<typeof QuizIdSchema>;
export type ItemId = z.infer<typeof ItemIdSchema>;
export type ImageId = z.infer<typeof ImageIdSchema>;
export type TeamId = z.infer<typeof TeamIdSchema>;
export type TeamToken = z.infer<typeof TeamTokenSchema>;
export type GameCode = z.infer<typeof GameCodeSchema>;
export type Kroner = z.infer<typeof KronerSchema>;
export type Closeness = z.infer<typeof ClosenessSchema>;
export type Timestamp = z.infer<typeof TimestampSchema>;
export type Guess = z.infer<typeof GuessSchema>;
export type QuestId = z.infer<typeof QuestIdSchema>;
export type Unit = z.infer<typeof UnitSchema>;
export type SideQuest = z.infer<typeof SideQuestSchema>;
export type QuestRound = z.infer<typeof QuestRoundSchema>;
export type Bid = z.infer<typeof BidSchema>;
export type Emoji = z.infer<typeof EmojiSchema>;
export type NewTeam = z.infer<typeof NewTeamSchema>;
export type TeamName = z.infer<typeof TeamNameSchema>;
export type QuizTitle = z.infer<typeof QuizTitleSchema>;
export type VideoId = z.infer<typeof VideoIdSchema>;
export type ListingUrl = z.infer<typeof ListingUrlSchema>;
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
export type SearchHit = z.infer<typeof SearchHitSchema>;
export type Item = z.infer<typeof ItemSchema>;
export type ItemDraft = z.infer<typeof ItemDraftSchema>;
export type ItemFields = z.infer<typeof ItemFieldsSchema>;
export type Quiz = z.infer<typeof QuizSchema>;
export type QuizChange = z.infer<typeof QuizChangeSchema>;
export type HostAction = z.infer<typeof HostActionSchema>;
export type HostCommand = z.infer<typeof HostCommandSchema>;
export type TeamRound = z.infer<typeof TeamRoundSchema>;
export type Reveal = z.infer<typeof RevealSchema>;
export type Round = z.infer<typeof RoundSchema>;
export type Standing = z.infer<typeof StandingSchema>;
export type GameView = z.infer<typeof GameViewSchema>;
export type GameSummary = z.infer<typeof GameSummarySchema>;
export type TeamSession = z.infer<typeof TeamSessionSchema>;
