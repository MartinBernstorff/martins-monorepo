import { expect, test } from "vitest";

import {
  BidSchema,
  HostCommandSchema,
  ItemIdSchema,
  ItemDraftSchema,
  NewTeamSchema,
  PlaySchema,
  QuestIdSchema,
  QuizChangeSchema,
  QuizTitleSchema,
  TeamIdSchema,
  TeamTokenSchema,
  TimestampSchema,
  VideoLinkSchema,
} from "../src/shared/api/contract.ts";
import type { HostAction, TeamToken } from "../src/shared/api/contract.ts";
import {
  addTeam,
  applyHostCommand,
  closeIfExpired,
  GameSchema,
  newGame,
  placeBid,
  playToken,
  randomCode,
  viewGame,
} from "./game.ts";
import type { Game } from "./game.ts";
import { applyQuizChange, newQuiz } from "./quiz.ts";

const EMOJIS = ["🦆", "🐙", "🦄", "🦖"];
const now = TimestampSchema.parse(1000);
const later = TimestampSchema.parse(100_000);

function advance(game: Game) {
  const command = HostCommandSchema.parse({ ...game, action: "advance" });
  return applyHostCommand(game, command, now);
}

function press(game: Game, action: HostAction) {
  return applyHostCommand(game, HostCommandSchema.parse({ ...game, action }), now);
}

function turnAll(game: Game) {
  return viewGame(game, null, now).hiddenCards > 0 ? press(game, "reveal-all") : game;
}

function reveal(bidding: Game) {
  return turnAll(advance(advance(bidding)));
}

function startGame(
  prices: readonly number[],
  names: readonly string[],
  sideQuests: unknown = [],
  mechanics: unknown = [],
  video: unknown = null,
) {
  const quiz = prices.reduce(
    (built, price) =>
      applyQuizChange(built, {
        type: "add-item",
        item: ItemDraftSchema.parse({
          title: "Lampe",
          description: "",
          location: "2630 Taastrup",
          price,
          images: [],
          video,
          sideQuests,
          mechanics,
          sourceUrl: "https://www.dba.dk/recommerce/forsale/item/1",
        }),
      }),
    newQuiz(QuizTitleSchema.parse("Nytår")),
  );
  let game = newGame(quiz, randomCode(), now);
  const tokens = names.map((name, index) => {
    const added = addTeam(game, NewTeamSchema.parse({ name, emoji: EMOJIS[index] }));
    ({ game } = added);
    return added.team.token;
  });
  return { game: advance(game), tokens };
}

function bidAll(game: Game, tokens: readonly TeamToken[], bids: readonly number[]) {
  return bids.reduce((current, bid, index) => {
    const token = TeamTokenSchema.parse(tokens[index]);
    return placeBid(current, BidSchema.parse({ token, amount: bid, guesses: [] }), now);
  }, game);
}

function firstTeam(game: Game) {
  return TeamIdSchema.parse(game.teams[0]?.id);
}

test("no view shows the price, the listing or other teams' bids before the reveal", () => {
  const { game, tokens } = startGame([987_654], ["A", "B"]);
  const bidding = bidAll(game, tokens, [5, 55_555]);
  for (const hidden of [bidding, advance(bidding)]) {
    const view = JSON.stringify(viewGame(hidden, firstTeam(hidden), now));
    expect(view).not.toMatch(/987654|55555|dba\.dk/u);
  }
  expect(JSON.stringify(viewGame(reveal(bidding), null, now))).toContain("987654");
});

test("scores distance by ratio and placement by kroner", () => {
  const { game, tokens } = startGame([100], ["Half", "Double", "Close", "Silent"]);
  const view = viewGame(reveal(bidAll(game, tokens, [50, 200, 90])), null, now);
  expect(view.distance.map(({ name, points }) => [name, points])).toStrictEqual([
    ["Close", 900],
    ["Half", 500],
    ["Double", 500],
    ["Silent", 0],
  ]);
  expect(view.placement.map(({ name, points }) => [name, points])).toStrictEqual([
    ["Close", 400],
    ["Half", 300],
    ["Double", 200],
    ["Silent", 0],
  ]);
});

test("equally close bids share the placement", () => {
  const { game, tokens } = startGame([100], ["Low", "High", "Far"]);
  const view = viewGame(reveal(bidAll(game, tokens, [90, 110, 300])), null, now);
  expect(view.placement.map(({ points }) => points)).toStrictEqual([300, 300, 100]);
});

test("a new bid replaces the old one, and no bid counts after closing", () => {
  const { game, tokens } = startGame([100], ["A"]);
  const rebid = bidAll(bidAll(game, tokens, [10]), tokens, [20]);
  expect(viewGame(rebid, firstTeam(rebid), now).you?.bid).toBe(20);
  expect(() => bidAll(advance(rebid), tokens, [30])).toThrow("lukket");
});

test("the countdown closes the round", () => {
  const { game } = startGame([100], ["A"]);
  const command = HostCommandSchema.parse({ ...game, action: "countdown" });
  const counting = applyHostCommand(game, command, now);
  expect(closeIfExpired(counting, now).phase).toBe("bidding");
  expect(closeIfExpired(counting, later).phase).toBe("closed");
});

test("pressing a host button twice only counts once", () => {
  const { game } = startGame([100], ["A"]);
  const command = HostCommandSchema.parse({ ...game, action: "advance" });
  const closed = applyHostCommand(game, command, now);
  expect(() => applyHostCommand(closed, command, now)).toThrow("allerede");
});

test("a finished game has awards", () => {
  const { game, tokens } = startGame([100], ["Low", "High"]);
  const finished = advance(reveal(bidAll(game, tokens, [50, 110])));
  expect(viewGame(finished, null, now).awards).toMatchObject({
    bestBid: { name: "High", bid: 110 },
    optimist: { name: "High", percent: 10 },
    pessimist: { name: "Low", percent: -50 },
  });
});

test("team names and emojis are unique", () => {
  const { game } = startGame([100], ["Ærterne"]);
  const join = (name: string, emoji: string) => addTeam(game, NewTeamSchema.parse({ name, emoji }));
  expect(() => join("ærterne", "🐙")).toThrow("taget");
  expect(() => join("Bønnerne", "🦆")).toThrow("emoji");
  expect(join("Bønnerne", "🐙").team.emoji).toBe("🐙");
});

test("side quests are revealed one at a time and scored on their own", () => {
  const questId = QuestIdSchema.parse(crypto.randomUUID());
  const quests = [{ id: questId, question: "Hvor lang er den?", unit: "cm", answer: 777.5 }];
  const { game, tokens } = startGame([100], ["Far", "Near", "Silent"], quests);
  const guessed = [5, 700].reduce((current, value, index) => {
    const guesses = [{ questId, value }];
    const token = tokens[index];
    return placeBid(current, BidSchema.parse({ token, amount: null, guesses }), now);
  }, game);
  const priceShown = advance(advance(guessed));
  const hidden = viewGame(priceShown, null, now);
  expect(hidden.item?.sideQuests).toMatchObject([{ question: "Hvor lang er den?", unit: "cm" }]);
  expect(JSON.stringify(hidden)).not.toContain("777.5");

  const questShown = turnAll(advance(turnAll(priceShown)));
  const view = viewGame(questShown, null, now);
  expect(view.phase).toBe("revealed");
  expect(view.rounds[0]?.quests[0]).toMatchObject({ answer: 777.5 });
  expect(view.sideQuests?.map(({ name, points }) => [name, points])).toStrictEqual([
    ["Near", 3],
    ["Far", 2],
    ["Silent", 0],
  ]);
  expect(view.placement.map(({ points }) => points)).toStrictEqual([0, 0, 0]);
  expect(advance(questShown).phase).toBe("finished");
});

test("quizzes without side quests have no such competition", () => {
  expect(viewGame(startGame([100], ["A"]).game, null, now).sideQuests).toBeNull();
});

test("going back keeps the scores, the bids and the revealed prices", () => {
  const { game, tokens } = startGame([100, 200], ["A", "B"]);
  const first = reveal(bidAll(game, tokens, [90, 50]));
  const second = bidAll(advance(first), tokens, [150]);
  const back = press(second, "previous");
  const page = viewGame(back, null, now);
  expect(page).toMatchObject({ phase: "closed", itemNumber: 1, hasResults: true, round: null });
  expect(page.distance).toMatchObject([
    { name: "A", points: 900 },
    { name: "B", points: 500 },
  ]);
  expect(() => press(back, "reopen")).toThrow("allerede vist");
  expect(viewGame(advance(back), null, now)).toMatchObject({
    phase: "revealed",
    hiddenCards: 0,
    round: { price: 100 },
  });
  const again = press(back, "next");
  expect(viewGame(again, firstTeam(again), now)).toMatchObject({
    phase: "bidding",
    itemNumber: 2,
    you: { bid: 150 },
  });
  const revealedBoth = reveal(again);
  const view = viewGame(advance(press(revealedBoth, "previous")), null, now);
  expect(view.round?.price).toBe(100);
  expect(view.distance).toMatchObject([
    { name: "A", points: 1650 },
    { name: "B", points: 500 },
  ]);
});

test("an unanswered price is neither scored nor sent after leaving the item", () => {
  const { game, tokens } = startGame([987_654, 200], ["A"]);
  const asked = advance(advance(bidAll(game, tokens, [55_555])));
  const back = press(press(asked, "next"), "previous");
  for (const left of [press(asked, "next"), back]) {
    expect(JSON.stringify(viewGame(left, null, now))).not.toMatch(/987654|55555/u);
  }
  expect(viewGame(advance(back), null, now)).toMatchObject({
    phase: "revealed",
    round: { price: null, hiddenBids: 1 },
  });
});

test("a skipped item stays hidden and unscored until it is played", () => {
  const { game, tokens } = startGame([987_654, 200], ["A", "B"]);
  const finished = advance(reveal(bidAll(press(game, "next"), tokens, [200, 100])));
  expect(finished.phase).toBe("finished");
  expect(JSON.stringify(viewGame(finished, null, now))).not.toContain("987654");
  const skipped = press(press(finished, "previous"), "previous");
  expect(viewGame(skipped, null, now)).toMatchObject({ phase: "bidding", itemNumber: 1 });
  const played = reveal(bidAll(skipped, tokens, [987_654]));
  expect(viewGame(played, null, now).distance[0]).toMatchObject({ name: "A", points: 2000 });
});

test("leaving an item stops its countdown", () => {
  const { game } = startGame([100, 200], ["A"]);
  const left = press(press(game, "countdown"), "next");
  expect(closeIfExpired(left, later).phase).toBe("bidding");
  expect(closeIfExpired(press(left, "previous"), later).phase).toBe("bidding");
});

test("the host cannot step outside the quiz", () => {
  const { game } = startGame([100], ["A"]);
  expect(() => press(game, "previous")).toThrow("retning");
  expect(() => press(game, "next")).toThrow("retning");
});

test("an item comes back exactly as it was left", () => {
  const questId = QuestIdSchema.parse(crypto.randomUUID());
  const quests = [{ id: questId, question: "Vægt?", unit: "kg", answer: 5 }];
  const { game, tokens } = startGame([100, 200], ["A"], quests);
  const token = TeamTokenSchema.parse(tokens[0]);
  const guessed = placeBid(
    game,
    BidSchema.parse({ token, amount: 100, guesses: [{ questId, value: 5 }] }),
    now,
  );
  const back = advance(press(advance(turnAll(advance(reveal(guessed)))), "previous"));
  const view = viewGame(back, null, now);
  expect(view.hiddenCards).toBe(0);
  expect(view.round?.quests).toMatchObject([{ answer: 5, teams: [{ name: "A", guess: 5 }] }]);
  expect(view.sideQuests?.[0]?.points).toBe(1);
});

test("games saved before items kept their state still count the earlier items", () => {
  const { game, tokens } = startGame([100, 200], ["A"]);
  const { visits: _visits, ...old } = advance(reveal(bidAll(game, tokens, [100])));
  expect(viewGame(GameSchema.parse(old), null, now).distance[0]?.points).toBe(1000);
});

test("the host turns the bids one at a time, from the worst to the best", () => {
  const { game, tokens } = startGame([100], ["Best", "Worst", "Middle", "Silent"]);
  let current = advance(advance(advance(bidAll(game, tokens, [101, 7777, 150]))));
  const names = () => viewGame(current, null, now).round?.teams.map(({ name }) => name);
  expect(names()).toStrictEqual(["Silent"]);
  expect(JSON.stringify(viewGame(current, null, now))).not.toMatch(/:(?:7777|101)[,}]/u);
  current = advance(current);
  expect(names()).toStrictEqual(["Worst", "Silent"]);
  current = advance(current);
  expect(names()).toStrictEqual(["Middle", "Worst", "Silent"]);
  expect(current.phase).toBe("revealed");
  current = advance(current);
  expect(viewGame(current, null, now)).toMatchObject({ hiddenCards: 0, round: { hiddenBids: 0 } });
  expect(names()?.[0]).toBe("Best");
  expect(advance(current).phase).toBe("finished");
});

test("the price waits for the host, also when nobody has bid", () => {
  const { game, tokens } = startGame([987_654], ["A", "B"]);
  for (const bidding of [game, bidAll(game, tokens, [55_555, 44_444])]) {
    const asked = advance(advance(bidding));
    const view = viewGame(asked, null, now);
    expect(view).toMatchObject({ phase: "revealed", round: { title: "Lampe", price: null } });
    expect(JSON.stringify(view)).not.toMatch(/987654|55555|44444/u);
    expect(viewGame(advance(asked), null, now).round?.price).toBe(987_654);
  }
});

test("players and screens never receive the description", () => {
  const { game } = startGame([100], ["A"]);
  const items = game.items.map((item) => ({ ...item, description: "Værtens hemmelighed" }));
  const described = GameSchema.parse({ ...game, items });
  expect(JSON.stringify(viewGame(described, firstTeam(described), now))).not.toContain("hemmelig");
});

test("the guesses of a side quest are turned one at a time", () => {
  const questId = QuestIdSchema.parse(crypto.randomUUID());
  const quests = [{ id: questId, question: "Vægt?", unit: "kg", answer: 5 }];
  const { game, tokens } = startGame([100], ["Near", "Far"], quests);
  const guessed = [6, 4321].reduce(
    (current, value, index) =>
      placeBid(
        current,
        BidSchema.parse({ token: tokens[index], amount: null, guesses: [{ questId, value }] }),
        now,
      ),
    game,
  );
  const asked = advance(reveal(guessed));
  const question = viewGame(asked, null, now).round?.quests[0];
  expect(question).toMatchObject({ question: "Vægt?", answer: null, hiddenGuesses: 2, teams: [] });
  const shown = advance(asked);
  const view = viewGame(shown, null, now);
  expect(view.round?.quests[0]).toMatchObject({ answer: 5, hiddenGuesses: 2, teams: [] });
  expect(JSON.stringify(view)).not.toContain("4321");
  expect(viewGame(advance(shown), null, now).round?.quests[0]?.teams).toMatchObject([
    { name: "Far" },
  ]);
});

test("the host turns the winners one at a time", () => {
  const { game, tokens } = startGame([100], ["A"]);
  const finished = advance(reveal(bidAll(game, tokens, [100])));
  expect(viewGame(finished, null, now).hiddenCards).toBe(2);
  const done = advance(advance(finished));
  expect(viewGame(done, null, now)).toMatchObject({ hiddenCards: 0, isHistoryShown: false });
  expect(() => press(done, "reveal-all")).toThrow("vist");
});

test("the items of the evening come after the winners, on their own press", () => {
  const { game, tokens } = startGame([100], ["A"]);
  const finished = advance(reveal(bidAll(game, tokens, [70])));
  const winners = press(finished, "reveal-all");
  expect(viewGame(winners, null, now).isHistoryShown).toBe(false);
  const history = advance(winners);
  expect(viewGame(history, null, now)).toMatchObject({
    hiddenCards: 0,
    isHistoryShown: true,
    rounds: [{ title: "Lampe", price: 100, teams: [{ name: "A", bid: 70 }] }],
  });
  expect(() => advance(history)).toThrow("slut");
});

const SECOND = 1000;
const after = (seconds: number) => TimestampSchema.parse(now + seconds * SECOND);

function bidAt(game: Game, token: TeamToken | undefined, amount: number, seconds: number) {
  return placeBid(game, BidSchema.parse({ token, amount, guesses: [] }), after(seconds));
}

function play(game: Game, token: TeamToken | undefined, card: string, target = -1) {
  const targetId = game.teams[target]?.id ?? null;
  return playToken(game, PlaySchema.parse({ token, play: card, targetId }));
}

function startWith(mechanics: readonly string[], names: readonly string[], prices = [100]) {
  const { game, tokens } = startGame(prices, names, [], mechanics);
  return { game: skipIntro(game), tokens };
}

function skipIntro(game: Game): Game {
  return game.phase === "intro" ? skipIntro(advance(game)) : game;
}

function results(game: Game) {
  const teams = viewGame(reveal(game), null, now).round?.teams ?? [];
  return Object.fromEntries(
    teams.map(({ name, bid, distancePoints, placementPoints }) => [
      name,
      [bid, distancePoints, placementPoints],
    ]),
  );
}

test("each new mechanic is introduced once, before the item is shown", () => {
  const { game } = startGame([100, 200], ["A"], [], ["baller", "hourglass"]);
  const view = viewGame(game, null, now);
  expect(view).toMatchObject({ phase: "intro", introduction: "baller", item: null });
  const second = advance(game);
  expect(viewGame(second, null, now).introduction).toBe("hourglass");
  const bidding = advance(second);
  expect(bidding.phase).toBe("bidding");
  expect(press(bidding, "next").phase).toBe("bidding");
});

test("the hourglass costs 5 % a second, but only for bids placed after it was turned", () => {
  const { game, tokens } = startWith(["hourglass"], ["Quick", "Slow", "Asleep"]);
  const turned = press(bidAt(game, tokens[0], 100, 0), "hourglass");
  const bids = bidAt(bidAt(turned, tokens[1], 100, 10), tokens[2], 100, 20);
  expect(results(bids)).toStrictEqual({
    Quick: [100, 1000, 300],
    Slow: [100, 500, 150],
    Asleep: [100, 0, 0],
  });
  expect(() => press(turned, "hourglass")).toThrow("lige nu");
});

test("confirming the same bid keeps its time, changing it does not", () => {
  const { game, tokens } = startWith(["hourglass"], ["Same", "Changed"]);
  const turned = press(bidAt(bidAt(game, tokens[0], 100, 0), tokens[1], 90, 0), "hourglass");
  const bids = bidAt(bidAt(turned, tokens[0], 100, 10), tokens[1], 100, 10);
  expect(results(bids)).toStrictEqual({ Same: [100, 1000, 200], Changed: [100, 500, 100] });
});

test("a striptease rewards early bids and closes by itself", () => {
  const { game, tokens } = startWith(["striptease"], ["First", "Last"]);
  const bids = bidAt(bidAt(game, tokens[0], 100, 0), tokens[1], 100, 39);
  expect(results(bids)).toStrictEqual({ First: [100, 2000, 400], Last: [100, 1100, 220] });
  expect(closeIfExpired(bids, after(39)).phase).toBe("bidding");
  expect(closeIfExpired(bids, after(40)).phase).toBe("closed");
});

test("a blind item sends neither photos nor the location", () => {
  const { game } = startWith(["blind"], ["A"]);
  expect(viewGame(game, null, now).item).toMatchObject({ location: "", images: [] });
});

test("an untitled item sends only its photos until it is revealed", () => {
  const { game } = startWith(["untitled"], ["A"]);
  const title = game.items[0]?.title;
  const images = game.items[0]?.images;
  const closed = advance(game);
  for (const hidden of [game, closed]) {
    const view = viewGame(hidden, null, now);
    expect(view.item).toMatchObject({ title: null, location: "", images });
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(title));
  }
  expect(viewGame(advance(closed), null, now).round?.title).toBe(title);
});

test("a baller gets nothing below the price, and the closest bid above it wins", () => {
  const { game, tokens } = startWith(["baller"], ["Under", "Over", "Exact"]);
  expect(results(bidAll(game, tokens, [99, 200, 100]))).toStrictEqual({
    Exact: [100, 1000, 300],
    Over: [200, 500, 200],
    Under: [99, 0, 0],
  });
});

test("the wheel is spun after the bids and changes the points", () => {
  const { game, tokens } = startWith(["wheel"], ["Close", "Far"]);
  const closed = advance(bidAll(game, tokens, [100, 200]));
  const wheel = advance(closed);
  expect(viewGame(wheel, null, now)).toMatchObject({ phase: "wheel", wheel: null, round: null });
  const spun = advance(wheel);
  expect(spun.wheels).toHaveLength(1);
  const pointsWith = (outcome: "double" | "half" | "reversed") => {
    const itemId = ItemIdSchema.parse(spun.items[0]?.id);
    const rigged = { ...spun, wheels: [{ itemId, outcome }] };
    const teams = viewGame(turnAll(advance(rigged)), null, now).round?.teams;
    return teams?.map((team) => [team.name, team.distancePoints, team.placementPoints]);
  };
  expect(pointsWith("double")).toStrictEqual([
    ["Close", 2000, 400],
    ["Far", 1000, 200],
  ]);
  expect(pointsWith("half")).toStrictEqual([
    ["Close", 500, 100],
    ["Far", 250, 50],
  ]);
  expect(pointsWith("reversed")).toStrictEqual([
    ["Far", 500, 200],
    ["Close", 0, 100],
  ]);
});

test("a backstabber steals half, also of a high-roller's tripled points", () => {
  const { game, tokens } = startWith(["high-roller", "backstabber"], ["Roller", "Thief"]);
  const bids = bidAll(game, tokens, [100, 200]);
  const played = play(play(bids, tokens[0], "high-roller"), tokens[1], "backstabber", 0);
  expect(results(played)).toStrictEqual({ Roller: [100, 1500, 300], Thief: [200, 2000, 400] });
});

test("several thieves share the loot and never take more than there is", () => {
  const { game, tokens } = startWith(["backstabber"], ["Victim", "A", "B", "C"]);
  const played = [1, 2, 3].reduce(
    (current, thief) => play(current, tokens[thief], "backstabber", 0),
    bidAll(game, tokens, [100]),
  );
  expect(results(played)).toStrictEqual({
    Victim: [100, 1, 1],
    A: [null, 333, 133],
    B: [null, 333, 133],
    C: [null, 333, 133],
  });
});

test("castration cuts the last digit, and the victim only finds out at the reveal", () => {
  const { game, tokens } = startWith(["castration"], ["Victim", "Surgeon"], [12_000]);
  const played = play(bidAll(game, tokens, [12_000, 9000]), tokens[1], "castration", 0);
  const victimView = viewGame(played, firstTeam(played), now);
  expect(victimView.you?.bid).toBe(12_000);
  expect(victimView.plays).toStrictEqual([{ token: "castration", name: "Surgeon", emoji: "🐙" }]);
  expect(viewGame(reveal(played), null, now).round?.teams).toMatchObject([
    { name: "Surgeon", bid: 9000 },
    { bid: 1200, placedBid: 12_000, marks: [{ token: "castration", by: "🐙" }] },
  ]);
});

test("only the peeper sees the other team's bid, and nobody sees who is peeping", () => {
  const { game, tokens } = startWith(["peeper"], ["Victim", "Peeper"]);
  const played = play(bidAll(game, tokens, [7777]), tokens[1], "peeper", 0);
  const peeper = TeamIdSchema.parse(played.teams[1]?.id);
  expect(viewGame(played, peeper, now).you?.peek).toMatchObject({ name: "Victim", bid: 7777 });
  const shared = viewGame(played, null, now);
  expect(shared.plays).toStrictEqual([{ token: "peeper", name: null, emoji: null }]);
  expect(JSON.stringify(shared)).not.toContain("7777");
});

test("a token works once, one per item, and only when it is unlocked", () => {
  const { game, tokens } = startWith(["high-roller", "peeper"], ["A", "B"], [100, 200]);
  const played = play(game, tokens[0], "high-roller");
  expect(() => play(played, tokens[0], "peeper", 1)).toThrow("én pr. ting");
  const second = press(played, "next");
  expect(() => play(second, tokens[0], "high-roller")).toThrow("allerede");
  expect(() => play(second, tokens[0], "backstabber", 1)).toThrow("lige nu");
  expect(() => play(second, tokens[0], "peeper", 0)).toThrow("andet hold");
  expect(viewGame(second, firstTeam(second), now).you?.tokens).toStrictEqual([
    { token: "high-roller", isUsed: true },
    { token: "peeper", isUsed: false },
  ]);
});

test("the host can play, replay and stop an item's video", () => {
  const { game } = startGame([100, 200], ["A"], [], [], "re_eQLZhKvQ");
  expect(viewGame(game, null, now)).toMatchObject({
    item: { video: "re_eQLZhKvQ" },
    videoStartedAt: null,
  });
  const playing = press(game, "play-video");
  expect(viewGame(playing, null, now).videoStartedAt).toBe(now);
  const command = HostCommandSchema.parse({ ...playing, action: "play-video" });
  expect(viewGame(applyHostCommand(playing, command, later), null, later).videoStartedAt).toBe(
    later,
  );
  expect(viewGame(press(playing, "stop-video"), null, now).videoStartedAt).toBeNull();
});

test("a video stops when the host moves on", () => {
  const { game } = startGame([100, 200], ["A"], [], [], "re_eQLZhKvQ");
  const playing = press(game, "play-video");
  expect(advance(playing).videoStartedAt).toBeNull();
  expect(press(playing, "next").videoStartedAt).toBeNull();
});

test("a video needs an item that has one and is not blind", () => {
  const without = startGame([100], ["A"]).game;
  expect(() => press(without, "play-video")).toThrow("ingen video");
  const blind = advance(startGame([100], ["A"], [], ["blind"], "re_eQLZhKvQ").game);
  expect(viewGame(blind, null, now).item?.video).toBeNull();
  expect(() => press(blind, "play-video")).toThrow("ingen video");
});

test("games saved before videos existed still load", () => {
  const { game } = startGame([100], ["A"]);
  const { videoStartedAt: _started, items, ...saved } = game;
  const old = { ...saved, items: items.map(({ video: _video, ...item }) => item) };
  expect(GameSchema.parse(old)).toMatchObject({ videoStartedAt: null, items: [{ video: null }] });
});

test.each([
  "https://www.youtube.com/watch?v=re_eQLZhKvQ",
  "https://www.youtube.com/watch?list=abc&v=re_eQLZhKvQ&t=3",
  "https://youtu.be/re_eQLZhKvQ?si=x",
  "https://www.youtube.com/shorts/re_eQLZhKvQ",
  "re_eQLZhKvQ",
])("reads the video from %s", (link) => {
  expect(VideoLinkSchema.parse(link)).toBe("re_eQLZhKvQ");
});

test("refuses links that are not to a YouTube video", () => {
  expect(VideoLinkSchema.safeParse("https://example.com/?v=re_eQLZhKvQ").success).toBe(false);
});

test("changing another field keeps an item's video", () => {
  const { game } = startGame([100], ["A"], [], [], "re_eQLZhKvQ");
  const [item] = game.items;
  const quiz = { ...newQuiz(QuizTitleSchema.parse("Nytår")), items: game.items };
  const itemId = ItemIdSchema.parse(item?.id);
  const change = (fields: unknown) =>
    applyQuizChange(quiz, QuizChangeSchema.parse({ type: "update-item", itemId, fields })).items[0]
      ?.video;
  expect(change({ title: "Fisk" })).toBe("re_eQLZhKvQ");
  expect(change({ video: null })).toBeNull();
});
