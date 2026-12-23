# Count Lab

Count Lab is a responsive, casino-style blackjack and Hi-Lo card-counting trainer built
with React and Vite. The table uses six decks, dealer hits soft 17, blackjack pays 3:2,
insurance pays 2:1, and late surrender is available.

Play the current build at [hguan-dev.github.io/counting](https://hguan-dev.github.io/counting/).

## Game features

- One or two independently wagered spots, with splitting and resplitting up to four hands.
- Hit, stand, double face up, double face down with a peel reveal, split, late surrender,
  insurance, and per-hand even money.
- Self-hosted SVG card faces, overlapping casino-style layouts, chip stacks, sounds,
  reshuffle animation, fullscreen mode, and responsive mobile sizing.
- Practice bankroll reloads and wagers from $25 to $10,000 in $25 increments.
- Same-bet next round and detailed CSV session logs.
- Cards are dealt at 0.8 seconds each by default, for the player, the dealer, and every
  companion seat, so there is time to count. Deal speed is adjustable in Settings.

## Training and analytics

- Basic strategy and Hi-Lo deviation charts that follow the table rules in Settings: H17
  or S17, with or without late surrender. Indices follow Blackjack Apprenticeship's
  six-deck H17 and S17 charts and cover surrender, hard totals, doubles, soft doubles,
  pair splits, insurance, and even money. The same index set grades play at the table.
- Strategy Guard warns before an off-strategy play. Its hint reveals and highlights the
  count-adjusted recommendation.
- A $25-unit bet ramp: $25 through TC +1, $50 at +2, $100 at +3, $150 at +4, and $200
  at +5 or higher.
- Optional running count, true count, and estimated decks-remaining display.
- Live realized session P&L reconciled to stack minus starting bankroll and reloads,
  with unresolved wagers excluded, plus strategy accuracy from graded decisions.
- A per-settled-hand cumulative P&L chart with true count on a labeled independent axis.
- A strategy quiz that deals only close calls and count deviations, the spots where
  the best play beats the next best by less than 0.08 units.

Asking for a hint or triggering a strategy warning counts as one mistake. Each decision
is counted once, however many times the player asks for the hint, goes back, or plays
anyway.

## 5 Treasures Baccarat

The switch under the logo (or at the top of Settings on a phone) swaps the blackjack table
for a 5 Treasures Baccarat table on red felt: Player and Banker plus the five side bets, laid
out as on the real table with Cover All in the middle, Fortune 7
(40 to 1), Golden 8 (25 to 1), Heavenly 9 (10 or 75 to 1), Blazing 7s (50 or 200 to 1) and
Cover All (6 to 1). Settings cover six or eight decks, the cut card, 5% commission or
commission free with the three-card 7 push, and the 40-to-1 Blazing 7s pay table.

- Pick any combination of side bets to count in the Counting bar. Each has its own running
  count, true count and trigger, and you can deal without a wager to back-count.
- The Counts panel shows, per count in play, the running and true count, the edge the count
  implies, the exact edge worked out from every unseen card, and a fractional-Kelly wager.
- The count guide lists the tags for every count, lets you choose between the published
  counts and ones found by search, and shows the bet ramp by half-point true count for your
  bankroll, Kelly fraction and side bet maximum.
- Every deal grades the call on each count in play: a wager at or above the trigger, no
  wager below it.

`node scripts/baccarat-analysis.mjs` regenerates `src/baccarat/edgeTables.json`. It plays
shoes to a cut card 14 from the end, computes the exact expectation of every side bet before
each coup, scores each count by the share of perfect-play profit it captures, and searches
for better balanced tags at each level.

## Keyboard shortcuts

Keyboard shortcuts are `H` hit, `S` stand, `D` double, `P` split, `R` surrender,
`I` insurance/even money, `C` count, and `F` fullscreen. At the baccarat table, `Space` deals,
`C` shows the counts and `S` switches the simulation on and off. The simulation
bets $100 on each counted side bet whenever its true count reaches the trigger,
dealing at full speed. Its main bet is either nothing or $100 on Banker for a
random half of the coups. The Results button beside the switch shows how many
times each bet hit against how many the shoe expected, and the profit against
its expectation.

`npm run sim:baccarat -- 50 1000 coverAll,fortune7` plays the same simulation
off the table: 50 runs per main-bet mode, 1,000 coups each, with the counted
bets listed.

`npm run sim:spread -- rules=h17 surrender=yes bankroll=60000 min=50` finds the
blackjack bet spread that earns the most per hour at a chosen risk of ruin. It
plays the trainer's chart and index plays card by card, compares where to leave
the table and where to spread to two spots, and can replay a sheet as bankroll
paths. The options are listed at the top of `scripts/blackjack-sim/spread.mjs`.

## Development

```bash
npm install
npm run dev
```

## Quality checks

```bash
npm test
npm run lint
npm run build
```

The test suite covers hand totals, H17 and S17 basic strategy, Hi-Lo deviation thresholds
for both games with and without surrender,
bet sizing, shoe behavior, split/resplit eligibility, surrender, split-ace behavior,
post-split turn order, natural blackjack, keyboard shortcuts, card assets, quiz spot
selection, and the bet spread optimizer.

## Card artwork

Card faces are bundled from [Webisso Playing Cards](https://github.com/Webisso/playing-cards),
an MIT-licensed set of SVG playing-card assets. The original license is included at
`public/cards/LICENSE.txt`. Assets are self-hosted so play does not depend on a third-party
image server, and the UI still includes a built-in text-card fallback.

## Deployment

Pushes to `main` run the GitHub Actions workflow in `.github/workflows/deploy-pages.yml`.
It builds the Vite app with the `/counting/` base path and publishes the `dist` artifact
to GitHub Pages. A service worker from `vite-plugin-pwa` precaches the build, about 1.3 MB
of app code, fonts, the 52 card faces and icons, so after one online visit the site works
offline. Add it to the home screen to open it as an app without a connection, and a new
deploy takes over the next time it is opened. No backend or shared server state is required, so multiple players can
use the site simultaneously; each session stays in that player's browser.

Count Lab is a practice tool, not gambling or financial advice. Casino rules and
counting indices vary, so verify the rules of the game you are training for.
