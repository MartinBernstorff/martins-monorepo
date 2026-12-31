import {
  AwardsSchema,
  ClosenessSchema,
  FactorSchema,
  KronerSchema,
  PointsSchema,
  RankSchema,
  StandingSchema,
} from "../src/shared/api/contract.ts";
import type {
  Closeness,
  Emoji,
  Factor,
  Guess,
  Item,
  Kroner,
  QuestId,
  QuestRound,
  Round,
  SideQuest,
  Standing,
  TeamId,
  TeamName,
  TeamRound,
  Token,
  Wheel,
} from "../src/shared/api/contract.ts";

const MAX_DISTANCE_POINTS = 1000;
const POINTS_PER_PLACE = 100;

type Contestant = { id: TeamId; name: TeamName; emoji: Emoji };

export function closeness(price: Kroner, bid: Kroner): Closeness {
  return ClosenessSchema.parse(Math.min(price, bid) / Math.max(price, bid));
}

export type Guesses = ReadonlyMap<QuestId, ReadonlyMap<TeamId, Guess>>;

function scoreQuest(
  quest: SideQuest,
  teams: readonly Contestant[],
  guesses: ReadonlyMap<TeamId, Guess> = new Map(),
): QuestRound {
  const offBy = (guess: Guess) => Math.abs(guess - quest.answer);
  const all = teams.flatMap(({ id }) => guesses.get(id) ?? []);
  const scored = teams.map(({ id, name, emoji }) => {
    const guess = guesses.get(id);
    const rank =
      guess === undefined ? null : 1 + all.filter((other) => offBy(other) < offBy(guess)).length;
    return {
      teamId: id,
      name,
      emoji,
      guess: guess ?? null,
      rank: RankSchema.nullable().parse(rank),
      points: PointsSchema.parse(rank === null ? 0 : teams.length - rank + 1),
    };
  });
  return { ...quest, teams: scored.toSorted(byRank) };
}

function byRank(a: { rank: number | null }, b: { rank: number | null }) {
  return (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER);
}

export type RoundRules = {
  bids: ReadonlyMap<TeamId, { amount: Kroner; worth: Factor }>;
  plays: readonly { token: Token; teamId: TeamId; targetId: TeamId | null }[];
  wheel: Wheel | null;
  guesses: Guesses;
};

const WHEEL_FACTORS = { double: 2, triple: 3, half: 0.5, reversed: 1 } as const satisfies Record<
  Wheel,
  number
>;
const HIGH_ROLLER_FACTOR = 3;

function castrate(bid: Kroner, times: number): Kroner {
  return KronerSchema.parse(Math.max(1, Math.floor(bid / 10 ** times)));
}

function stealPoints(
  teams: readonly TeamRound[],
  plays: RoundRules["plays"],
  kind: "distancePoints" | "placementPoints",
) {
  const stabs = plays.filter(({ token }) => token === "backstabber");
  const loot = stabs.map(({ teamId, targetId }) => {
    const points = teams.find((team) => team.teamId === targetId)?.[kind] ?? 0;
    const thieves = stabs.filter((stab) => stab.targetId === targetId).length;
    return { teamId, targetId, points: Math.floor(points / Math.max(2, thieves)) };
  });
  const total = (stolen: typeof loot) => stolen.reduce((sum, { points }) => sum + points, 0);
  return new Map(
    teams.map((team) => [
      team.teamId,
      PointsSchema.parse(
        team[kind] +
          total(loot.filter(({ teamId }) => teamId === team.teamId)) -
          total(loot.filter(({ targetId }) => targetId === team.teamId)),
      ),
    ]),
  );
}

export function scoreRound(
  item: Item,
  teams: readonly Contestant[],
  { bids, plays, wheel, guesses }: RoundRules,
): Round {
  const isReversed = wheel === "reversed";
  const attacksOn = (id: TeamId) =>
    plays.filter(({ token, targetId }) => targetId === id && token !== "peeper");
  const entries = teams.flatMap((team) => {
    const placed = bids.get(team.id);
    if (placed === undefined) {
      return [];
    }
    const cuts = attacksOn(team.id).filter(({ token }) => token === "castration").length;
    const bid = castrate(placed.amount, cuts);
    const isBust = item.mechanics.includes("baller") && bid < item.price;
    const offBy = Math.abs(bid - item.price);
    return [{ id: team.id, placed, bid, isBust, offBy: isReversed ? -offBy : offBy }];
  });
  type Entry = (typeof entries)[number];
  const isBetter = (one: Entry, other: Entry) =>
    one.isBust === other.isBust ? one.offBy < other.offBy : other.isBust;
  const scored = teams.map(({ id, name, emoji }): TeamRound => {
    const entry = entries.find((other) => other.id === id);
    const isHighRoller = plays.some(
      ({ token, teamId }) => token === "high-roller" && teamId === id,
    );
    const marks = [
      ...(isHighRoller ? [{ token: "high-roller" as const, by: null }] : []),
      ...attacksOn(id).map(({ token, teamId }) => ({
        token,
        by: teams.find((team) => team.id === teamId)?.emoji ?? null,
      })),
    ];
    if (entry === undefined) {
      return {
        teamId: id,
        name,
        emoji,
        marks,
        bid: null,
        placedBid: null,
        isBust: false,
        factor: FactorSchema.parse(1),
        difference: null,
        closeness: ClosenessSchema.parse(0),
        rank: null,
        distancePoints: PointsSchema.parse(0),
        placementPoints: PointsSchema.parse(0),
      };
    }
    const { bid, placed, isBust } = entry;
    const rank = 1 + entries.filter((other) => isBetter(other, entry)).length;
    const close = closeness(item.price, bid);
    const factor =
      placed.worth *
      (wheel === null ? 1 : WHEEL_FACTORS[wheel]) *
      (isHighRoller ? HIGH_ROLLER_FACTOR : 1);
    const points = (base: number) => PointsSchema.parse(isBust ? 0 : Math.round(base * factor));
    return {
      teamId: id,
      name,
      emoji,
      marks,
      bid,
      placedBid: placed.amount,
      isBust,
      factor: FactorSchema.parse(factor),
      difference: bid - item.price,
      closeness: close,
      rank: RankSchema.parse(rank),
      distancePoints: points(MAX_DISTANCE_POINTS * (isReversed ? 1 - close : close)),
      placementPoints: points(POINTS_PER_PLACE * (teams.length - rank + 1)),
    };
  });
  const distanceAfter = stealPoints(scored, plays, "distancePoints");
  const placementAfter = stealPoints(scored, plays, "placementPoints");
  return {
    itemId: item.id,
    title: item.title,
    image: item.images[0] ?? null,
    price: item.price,
    teams: scored
      .map((team) =>
        Object.assign(team, {
          distancePoints: distanceAfter.get(team.teamId) ?? team.distancePoints,
          placementPoints: placementAfter.get(team.teamId) ?? team.placementPoints,
        }),
      )
      .toSorted(byRank),
    quests: item.sideQuests.map((quest) => scoreQuest(quest, teams, guesses.get(quest.id))),
  };
}

export function standings(
  teams: readonly Contestant[],
  rounds: readonly Round[],
  kind: "distancePoints" | "placementPoints" | "sideQuests",
): Standing[] {
  const pointsIn = (round: Round | undefined, teamId: TeamId): number =>
    kind === "sideQuests"
      ? (round?.quests ?? [])
          .flatMap((quest) => quest.teams)
          .filter((team) => team.teamId === teamId)
          .reduce((sum, team) => sum + team.points, 0)
      : (round?.teams.find((team) => team.teamId === teamId)?.[kind] ?? 0);
  const totals = teams.map(({ id, name, emoji }) => ({
    teamId: id,
    name,
    emoji,
    points: rounds.reduce((sum, round) => sum + pointsIn(round, id), 0),
    gained: pointsIn(rounds.at(-1), id),
  }));
  return totals
    .toSorted((a, b) => b.points - a.points)
    .map((total) =>
      StandingSchema.parse({
        ...total,
        rank: 1 + totals.filter((other) => other.points > total.points).length,
      }),
    );
}

export function awards(teams: readonly Contestant[], rounds: readonly Round[]) {
  const bids = rounds.flatMap((round) =>
    round.teams.flatMap((team) =>
      team.placedBid === null
        ? []
        : [
            {
              ...team,
              bid: team.placedBid,
              closeness: closeness(round.price, team.placedBid),
              title: round.title,
              price: round.price,
            },
          ],
    ),
  );
  const [bestBid] = bids.toSorted((a, b) => b.closeness - a.closeness);
  const tendencies = teams
    .flatMap(({ id, name }) => {
      const own = bids.filter(({ teamId }) => teamId === id);
      if (own.length === 0) {
        return [];
      }
      const meanLog = own.reduce((sum, { bid, price }) => sum + Math.log(bid / price), 0);
      return [{ name, percent: Math.round((Math.exp(meanLog / own.length) - 1) * 100) }];
    })
    .toSorted((a, b) => b.percent - a.percent);
  const optimist = tendencies.at(0);
  const pessimist = tendencies.at(-1);
  return AwardsSchema.parse({
    bestBid: bestBid ?? null,
    optimist: optimist !== undefined && optimist.percent > 0 ? optimist : null,
    pessimist: pessimist !== undefined && pessimist.percent < 0 ? pessimist : null,
  });
}
