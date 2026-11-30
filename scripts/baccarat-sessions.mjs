// Runs simulation sessions the way the table's Simulate switch plays them and
// prints how each session came out against its expectation.
//
//   npm run sim:baccarat -- [runs per mode] [coups per run] [counted bets] [seed]
//   npm run sim:baccarat -- 50 1000 coverAll,fortune7
//   npm run sim:baccarat -- 50 1000 coverAll,fortune7,blazing7 7
//
// Every run starts on a fresh shoe and plays a fixed number of coups. A flat
// $100 goes on each counted side bet whenever its true count is at or past
// the trigger. The two modes differ only in the main bet: nothing, or $100 on
// Banker for a random half of the coups.

import {
  dealCoup,
  DEFAULT_BACCARAT_RULES,
  pointValue,
  SIDE_BET_IDS,
  SIDE_BETS,
  MAIN_BETS,
} from '../src/baccarat/engine.js';
import { coupProbabilities, freshShoeCounts } from '../src/baccarat/exactEv.js';
import { getRecommendedSystemId, getSystem, getTrigger, runningCount, trueCount } from '../src/baccarat/counts.js';
import {
  coupOutlook,
  emptySimStats,
  luckSigma,
  recordSimCoup,
  SIM_MAIN_MODES,
  SIM_STAKE,
  simTotals,
  simWagers,
} from '../src/baccarat/simStats.js';

const runsPerMode = Number(process.argv[2]) || 50;
const coupsPerRun = Number(process.argv[3]) || 1000;
const counted = (process.argv[4] || 'coverAll,fortune7').split(',').filter(id => SIDE_BET_IDS.includes(id));
const seed = Number(process.argv[5]) || 20261129;
const rules = DEFAULT_BACCARAT_RULES;

let state = seed >>> 0;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const VALUES = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const SUITS = ['♥', '♦', '♣', '♠'];
const NAMES = Object.fromEntries([...SIDE_BETS, ...MAIN_BETS].map(bet => [bet.id, bet.name]));
const systems = counted.map(id => ({ id, system: getSystem(id, getRecommendedSystemId(id, rules.decks), rules.decks) }));
const fresh = freshShoeCounts(rules.decks);

const newShoe = () => {
  const cards = [];
  for (let d = 0; d < rules.decks; d++) {
    SUITS.forEach(suit => VALUES.forEach(value => cards.push({ suit, value })));
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  // The dealer turns the first card over and burns that many face down.
  const seen = Array(10).fill(0);
  const first = cards.pop();
  seen[pointValue(first)] = 1;
  const burned = pointValue(first) || 10;
  for (let i = 0; i < burned; i++) cards.pop();
  return { cards, seen };
};

const playRun = (mainMode) => {
  let stats = emptySimStats();
  let shoe = newShoe();
  let shoes = 1;
  let low = 0;
  let net = 0;
  for (let coupIndex = 0; coupIndex < coupsPerRun; coupIndex++) {
    // Once the cut card is out, one more coup is dealt and the shoe is done.
    const lastCoup = shoe.cards.length <= rules.cutCards;
    const playable = systems
      .filter(({ system }) => (
        trueCount(runningCount(system.tags, shoe.seen), shoe.cards.length) >= getTrigger(system, rules)
      ))
      .map(({ id }) => id);
    const wagers = simWagers({ mainMode, playable, random, stake: SIM_STAKE });
    const outlook = coupOutlook(coupProbabilities(fresh.map((count, v) => count - shoe.seen[v])), rules);
    const coup = dealCoup(() => shoe.cards.pop());
    coup.sequence.forEach(({ card }) => { shoe.seen[pointValue(card)] += 1; });
    const before = simTotals(stats).pnl;
    stats = recordSimCoup(stats, wagers, coup, outlook, rules);
    net += simTotals(stats).pnl - before;
    low = Math.min(low, net);
    if (lastCoup && coupIndex + 1 < coupsPerRun) {
      shoe = newShoe();
      shoes += 1;
    }
  }
  return { low, shoes, stats, total: simTotals(stats) };
};

const dollars = (value) => {
  const rounded = Math.round(value);
  return `${rounded < 0 ? '-' : rounded > 0 ? '+' : ''}$${Math.abs(rounded).toLocaleString('en-US')}`;
};
const plain = value => `$${Math.round(value).toLocaleString('en-US')}`;
const pct = value => `${value >= 0 ? '+' : '-'}${Math.abs(value * 100).toFixed(2)}%`;
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const quantile = (sorted, q) => {
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at);
  const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
};
const pad = (text, width, left = false) => (left ? String(text).padEnd(width) : String(text).padStart(width));
const table = (header, rows) => {
  const widths = header.map((cell, i) => Math.max(cell.length, ...rows.map(row => String(row[i]).length)));
  const line = row => row.map((cell, i) => pad(cell, widths[i], i === 0)).join('  ');
  console.log(line(header));
  console.log(widths.map(width => '-'.repeat(width)).join('  '));
  rows.forEach(row => console.log(line(row)));
};

console.log(`${runsPerMode} runs per mode, ${coupsPerRun.toLocaleString('en-US')} coups per run, $${SIM_STAKE} flat, ${rules.decks} decks, seed ${seed}`);
console.log(`Counting: ${systems.map(({ id, system }) => `${NAMES[id]} (${system.name}, bet from true ${getTrigger(system, rules)})`).join(', ')}`);

SIM_MAIN_MODES.forEach((mode) => {
  const started = Date.now();
  const runs = Array.from({ length: runsPerMode }, () => playRun(mode.id));
  const nets = runs.map(run => run.total.pnl).sort((a, b) => a - b);
  const expected = runs.map(run => run.total.ev);
  const sd = Math.sqrt(mean(nets.map(net => (net - mean(nets)) ** 2)));

  console.log(`\n=== ${mode.label} ===  (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  table(['Per run', 'Realized', 'Expected'], [
    ['Mean net', dollars(mean(nets)), dollars(mean(expected))],
    ['Median net', dollars(quantile(nets, 0.5)), ''],
    ['Std dev of net', plain(sd), plain(Math.sqrt(mean(runs.map(run => run.total.variance))))],
    ['Best run', dollars(nets[nets.length - 1]), ''],
    ['Worst run', dollars(nets[0]), ''],
    ['10th to 90th pct', `${dollars(quantile(nets, 0.1))} to ${dollars(quantile(nets, 0.9))}`, ''],
    ['Runs ahead', `${nets.filter(net => net > 0).length} of ${runsPerMode}`, ''],
    ['Mean worst drawdown from start', dollars(mean(runs.map(run => run.low))), ''],
    ['Shoes per run', mean(runs.map(run => run.shoes)).toFixed(1), ''],
  ]);

  console.log('\nAll runs together, by bet:');
  const pooled = {};
  runs.forEach((run) => {
    Object.entries(run.stats.bets).forEach(([id, line]) => {
      pooled[id] ||= { bets: 0, ev: 0, expectedHits: 0, hits: 0, pnl: 0, staked: 0, variance: 0 };
      Object.keys(pooled[id]).forEach((key) => { pooled[id][key] += line[key]; });
    });
  });
  const all = { bets: 0, ev: 0, expectedHits: 0, hits: 0, pnl: 0, staked: 0, variance: 0 };
  Object.values(pooled).forEach(line => Object.keys(all).forEach((key) => { all[key] += line[key]; }));
  const row = (name, line) => [
    name,
    line.bets.toLocaleString('en-US'),
    `${((line.bets / (runsPerMode * coupsPerRun)) * 100).toFixed(1)}%`,
    line.hits.toLocaleString('en-US'),
    line.expectedHits.toFixed(1),
    dollars(line.pnl),
    dollars(line.ev),
    pct(line.pnl / line.staked),
    pct(line.ev / line.staked),
    `${luckSigma(line) >= 0 ? '+' : ''}${luckSigma(line).toFixed(2)}σ`,
  ];
  table(
    ['Bet', 'Bets', 'Of coups', 'Hits', 'Exp hits', 'Realized', 'Expected', 'Real edge', 'Exp edge', 'Luck'],
    [...Object.keys(pooled).sort().map(id => row(NAMES[id], pooled[id])), row('Total', all)],
  );

  console.log('\nEach run (net, expected, hits vs expected by bet):');
  runs.forEach((run, index) => {
    const parts = Object.keys(run.stats.bets).sort().map((id) => {
      const line = run.stats.bets[id];
      return `${NAMES[id]} ${line.hits}/${line.expectedHits.toFixed(1)} of ${line.bets}`;
    });
    console.log(`${pad(index + 1, 3)}  ${pad(dollars(run.total.pnl), 9)}  exp ${pad(dollars(run.total.ev), 7)}  ${parts.join(', ')}`);
  });
});
