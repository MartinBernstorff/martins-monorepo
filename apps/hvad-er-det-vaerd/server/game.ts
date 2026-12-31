import { z } from "zod";

import {
  EmojiSchema,
  FactorSchema,
  GameCodeSchema,
  GameViewSchema,
  GuessSchema,
  ItemIdSchema,
  ItemSchema,
  KronerSchema,
  LocationSchema,
  MechanicSchema,
  PhaseSchema,
  QuestIdSchema,
  QuizTitleSchema,
  TeamIdSchema,
  TeamNameSchema,
  TeamTokenSchema,
  TimestampSchema,
  TokenSchema,
  WheelSchema,
} from "../src/shared/api/contract.ts";
import type {
  Bid,
  GameCode,
  GameView,
  HostAction,
  HostCommand,
  Mechanic,
  NewTeam,
  Play,
  Quiz,
  Reveal,
  Round,
  TeamId,
  Timestamp,
} from "../src/shared/api/contract.ts";
import { STRIPTEASE_MS, bidWorth } from "../src/shared/api/worth.ts";
import { UserError } from "./errors.ts";
import { awards, scoreRound, standings } from "./scoring.ts";

const FULL_WORTH = FactorSchema.parse(1);
const COUNTDOWN_MS = 30_000;
const MAX_TEAMS = 50;
const CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ";

const VisitSchema = z.object({
  itemId: ItemIdSchema,
  phase: PhaseSchema.extract(["bidding", "closed", "wheel", "revealed"]),
  questsShown: z.int().min(0),
  revealCount: z.int().min(0).default(0),
});
type Visit = z.infer<typeof VisitSchema>;

const StoredGameSchema = z.object({
  code: GameCodeSchema,
  quizTitle: QuizTitleSchema,
  createdAt: TimestampSchema,
  items: z.array(ItemSchema),
  phase: PhaseSchema,
  itemNumber: z.int().min(0),
  closesAt: TimestampSchema.nullable(),
  teams: z.array(
    z.object({
      id: TeamIdSchema,
      name: TeamNameSchema,
      emoji: EmojiSchema.default(EmojiSchema.parse("🎲")),
      token: TeamTokenSchema,
    }),
  ),
  questsShown: z.int().min(0).default(0),
  revealCount: z.int().min(0).default(0),
  guesses: z
    .array(z.object({ questId: QuestIdSchema, teamId: TeamIdSchema, value: GuessSchema }))
    .default([]),
  bids: z.array(
    z.object({
      itemId: ItemIdSchema,
      teamId: TeamIdSchema,
      amount: KronerSchema,
      worth: FactorSchema.default(FULL_WORTH),
    }),
  ),
  introduced: z.array(MechanicSchema).default([]),
  biddingAt: TimestampSchema.nullable().default(null),
  hourglassAt: TimestampSchema.nullable().default(null),
  videoStartedAt: TimestampSchema.nullable().default(null),
  plays: z
    .array(
      z.object({
        itemId: ItemIdSchema,
        teamId: TeamIdSchema,
        token: TokenSchema,
        targetId: TeamIdSchema.nullable(),
      }),
    )
    .default([]),
  wheels: z.array(z.object({ itemId: ItemIdSchema, outcome: WheelSchema })).default([]),
  visits: z.array(VisitSchema).optional(),
});

export const GameSchema = StoredGameSchema.transform(({ visits, ...game }) => ({
  ...game,
  visits:
    visits ??
    game.items
      .slice(0, game.phase === "finished" ? undefined : Math.max(0, game.itemNumber - 1))
      .map(({ id, sideQuests }): Visit => ({
        itemId: id,
        phase: "revealed",
        questsShown: sideQuests.length,
        revealCount: game.teams.length + 1,
      })),
}));
export type Game = z.infer<typeof GameSchema>;

export function randomCode(): GameCode {
  const letters = Array.from(
    crypto.getRandomValues(new Uint32Array(4)),
    (value) => CODE_LETTERS[value % CODE_LETTERS.length],
  );
  return GameCodeSchema.parse(letters.join(""));
}

export function newGame(quiz: Quiz, code: GameCode, now: Timestamp): Game {
  if (quiz.items.length === 0) {
    throw new UserError("Quizzen har ingen ting endnu.");
  }
  return {
    code,
    quizTitle: quiz.title,
    createdAt: now,
    items: quiz.items,
    phase: "lobby",
    itemNumber: 0,
    closesAt: null,
    teams: [],
    bids: [],
    questsShown: 0,
    revealCount: 0,
    guesses: [],
    visits: [],
    introduced: [],
    biddingAt: null,
    hourglassAt: null,
    videoStartedAt: null,
    plays: [],
    wheels: [],
  };
}

export function addTeam(game: Game, { name, emoji }: NewTeam) {
  if (game.phase === "finished") {
    throw new UserError("Spillet er slut.", 409);
  }
  if (game.teams.length >= MAX_TEAMS) {
    throw new UserError("Der er ikke plads til flere hold.", 409);
  }
  const key = name.toLocaleLowerCase("da");
  if (game.teams.some((team) => team.name.toLocaleLowerCase("da") === key)) {
    throw new UserError("Holdnavnet er taget. Vælg et andet.", 409);
  }
  if (game.teams.some((team) => team.emoji === emoji)) {
    throw new UserError("Et andet hold har den emoji. Vælg en anden.", 409);
  }
  const team = {
    id: TeamIdSchema.parse(crypto.randomUUID()),
    name,
    emoji,
    token: TeamTokenSchema.parse(crypto.randomUUID()),
  };
  return { game: { ...game, teams: [...game.teams, team] }, team };
}

export function removeTeam(game: Game, teamId: TeamId): Game {
  return {
    ...game,
    teams: game.teams.filter(({ id }) => id !== teamId),
    bids: game.bids.filter((bid) => bid.teamId !== teamId),
    guesses: game.guesses.filter((guess) => guess.teamId !== teamId),
    plays: game.plays.filter((play) => play.teamId !== teamId && play.targetId !== teamId),
  };
}

function closeBidding(game: Game): Game {
  return { ...game, phase: "closed", closesAt: null, biddingAt: null, hourglassAt: null };
}

export function closeIfExpired(game: Game, now: Timestamp): Game {
  return game.phase === "bidding" && game.closesAt !== null && game.closesAt <= now
    ? closeBidding(game)
    : game;
}

function currentItem(game: Game) {
  return game.items[game.itemNumber - 1];
}

function isUnlocked(game: Game, mechanic: Mechanic) {
  return game.items.slice(0, game.itemNumber).some(({ mechanics }) => mechanics.includes(mechanic));
}

export function playToken(game: Game, { token, play, targetId }: Play): Game {
  const team = game.teams.find((other) => other.token === token);
  if (team === undefined) {
    throw new UserError("Holdet er ikke med i spillet.", 401);
  }
  const item = currentItem(game);
  if (game.phase !== "bidding" || item === undefined || !isUnlocked(game, play)) {
    throw new UserError("Den kan ikke bruges lige nu.", 409);
  }
  const own = game.plays.filter(({ teamId }) => teamId === team.id);
  if (own.some((other) => other.token === play)) {
    throw new UserError("Den har I allerede brugt.", 409);
  }
  if (own.some(({ itemId }) => itemId === item.id)) {
    throw new UserError("I kan kun bruge én pr. ting.", 409);
  }
  const target = game.teams.find(({ id }) => id === targetId && id !== team.id);
  if (play !== "high-roller" && target === undefined) {
    throw new UserError("Vælg et andet hold.", 409);
  }
  const played = {
    itemId: item.id,
    teamId: team.id,
    token: play,
    targetId: play === "high-roller" ? null : (target?.id ?? null),
  };
  return { ...game, plays: [...game.plays, played] };
}

function worthNow(game: Game, now: Timestamp) {
  const hasStriptease = currentItem(game)?.mechanics.includes("striptease") === true;
  return bidWorth(
    { stripteaseAt: hasStriptease ? game.biddingAt : null, hourglassAt: game.hourglassAt },
    now,
  );
}

export function placeBid(game: Game, { token, amount, guesses }: Bid, now: Timestamp): Game {
  const team = game.teams.find((other) => other.token === token);
  if (team === undefined) {
    throw new UserError("Holdet er ikke med i spillet.", 401);
  }
  const item = game.items[game.itemNumber - 1];
  if (game.phase !== "bidding" || item === undefined) {
    throw new UserError("Der er lukket for bud.", 409);
  }
  if (guesses.some(({ questId }) => item.sideQuests.every(({ id }) => id !== questId))) {
    throw new UserError("Spørgsmålet hører ikke til denne ting.", 409);
  }
  const answered = new Set(guesses.map(({ questId }) => questId));
  const otherGuesses = game.guesses.filter(
    (guess) => guess.teamId !== team.id || !answered.has(guess.questId),
  );
  const isOwn = (bid: Game["bids"][number]) => bid.itemId === item.id && bid.teamId === team.id;
  const isNewAmount = amount !== null && game.bids.find((bid) => isOwn(bid))?.amount !== amount;
  return {
    ...game,
    bids: isNewAmount
      ? [
          ...game.bids.filter((bid) => !isOwn(bid)),
          { itemId: item.id, teamId: team.id, amount, worth: worthNow(game, now) },
        ]
      : game.bids,
    guesses: [
      ...otherGuesses,
      ...guesses.map(({ questId, value }) => ({ questId, value, teamId: team.id })),
    ],
  };
}

function currentVisit(game: Game): Visit | null {
  const item = game.items[game.itemNumber - 1];
  if (
    item === undefined ||
    game.phase === "lobby" ||
    game.phase === "intro" ||
    game.phase === "finished"
  ) {
    return null;
  }
  return {
    itemId: item.id,
    phase: game.phase,
    questsShown: game.questsShown,
    revealCount: game.revealCount,
  };
}

function earlierResults(game: Game): Visit | null {
  const item = game.items[game.itemNumber - 1];
  const visit = game.visits.find(({ itemId }) => itemId === item?.id);
  return game.phase === "closed" && (visit?.phase === "revealed" || visit?.phase === "wheel")
    ? visit
    : null;
}

function allVisits(game: Game): Visit[] {
  const current = earlierResults(game) ?? currentVisit(game);
  return current === null
    ? game.visits
    : [...game.visits.filter(({ itemId }) => itemId !== current.itemId), current];
}

function newMechanics(game: Game) {
  const mechanics = currentItem(game)?.mechanics ?? [];
  return mechanics.filter(
    (mechanic) => mechanic !== "wheel" && !game.introduced.includes(mechanic),
  );
}

function openBidding(game: Game, now: Timestamp): Game {
  const hasStriptease = currentItem(game)?.mechanics.includes("striptease") === true;
  return {
    ...game,
    phase: "bidding",
    revealCount: 0,
    introduced: [...game.introduced, ...newMechanics(game)],
    biddingAt: now,
    closesAt: hasStriptease ? TimestampSchema.parse(now + STRIPTEASE_MS) : null,
  };
}

const itemPagePhase = ({ phase }: Visit) => (phase === "bidding" ? "bidding" : "closed");

function goToItem(game: Game, itemNumber: Game["itemNumber"], now: Timestamp): Game {
  const item = game.items[itemNumber - 1];
  if (item === undefined) {
    throw new UserError("Der er ikke flere ting i den retning.", 409);
  }
  const visits = allVisits(game);
  const visit = visits.find(({ itemId }) => itemId === item.id);
  const entered: Game = {
    ...game,
    visits,
    itemNumber,
    phase: visit === undefined ? "intro" : itemPagePhase(visit),
    questsShown: 0,
    revealCount: 0,
    closesAt: null,
    biddingAt: null,
    hourglassAt: null,
  };
  return visit === undefined && newMechanics(entered).length === 0
    ? openBidding(entered, now)
    : entered;
}

function turnableCards(game: Game) {
  const item = game.items[game.itemNumber - 1];
  if (game.phase === "finished") {
    return game.items.some(({ sideQuests }) => sideQuests.length > 0) ? 3 : 2;
  }
  if (game.phase === "intro") {
    return newMechanics(game).length - 1;
  }
  if (game.phase === "wheel") {
    return 1;
  }
  if (game.phase !== "revealed" || item === undefined) {
    return 0;
  }
  const quest = item.sideQuests[game.questsShown - 1];
  const answers =
    quest === undefined
      ? game.bids.filter(({ itemId }) => itemId === item.id)
      : game.guesses.filter(({ questId }) => questId === quest.id);
  return 1 + answers.length;
}

function hiddenCards(game: Game) {
  return Math.max(0, turnableCards(game) - game.revealCount);
}

function isHistoryShown(game: Game) {
  return game.phase === "finished" && game.revealCount > turnableCards(game);
}

function spinWheel(game: Game): Game["wheels"] {
  const item = currentItem(game);
  const [random = 0] = crypto.getRandomValues(new Uint32Array(1));
  const outcome = WheelSchema.options[random % WheelSchema.options.length];
  return item === undefined || outcome === undefined
    ? game.wheels
    : [...game.wheels, { itemId: item.id, outcome }];
}

function advance(game: Game, now: Timestamp): Game {
  if (hiddenCards(game) > 0) {
    return {
      ...game,
      revealCount: game.revealCount + 1,
      wheels: game.phase === "wheel" ? spinWheel(game) : game.wheels,
    };
  }
  const questCount = game.items[game.itemNumber - 1]?.sideQuests.length ?? 0;
  if (game.phase === "revealed" && game.questsShown < questCount) {
    return { ...game, questsShown: game.questsShown + 1, revealCount: 0 };
  }
  switch (game.phase) {
    case "intro": {
      return openBidding(game, now);
    }
    case "bidding": {
      return closeBidding(game);
    }
    case "closed": {
      const results = earlierResults(game);
      if (results !== null) {
        const { phase, questsShown, revealCount } = results;
        return { ...game, phase, questsShown, revealCount };
      }
      if (currentItem(game)?.mechanics.includes("wheel") === true) {
        return { ...game, phase: "wheel", revealCount: 0 };
      }
      return { ...game, phase: "revealed", revealCount: 0 };
    }
    case "wheel": {
      return { ...game, phase: "revealed", revealCount: 0 };
    }
    case "lobby":
    case "revealed": {
      return game.itemNumber < game.items.length
        ? goToItem(game, game.itemNumber + 1, now)
        : { ...game, phase: "finished", visits: allVisits(game), revealCount: 0 };
    }
    case "finished": {
      if (isHistoryShown(game)) {
        throw new UserError("Spillet er slut.", 409);
      }
      return { ...game, revealCount: turnableCards(game) + 1 };
    }
    default: {
      return game.phase satisfies never;
    }
  }
}

function isUntitled(game: Game) {
  return (
    currentItem(game)?.mechanics.includes("untitled") === true && earlierResults(game) === null
  );
}

function isBlinded(game: Game) {
  return currentItem(game)?.mechanics.includes("blind") === true && earlierResults(game) === null;
}

function canPlayVideo(game: Game) {
  const isItemShown = game.phase === "bidding" || game.phase === "closed";
  return isItemShown && !isBlinded(game) && typeof currentItem(game)?.video === "string";
}

const REQUIRED_PHASE = {
  countdown: "bidding",
  hourglass: "bidding",
  reopen: "closed",
} as const satisfies Partial<Record<HostAction, Game["phase"]>>;

export function applyHostCommand(game: Game, command: HostCommand, now: Timestamp): Game {
  if (
    command.phase !== game.phase ||
    command.itemNumber !== game.itemNumber ||
    command.questsShown !== game.questsShown ||
    command.revealCount !== game.revealCount
  ) {
    throw new UserError("Spillet er allerede gået videre.", 409);
  }
  if (command.action === "play-video") {
    if (!canPlayVideo(game)) {
      throw new UserError("Der er ingen video at afspille lige nu.", 409);
    }
    return { ...game, videoStartedAt: now };
  }
  if (command.action === "stop-video") {
    return { ...game, videoStartedAt: null };
  }
  if (command.action === "advance") {
    return advance({ ...game, videoStartedAt: null }, now);
  }
  if (command.action === "reveal-all") {
    if (hiddenCards(game) === 0 || (game.phase !== "revealed" && game.phase !== "finished")) {
      throw new UserError("Alt er vist.", 409);
    }
    return { ...game, revealCount: turnableCards(game) };
  }
  if (command.action === "previous") {
    return goToItem(
      { ...game, videoStartedAt: null },
      game.phase === "finished" ? game.itemNumber : game.itemNumber - 1,
      now,
    );
  }
  if (command.action === "next") {
    if (game.phase === "lobby") {
      throw new UserError("Spillet er ikke startet.", 409);
    }
    return goToItem({ ...game, videoStartedAt: null }, game.itemNumber + 1, now);
  }
  if (game.phase !== REQUIRED_PHASE[command.action]) {
    throw new UserError("Det kan man ikke lige nu.", 409);
  }
  if (command.action === "reopen" && earlierResults(game) !== null) {
    throw new UserError("Prisen er allerede vist.", 409);
  }
  if (command.action === "hourglass") {
    if (game.hourglassAt !== null || !isUnlocked(game, "hourglass")) {
      throw new UserError("Timeglasset kan ikke vendes lige nu.", 409);
    }
    return { ...game, hourglassAt: now };
  }
  return command.action === "countdown"
    ? { ...game, closesAt: TimestampSchema.parse(now + COUNTDOWN_MS) }
    : { ...game, phase: "bidding", closesAt: null };
}

function hideUnturned(round: Round, hidden: number, isAnswerShown: boolean): Reveal {
  const hiddenAnswers = isAnswerShown ? hidden : hidden - 1;
  const isPriceTurn = round.quests.length === 0;
  const hiddenBids = isPriceTurn ? hiddenAnswers : 0;
  return {
    ...round,
    price: isPriceTurn && !isAnswerShown ? null : round.price,
    hiddenBids,
    teams: round.teams.slice(hiddenBids),
    quests: round.quests.map((quest, index) => {
      const isTurning = index === round.quests.length - 1;
      const hiddenGuesses = isTurning ? hiddenAnswers : 0;
      return {
        ...quest,
        answer: isTurning && !isAnswerShown ? null : quest.answer,
        hiddenGuesses,
        teams: quest.teams.slice(hiddenGuesses),
      };
    }),
  };
}

export function viewGame(game: Game, teamId: TeamId | null, now: Timestamp): GameView {
  const current = currentItem(game) ?? null;
  const bidsOn = (itemId: Game["items"][number]["id"] | undefined) =>
    new Map(game.bids.filter((bid) => bid.itemId === itemId).map((bid) => [bid.teamId, bid]));
  const currentBids = bidsOn(current?.id);
  const guesses = new Map(
    game.items
      .flatMap(({ sideQuests }) => sideQuests)
      .map(({ id }) => [
        id,
        new Map(
          game.guesses
            .filter(({ questId }) => questId === id)
            .map((guess) => [guess.teamId, guess.value]),
        ),
      ]),
  );
  const wheelOn = (itemId: Game["items"][number]["id"] | undefined) =>
    game.wheels.find((wheel) => wheel.itemId === itemId)?.outcome ?? null;
  const score = (played: Game["items"][number], questsShown: number) =>
    scoreRound({ ...played, sideQuests: played.sideQuests.slice(0, questsShown) }, game.teams, {
      bids: bidsOn(played.id),
      plays: game.plays.filter(({ itemId }) => itemId === played.id),
      wheel: wheelOn(played.id),
      guesses,
    });
  const hidden = hiddenCards(game);
  const visits = allVisits(game);
  const rounds = game.items.flatMap((played) => {
    const visit = visits.find(({ itemId }) => itemId === played.id);
    if (visit?.phase !== "revealed") {
      return [];
    }
    const isBeingTurned = game.phase === "revealed" && played.id === current?.id && hidden > 0;
    const isUnanswered = visit.revealCount === 0;
    const questsDone = isBeingTurned || isUnanswered ? visit.questsShown - 1 : visit.questsShown;
    return questsDone < 0 ? [] : [score(played, questsDone)];
  });
  const hasResults = earlierResults(game) !== null;
  const isBlind = isBlinded(game);
  const isNameless = isUntitled(game);
  const item =
    current === null || game.phase === "intro"
      ? null
      : {
          ...current,
          title: isNameless ? null : current.title,
          images: isBlind ? [] : current.images,
          video: isBlind ? null : current.video,
          location: isBlind || isNameless ? LocationSchema.parse("") : current.location,
        };
  const plays = game.plays.filter(({ itemId }) => itemId === current?.id);
  const you = game.teams.find(({ id }) => id === teamId);
  const ownPlays = game.plays.filter((play) => play.teamId === you?.id);
  const peeked = plays.find((play) => play.teamId === you?.id && play.token === "peeper");
  const victim = game.teams.find(({ id }) => id === peeked?.targetId);
  return GameViewSchema.parse({
    code: game.code,
    quizTitle: game.quizTitle,
    phase: game.phase,
    itemNumber: game.itemNumber,
    itemCount: game.items.length,
    closesInMs: game.closesAt === null ? null : Math.max(0, game.closesAt - now),
    item,
    biddingMs: game.biddingAt === null ? null : now - game.biddingAt,
    hourglassMs: game.hourglassAt === null ? null : now - game.hourglassAt,
    hasHourglass: isUnlocked(game, "hourglass"),
    videoStartedAt: canPlayVideo(game) ? game.videoStartedAt : null,
    introduction: game.phase === "intro" ? (newMechanics(game)[game.revealCount] ?? null) : null,
    mechanics: current?.mechanics ?? [],
    wheel: wheelOn(current?.id),
    plays: plays.map(({ token, teamId: playerId }) => {
      const player = token === "peeper" ? undefined : game.teams.find(({ id }) => id === playerId);
      return { token, name: player?.name ?? null, emoji: player?.emoji ?? null };
    }),
    teams: game.teams.map(({ id, name, emoji }) => ({
      id,
      name,
      emoji,
      hasBid: currentBids.has(id),
    })),
    round:
      game.phase === "revealed" && current !== null
        ? hideUnturned(score(current, game.questsShown), hidden, game.revealCount > 0)
        : null,
    hasResults,
    revealCount: game.revealCount,
    hiddenCards: hidden,
    isHistoryShown: isHistoryShown(game),
    rounds,
    distance: standings(game.teams, rounds, "distancePoints"),
    placement: standings(game.teams, rounds, "placementPoints"),
    sideQuests: guesses.size === 0 ? null : standings(game.teams, rounds, "sideQuests"),
    questsShown: game.questsShown,
    awards: game.phase === "finished" ? awards(game.teams, rounds) : null,
    you:
      you === undefined
        ? null
        : {
            teamId: you.id,
            bid: currentBids.get(you.id)?.amount ?? null,
            tokens: TokenSchema.options
              .filter((token) => isUnlocked(game, token))
              .map((token) => ({
                token,
                isUsed: ownPlays.some((play) => play.token === token),
              })),
            hasPlayed: ownPlays.some(({ itemId }) => itemId === current?.id),
            peek:
              victim === undefined
                ? null
                : {
                    name: victim.name,
                    emoji: victim.emoji,
                    bid: currentBids.get(victim.id)?.amount ?? null,
                  },
            guesses: game.guesses.filter(({ teamId: owner }) => owner === you.id),
          },
  });
}
