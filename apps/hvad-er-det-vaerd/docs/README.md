# hvad-er-det-vaerd

"Hvad er det værd?" is a party quiz: teams guess the asking price of things for sale on dba.dk, on their phones. The interface is in Danish.

## Pages

- `/` and `/spil/<code>`: a team joins with the game code, a name and an emoji, then bids. Names and emojis are unique within a game. One phone per team. It shows only what is needed to bid; the item is on the shared screen.
- `/tv`: asks for the game code, then opens `/tv/<code>`, the shared screen of that game (the same page as `/skaerm/<code>`). The host page shows the full address while teams join. Several games can run at once, each with its own code, screen and teams.
- `/skaerm/<code>`: the shared screen (TV). Shows the QR code while teams join, then each item with a map of where it is for sale, who has bid, and the price with the bids. The scores only appear at the end. It has no controls and needs no login.
- `/vaert`: the host's pages, behind the host password: quizzes, the quiz editor and the controls of each game. The controls are made for a phone, with the main button at the bottom.

## Animations

Cards are dealt, and turn over when there is something to show: on the shared screen and the phone when a team has bid, at each reveal, and for the winners at the end. The host sets the pace: nothing is revealed on a timer. While a team waits, tapping its phone sends its emoji flying up the shared screen; taps go over the open WebSocket and are throttled on both sides. Taps within a second of each other form a chain, and the emojis per tap follow the Fibonacci sequence up to 21. They are plain CSS in `src/app/styles.css`; `TurningCard` is the two-sided card. Devices set to reduced motion get none of them.

## Videos

An item can have one YouTube video, set in the editor or with the MCP tool `update_item`. While the item is open or closed for bids, the host's controls have buttons to play it (again) and stop it. It fills the shared screen and disappears when it ends, when the host stops it, or when the host moves on. A Blændet item keeps its video hidden until its results are out.

It is an embedded player, so the shared screen needs access to YouTube, which may show ads. Browsers only play sound on a page that someone has clicked: typing the code at `/tv` counts. Otherwise the shared screen asks for a click while such an item is shown. If the video is played anyway, it starts without sound, and a click or key press on the shared screen restarts it with sound.

## A game

Starting a game copies the quiz, so later edits only affect new games. The host presses one button through each item: bidding, closed, revealed. After the price, each press turns one bid, from the worst to the best. Then each side quest slides in next to the price results, and its guesses are turned the same way. At the end, each press turns one winner card. One more press shrinks the winners to the top of the shared screen and shows the items of the evening below: a loop of cards that scrolls by itself, each with the photo, the price and every team’s bid, best first. A bid changed by a token shows the original struck through. "Vis resten på én gang" turns the rest of the current group. While bidding, teams can change their bid, and the host can start a 30-second countdown. A closed round can be reopened until the price is shown. The host can also step to the previous or next item at any time, also from the final standings. Each item keeps its bids and its state (open, closed or revealed), so a skipped item can be played later. Items whose price was never shown give no points, and their price stays hidden. Teams can join late; an item they did not bid on gives 0 points.

There are three separate scores:

- **Afstand** (distance): `1000 × smaller / larger` of the bid and the price, so half and double the price both give 500.
- **Placering** (placement): bids are ranked by how many kroner they are off. With N teams the closest gets N × 100 points, the next (N − 1) × 100, and so on. Equal distances share a rank. N counts every team in the game, so the points of earlier rounds shift when a team joins or is removed.
- **Sidequests**: extra number questions about an item, such as its weight or build year. With N teams the closest gets N points, the next N − 1, on its own scoreboard, which only appears if the quiz has side quests.

Because Afstand goes by ratio and Placering by kroner, the closest bid in kroner can get fewer distance points than the runner-up.

## Reveal

The host decides the pace. After bidding closes, the shared screen shows the item with a question mark; the next press turns the price, and then each bid. A side quest works the same way: first the question, then the answer, then each guess.

Going to an item that has been played shows its own page first, closed for bids. The next press brings back its results as they were left. Its scores count all along.

An item's description is only for the host, who reads it aloud from the control page. It comes from `/api/host/games/:code/notes`, never from the live game data that phones and screens receive.

## Mechanics

Each item in a quiz lists its mechanics (`mechanics`), chosen in the editor or with the MCP tool `set_mechanics`. The first time a mechanic appears, the shared screen explains it before the item is shown. Mechanics never affect Sidequests. The texts are in `src/shared/lib/mechanics.ts`.

Cards, on that item only:

- **Blændet** (`blind`): no photos and no map until the reveal. The players only hear the host read the description.
- **Navnløs** (`untitled`): only the photos. No title and no map until the reveal, where the title and photo are shown. The host page marks the description as secret and keeps showing it after the reveal, so the host can read it then.
- **Striptease** (`striptease`): the photo is uncovered in 10 strips over 40 seconds, then bidding closes. A bid is worth 200 % at first and 10 percentage points less for each strip gone.
- **Baller** (`baller`): a bid below the price gives 0 points and ranks after every other bid.
- **Lykkehjulet** (`wheel`): spun after bidding closes and before the price: double, triple or half points, or reversed (the worst bid wins). It is explained when it appears, not beforehand.

From that item on:

- **Timeglasset** (`hourglass`): the host can turn it during bidding. Each bid placed or changed afterwards loses 5 % of its points per second since the turn. It does not close the bidding.
- **Tokens**, used once per game by each team, and at most one per item: **High-roller** (triple points), **Backstabber** (steals half of a team's points for the item; three or more thieves share all of them), **Kastrering** (cuts the last digit off a team's bid) and **Lureren** (sees a team's bid live). The shared screen announces who played a token but not the target, which only shows at the reveal. Lureren is announced without a name.

An item is scored in this order: Kastrering, ranking (with Baller and a reversed wheel), then the factors from time, wheel and High-roller multiplied together, then Backstabber. A bid's time factor is stored when it is placed; `src/shared/api/worth.ts` computes it for both the server and the live display.

## Editing with an agent (MCP)

`/mcp` is an MCP server (streamable HTTP, stateless) with tools to search DBA and to create, fill, reorder and edit quizzes. It uses the host password as bearer token:

```sh
claude mcp add --transport http hvad-er-det-vaerd https://<host>/mcp --header "Authorization: Bearer <host password>"
```

The editor and MCP send the same small changes (`QuizChangeSchema`), so a person and an agent can edit one quiz together. The editor shows an agent's changes within 3 seconds. Deleting a whole quiz is only possible in the editor.

## Backend

A Cloudflare Worker (`server/worker.ts`) sends `/api` and `/mcp` to one Durable Object, `Hall`, which keeps quizzes, games and images in its SQLite storage and pushes the game to every phone and screen over WebSockets. `src/shared/api/contract.ts` holds the schemas both sides use.

- Everything under `/api/host` and `/mcp` requires `Authorization: Bearer <HOST_PASSWORD>`. Without a configured password, all of it is refused. Use a long, random ASCII password: there is no limit on attempts.
- A team gets a secret token when it joins, and bids with it. Anyone with the game code can join or watch.
- `viewGame` builds what players and screens receive. It never contains the price, the side quest answers, the DBA link or other teams' bids and guesses before the host turns them; `server/game.test.ts` checks this.
- Images are copied from DBA, because their original addresses lead to the listing. They are never deleted, since older games may use them.

`server/dba.ts` reads the structured data (JSON-LD) in DBA's pages, both marketplace listings (`/recommerce/…`) and boats and vehicles (`/mobility/…`). The text comes from the page itself, because the structured data shortens it. It fetches only listings and searches on dba.dk, keeps only the postcode and town of an address, removes phone numbers and email addresses from the text, and refuses listings without a price. If imports stop working, DBA has probably changed its pages, or blocks Cloudflare; items can still be added by hand.

## Map

The shared screen places an item by the postcode in its location, so no map service is called during a game. `src/pages/screen/lib/denmark.json` holds the outline and the postcodes, already projected onto the drawing. Without a known postcode, the card shows only the location's name.

The outline is from [Natural Earth](https://www.naturalearthdata.com) (public domain). The postcodes are from [GeoNames](https://www.geonames.org), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and were projected and rounded.

## Development

Put `HOST_PASSWORD=<anything>` in `.dev.vars`, then run `moon run hvad-er-det-vaerd:dev`.

## Deploy

The site has two addresses. `hvad-er-det-vaerd` (`wrangler.jsonc`) is the app; `hedv` (`wrangler.short-address.jsonc`) is a small Worker that forwards everything to it, so both share the same games, quizzes and password. A browser keeps its login and team per address.

`moon ci` deploys on pushes to `main`, using the repository secret `CLOUDFLARE_API_TOKEN`; pull requests do a dry run. To deploy by hand, run `pnpm exec wrangler login` in this directory, then `moon run hvad-er-det-vaerd:deploy`. Set the host password once with `pnpm exec wrangler secret put HOST_PASSWORD`.

A page that was opened before a deploy may not understand the game's new states. When it receives one, it reloads itself, at most once every 30 seconds.
