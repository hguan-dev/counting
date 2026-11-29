// The counts a player can run against each 5 Treasures side bet, with the
// edge-by-true-count tables measured by scripts/baccarat-analysis.mjs.
import edgeTables from './edgeTables.json';
import { SIDE_BET_IDS } from './engine.js';

export const RANK_LABELS = ['10 J Q K', 'A', '2', '3', '4', '5', '6', '7', '8', '9'];
export const RANK_SHORT = ['T', 'A', '2', '3', '4', '5', '6', '7', '8', '9'];

const tablesFor = decks => edgeTables[decks] ?? edgeTables[8];

export const getSystems = (betId, decks = 8) => {
  const bet = tablesFor(decks).bets[betId];
  if (!bet) return [];
  return Object.entries(bet.systems).map(([id, system]) => ({ ...system, bet: betId, id }));
};

export const getBetProfile = (betId, decks = 8) => tablesFor(decks).bets[betId] ?? null;

const level = tags => Math.max(...tags.map(Math.abs));

// The simplest count that earns within 7% of the best one measured, so the
// default is close to optimal without tags that are harder than they need to be.
export const getRecommendedSystemId = (betId, decks = 8) => {
  const systems = getSystems(betId, decks);
  if (!systems.length) return null;
  const best = Math.max(...systems.map(system => system.value));
  return systems
    .filter(system => system.value >= best * 0.93)
    .sort((a, b) => level(a.tags) - level(b.tags) || b.value - a.value)[0].id;
};

export const getSystem = (betId, systemId, decks = 8) => {
  const systems = getSystems(betId, decks);
  return systems.find(system => system.id === systemId)
    ?? systems.find(system => system.id === getRecommendedSystemId(betId, decks))
    ?? systems[0]
    ?? null;
};

export const normalizeSystemChoices = (choices = {}, decks = 8) => Object.fromEntries(
  SIDE_BET_IDS.map(betId => [betId, getSystem(betId, choices?.[betId], decks)?.id ?? null]),
);

export const runningCount = (tags, seen) => tags.reduce((sum, tag, v) => sum + tag * (seen[v] || 0), 0);

export const trueCount = (running, cardsInShoe) => running / Math.max(cardsInShoe / 52, 0.25);

const usesAlternatePay = (system, rules) => system.bet === 'blazing7' && rules?.blazingTwoCardPays === 40;

export const getTrigger = (system, rules) => (
  usesAlternatePay(system, rules) && Number.isFinite(system.trigger40) ? system.trigger40 : system.trigger
);

// Rows are [bucket floor, edge, variance, share of coups, edge on the 40-to-1 table].
const rowAt = (system, tc) => {
  const { rows } = system;
  let pick = rows[0];
  for (let index = 1; index < rows.length; index++) {
    if (rows[index][0] <= tc) pick = rows[index];
    else break;
  }
  return pick;
};

export const edgeAt = (system, tc, rules) => {
  const row = rowAt(system, tc);
  return usesAlternatePay(system, rules) && row.length > 4 ? row[4] : row[1];
};

export const varianceAt = (system, tc) => rowAt(system, tc)[2];

export const DEFAULT_RAMP = { bankroll: 100000, fraction: 0.75, maxBet: 500, step: 25 };
export const KELLY_FRACTIONS = [0.25, 0.5, 0.75, 1];

export const normalizeRamp = (ramp = {}) => ({
  bankroll: Number.isFinite(ramp.bankroll) && ramp.bankroll >= 1000 ? Math.min(ramp.bankroll, 10000000) : DEFAULT_RAMP.bankroll,
  fraction: KELLY_FRACTIONS.includes(ramp.fraction) ? ramp.fraction : DEFAULT_RAMP.fraction,
  maxBet: Number.isFinite(ramp.maxBet) && ramp.maxBet >= 5 ? Math.min(ramp.maxBet, 10000) : DEFAULT_RAMP.maxBet,
  step: [5, 25, 100].includes(ramp.step) ? ramp.step : DEFAULT_RAMP.step,
});

// Fractional Kelly stake for one wager: bankroll x fraction x edge / variance,
// rounded to the chip step and capped at the table maximum.
export const kellyBet = (edge, variance, ramp = DEFAULT_RAMP) => {
  if (!(edge > 0) || !(variance > 0)) return 0;
  const raw = ramp.bankroll * ramp.fraction * (edge / variance);
  return Math.min(ramp.maxBet, Math.round(raw / ramp.step) * ramp.step);
};

export const rampRows = (system, rules, ramp = DEFAULT_RAMP) => system.rows.map((row, index) => {
  const edge = usesAlternatePay(system, rules) && row.length > 4 ? row[4] : row[1];
  return {
    bet: kellyBet(edge, row[2], ramp),
    edge,
    from: row[0],
    isFirst: index === 0,
    isLast: index === system.rows.length - 1,
    share: row[3],
  };
});

export const formatCount = (value, digits = 0) => {
  const rounded = digits ? value.toFixed(digits) : String(Math.round(value));
  return `${value > 0 && Number(rounded) !== 0 ? '+' : ''}${rounded}`;
};

export const describeTags = tags => RANK_SHORT
  .map((rank, v) => (tags[v] ? `${rank} ${tags[v] > 0 ? '+' : '−'}${Math.abs(tags[v])}` : null))
  .filter(Boolean)
  .join(' · ');
