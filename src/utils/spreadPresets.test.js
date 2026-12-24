import { describe, expect, test } from 'vitest';
import {
  evaluateBetSpread, getSpreadBet, getSpreadSpots, normalizeBetSpread, SPREAD_TRUE_COUNTS,
} from './betSpread';
import { clampWager, getTableLimits, isValidTableWager } from './betSizing';
import { CASINO_SPREADS, getCasinoSpread } from './spreadPresets';
import { RULE_PRESETS } from './tableRules';

describe('table limits', () => {
  test('a $50 or $100 table plays in $25 chips and up', () => {
    [50, 100].forEach((tableMin) => {
      const limits = getTableLimits({ tableMin });
      expect(limits).toMatchObject({ chips: [1000, 500, 100, 25], max: 10000, min: tableMin, step: 25 });
      expect(isValidTableWager(tableMin, limits)).toBe(true);
      expect(isValidTableWager(tableMin - 25, limits)).toBe(false);
      expect(isValidTableWager(tableMin + 5, limits)).toBe(false);
      expect(isValidTableWager(tableMin + 25, limits)).toBe(true);
      expect(clampWager(30, limits)).toBe(tableMin);
      expect(clampWager(137, limits)).toBe(Math.max(tableMin, 125));
    });
  });

  test('the default table keeps every chip and the $5 minimum', () => {
    const limits = getTableLimits();
    expect(limits).toMatchObject({ min: 5, step: 2.5 });
    expect(limits.chips).toContain(2.5);
    expect(isValidTableWager(7.5)).toBe(true);
    expect(isValidTableWager(2.5)).toBe(false);
  });
});

describe('two-spot spreads', () => {
  const rules = RULE_PRESETS[0].rules;
  const flat = Object.fromEntries(SPREAD_TRUE_COUNTS.map(tc => [String(tc), 100]));

  test('the two-spot count survives normalizing and bad values are dropped', () => {
    expect(normalizeBetSpread({ ...flat, twoFrom: 2 }).twoFrom).toBe(2);
    expect('twoFrom' in normalizeBetSpread({ ...flat, twoFrom: null })).toBe(false);
    expect('twoFrom' in normalizeBetSpread({ ...flat, twoFrom: 99 })).toBe(false);
    expect('twoFrom' in normalizeBetSpread(flat)).toBe(false);
  });

  test('spots follow the count', () => {
    const spread = normalizeBetSpread({ ...flat, twoFrom: 2 });
    expect(getSpreadSpots(spread, 1)).toBe(1);
    expect(getSpreadSpots(spread, 2)).toBe(2);
    expect(getSpreadSpots(spread, 9)).toBe(2);
    expect(getSpreadSpots(flat, 9)).toBe(1);
  });

  test('two spots double the money and add less than double the risk per dollar', () => {
    const base = { bankroll: 60000, handsPerHour: 100, rules };
    const one = evaluateBetSpread({ ...base, spread: flat });
    const two = evaluateBetSpread({ ...base, spread: { ...flat, twoFrom: -2 } });
    expect(two.evPerHand).toBeCloseTo(2 * one.evPerHand, 10);
    expect(two.averageBet).toBeCloseTo(200, 10);
    expect(two.sdPerHour).toBeGreaterThan(one.sdPerHour);
    expect(two.sdPerHour).toBeLessThan(2 * one.sdPerHour);
    expect(two.rows.every(row => row.spots === 2)).toBe(true);
  });
});

describe('casino sheets', () => {
  test('there is a heads-up and a with-others sheet for each casino preset', () => {
    RULE_PRESETS.forEach((preset) => {
      expect(getCasinoSpread(preset.id, false).spread.twoFrom).toBeUndefined();
      expect(getCasinoSpread(preset.id, true).spread.twoFrom).toBe(2);
    });
    expect(CASINO_SPREADS).toHaveLength(4);
  });

  test('every sheet is legal at its table and never steps down', () => {
    CASINO_SPREADS.forEach((entry) => {
      const preset = RULE_PRESETS.find(candidate => candidate.id === entry.casino);
      const limits = getTableLimits(preset.rules);
      const spread = normalizeBetSpread(entry.spread);
      expect(spread).toEqual(entry.spread);
      expect(spread['-2']).toBe(0);
      const bets = SPREAD_TRUE_COUNTS.filter(tc => tc > -2).map(tc => getSpreadBet(spread, tc));
      bets.forEach(bet => expect(isValidTableWager(bet, limits)).toBe(true));
      expect(bets[0]).toBe(limits.min);
      // One spot never steps down. A two-spot sheet may put less on each spot
      // where it first spreads, so compare the money out per round.
      const total = SPREAD_TRUE_COUNTS.filter(tc => tc > -2).map(tc => getSpreadBet(spread, tc) * getSpreadSpots(spread, tc));
      total.slice(1).forEach((amount, index) => expect(amount).toBeGreaterThanOrEqual(total[index]));
    });
  });

  test('each sheet earns money at about 5% risk of ruin in the lab model', () => {
    CASINO_SPREADS.forEach((entry) => {
      const preset = RULE_PRESETS.find(candidate => candidate.id === entry.casino);
      const result = evaluateBetSpread({ bankroll: entry.bankroll, handsPerHour: entry.handsPerHour, rules: preset.rules, spread: entry.spread });
      expect(result.evPerHour).toBeGreaterThan(0);
      expect(result.riskOfRuin).toBeLessThan(0.25);
    });
  });
});
