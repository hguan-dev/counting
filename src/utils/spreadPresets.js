// Bet spreads for particular casinos, from `npm run sim:spread` with pen=0.7:
// a $60,000 bankroll, 5% risk of ruin, split aces not resplit, and leaving
// the table at true −2 or lower, which is the $0 on the first row.
//
// The simulator's sheet has one row for every negative count and separate
// rows for +6 and +7 and up. Here the negative row fills −1, and the last
// row, +6 and up, takes the two top bets weighted by how often each comes up.

const BANKROLL = 60000;

const sheet = (bets, twoFrom = null) => {
  const [negative, zero, one, two, three, four, five, sixUp] = bets;
  const spread = { '-2': 0, '-1': negative, 0: zero, 1: one, 2: two, 3: three, 4: four, 5: five, 6: sixUp };
  return twoFrom === null ? spread : { ...spread, twoFrom };
};

export const CASINO_SPREADS = [
  {
    id: 'ballys-heads-up',
    casino: 'ballys',
    withOthers: false,
    label: 'Ballys heads up',
    detail: 'One spot',
    bankroll: BANKROLL,
    handsPerHour: 200,
    spread: sheet([50, 50, 75, 250, 400, 600, 800, 1125]),
  },
  {
    id: 'ballys-with-others',
    casino: 'ballys',
    withOthers: true,
    label: 'Ballys with others',
    detail: 'Two spots from +2',
    bankroll: BANKROLL,
    handsPerHour: 100,
    spread: sheet([50, 50, 75, 200, 300, 400, 550, 825], 2),
  },
  {
    id: 'rivers-heads-up',
    casino: 'rivers',
    withOthers: false,
    label: 'Rivers heads up',
    detail: 'One spot',
    bankroll: BANKROLL,
    handsPerHour: 200,
    spread: sheet([100, 100, 100, 150, 250, 350, 500, 675]),
  },
  {
    id: 'rivers-with-others',
    casino: 'rivers',
    withOthers: true,
    label: 'Rivers with others',
    detail: 'Two spots from +2',
    bankroll: BANKROLL,
    handsPerHour: 100,
    spread: sheet([100, 100, 100, 125, 200, 250, 300, 475], 2),
  },
];

/** The sheet for a casino preset, heads up or with other players at the table. */
export const getCasinoSpread = (casino, withOthers) => (
  CASINO_SPREADS.find(entry => entry.casino === casino && entry.withOthers === Boolean(withOthers)) ?? null
);
