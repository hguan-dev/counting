// Simulation bookkeeping, shared by the table and scripts/baccarat-sessions.mjs.
// Every wager the simulation places is logged with what it realised and what
// the exact composition of the shoe said it was worth when it was placed.

import { settleWager, WAGER_IDS } from './engine.js';
import { wagerEvs, wagerVariances } from './exactEv.js';

export const SIM_STAKE = 100;

export const SIM_MAIN_MODES = [
  { id: 'none', label: 'No main bet' },
  { id: 'bankerHalf', label: 'Banker ½' },
];

// Chance that each wager wins outright, from the event probabilities.
export const hitProbabilities = p => ({
  banker: p[1],
  blazing7: p[7] + p[8],
  coverAll: p[9],
  fortune7: p[3],
  golden8: p[4],
  heavenly9: p[5] + p[6],
  player: p[0],
  tie: p[2],
});

// Everything the log needs to know about the shoe before a coup.
export const coupOutlook = (probabilities, rules) => ({
  evs: wagerEvs(probabilities, rules),
  hits: hitProbabilities(probabilities),
  variances: wagerVariances(probabilities, rules),
});

// The simulation's wager sheet: a flat stake on each counted side bet at or
// past its trigger, and on Banker for a random half of the coups when asked.
export const simWagers = ({ mainMode, maxBet = Infinity, playable, random = Math.random, stake = SIM_STAKE }) => {
  const wagers = Object.fromEntries(WAGER_IDS.map(id => [id, 0]));
  if (mainMode === 'bankerHalf' && random() < 0.5) wagers.banker = stake;
  playable.forEach((id) => { wagers[id] = Math.min(stake, maxBet); });
  return wagers;
};

const emptyLine = () => ({ bets: 0, ev: 0, expectedHits: 0, hits: 0, pnl: 0, staked: 0, variance: 0 });

export const emptySimStats = () => ({ bets: {}, coups: 0 });

export const normalizeSimStats = (saved) => {
  if (!saved || typeof saved !== 'object' || !Number.isFinite(saved.coups)) return emptySimStats();
  const bets = {};
  WAGER_IDS.forEach((id) => {
    const line = saved.bets?.[id];
    if (line && Number.isFinite(line.bets) && line.bets > 0) bets[id] = { ...emptyLine(), ...line };
  });
  return { bets, coups: saved.coups };
};

// Add one settled coup to the log. `outlook` is coupOutlook() taken before
// the cards came out.
export const recordSimCoup = (stats, wagers, coup, outlook, rules) => {
  const bets = { ...stats.bets };
  WAGER_IDS.forEach((id) => {
    const stake = wagers[id] || 0;
    if (!stake) return;
    const perUnit = settleWager(id, coup, rules);
    const line = { ...(bets[id] || emptyLine()) };
    line.bets += 1;
    line.staked += stake;
    line.pnl += stake * perUnit;
    line.hits += perUnit > 0 ? 1 : 0;
    line.ev += stake * outlook.evs[id];
    line.expectedHits += outlook.hits[id];
    line.variance += stake * stake * outlook.variances[id];
    bets[id] = line;
  });
  return { bets, coups: stats.coups + 1 };
};

// Luck in standard deviations: how far the result sits from its expectation.
export const luckSigma = line => (line.variance > 0 ? (line.pnl - line.ev) / Math.sqrt(line.variance) : 0);

// The total treats the wagers as independent, which overstates nothing by
// much but is not exact: Cover All wins together with the bets it covers.
export const simTotals = (stats) => {
  const total = emptyLine();
  Object.values(stats.bets).forEach((line) => {
    Object.keys(total).forEach((key) => { total[key] += line[key]; });
  });
  return total;
};
