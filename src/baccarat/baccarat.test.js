import { describe, expect, it } from 'vitest';
import {
  bankerDrawsAfterThird,
  dealCoup,
  describeCoup,
  normalizeBaccaratRules,
  settleWager,
  SIDE_BET_IDS,
} from './engine.js';
import { coupProbabilities, EVENT, freshShoeCounts, wagerEvs, wagerVariances } from './exactEv.js';
import {
  edgeAt,
  getRecommendedSystemId,
  getSystem,
  getSystems,
  getTrigger,
  kellyBet,
  normalizeSystemChoices,
  rampRows,
  runningCount,
  trueCount,
} from './counts.js';

const card = value => ({ suit: '♠', value: String(value) });
const hand = (...values) => values.map(card);
const coup = (player, banker) => describeCoup(hand(...player), hand(...banker));
const dealFrom = (values) => {
  const queue = [...values];
  return dealCoup(() => card(queue.shift()));
};

describe('drawing rules', () => {
  it('follows the banker third-card table', () => {
    const draws = total => Array.from({ length: 10 }, (_, third) => third).filter(third => bankerDrawsAfterThird(total, third));
    expect(draws(2)).toHaveLength(10);
    expect(draws(3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 9]);
    expect(draws(4)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(draws(5)).toEqual([4, 5, 6, 7]);
    expect(draws(6)).toEqual([6, 7]);
    expect(draws(7)).toEqual([]);
  });

  it('stops on a natural', () => {
    const result = dealFrom(['K', 2, 9, 3, 5, 5]);
    expect(result.sequence).toHaveLength(4);
    expect(result.winner).toBe('player');
  });

  it('deals player, banker, player, banker, then the third cards', () => {
    // Player 2+3 = 5 draws a 4 for 9; banker 'K'+5 = 5 draws on a 4 and takes a 2 for 7.
    const result = dealFrom([2, 'K', 3, 5, 4, 2]);
    expect(result.sequence.map(entry => entry.side)).toEqual(['player', 'banker', 'player', 'banker', 'player', 'banker']);
    expect(result.playerTotal).toBe(9);
    expect(result.bankerTotal).toBe(7);
    expect(result.events.heavenlyOne).toBe(true);
    expect(result.events.fortune7).toBe(false);
  });

  it('lets the banker draw on 5 when the player stands', () => {
    const result = dealFrom([3, 2, 4, 3, 9]);
    expect(result.player).toHaveLength(2);
    expect(result.banker).toHaveLength(3);
    expect(result.bankerTotal).toBe(4);
  });
});

describe('side bets', () => {
  const rules = normalizeBaccaratRules();

  it('pays Fortune 7 only when the banker wins with a three-card 7', () => {
    expect(settleWager('fortune7', coup([2, 4], [2, 2, 3]), rules)).toBe(40);
    expect(settleWager('fortune7', coup([4, 4], [2, 2, 3]), rules)).toBe(-1);
    expect(settleWager('fortune7', coup([2, 4], [3, 4]), rules)).toBe(-1);
  });

  it('pays Golden 8 only when the player wins with a three-card 8', () => {
    expect(settleWager('golden8', coup([2, 3, 3], [3, 4]), rules)).toBe(25);
    expect(settleWager('golden8', coup([2, 3, 3], [2, 3, 4]), rules)).toBe(-1);
    expect(settleWager('golden8', coup([4, 4], [3, 3]), rules)).toBe(-1);
  });

  it('pays Heavenly 9 for one or both three-card 9s, win or lose', () => {
    expect(settleWager('heavenly9', coup([2, 3, 4], [3, 3]), rules)).toBe(10);
    expect(settleWager('heavenly9', coup([2, 3, 4], [1, 4, 4]), rules)).toBe(75);
    expect(settleWager('heavenly9', coup([4, 5], [3, 3]), rules)).toBe(-1);
  });

  it('pays Blazing 7s only when both 7s use the same number of cards', () => {
    expect(settleWager('blazing7', coup([2, 2, 3], [1, 2, 4]), rules)).toBe(200);
    expect(settleWager('blazing7', coup([3, 4], [2, 5]), rules)).toBe(50);
    expect(settleWager('blazing7', coup([3, 4], [2, 5]), { ...rules, blazingTwoCardPays: 40 })).toBe(40);
    expect(settleWager('blazing7', coup([3, 4], [1, 2, 4]), rules)).toBe(-1);
  });

  it('pays Cover All whenever any treasure wins', () => {
    expect(settleWager('coverAll', coup([3, 4], [2, 5]), rules)).toBe(6);
    expect(settleWager('coverAll', coup([2, 4], [2, 2, 3]), rules)).toBe(6);
    expect(settleWager('coverAll', coup([4, 5], [3, 3]), rules)).toBe(-1);
  });

  it('settles the main bets with commission or the three-card 7 push', () => {
    const dragon = coup([2, 4], [2, 2, 3]);
    expect(settleWager('banker', dragon, rules)).toBeCloseTo(0.95);
    expect(settleWager('banker', dragon, { ...rules, commissionFree: true })).toBe(0);
    expect(settleWager('banker', coup([2, 4], [3, 4]), { ...rules, commissionFree: true })).toBe(1);
    expect(settleWager('player', coup([3, 4], [2, 5]), rules)).toBe(0);
    expect(settleWager('tie', coup([3, 4], [2, 5]), rules)).toBe(8);
  });
});

describe('exact expectation', () => {
  it('reproduces the published eight-deck house edges', () => {
    const evs = wagerEvs(coupProbabilities(freshShoeCounts(8)));
    expect(evs.fortune7).toBeCloseTo(-0.076113, 5);
    expect(evs.golden8).toBeCloseTo(-0.101876, 5);
    expect(evs.heavenly9).toBeCloseTo(-0.093105, 5);
    expect(evs.blazing7).toBeCloseTo(-0.077797, 5);
    expect(evs.coverAll).toBeCloseTo(-0.029664, 5);
    expect(evs.banker).toBeCloseTo(-0.010579, 5);
    expect(evs.player).toBeCloseTo(-0.012351, 5);
    expect(evs.tie).toBeCloseTo(-0.143596, 5);
  });

  it('reproduces the 40-to-1 Blazing 7s edge and the six-deck Golden 8 edge', () => {
    expect(wagerEvs(coupProbabilities(freshShoeCounts(8)), { blazingTwoCardPays: 40 }).blazing7).toBeCloseTo(-0.1675, 4);
    expect(wagerEvs(coupProbabilities(freshShoeCounts(6))).golden8).toBeCloseTo(-0.1021, 4);
  });

  it('has outcome probabilities that sum to one', () => {
    const p = coupProbabilities(freshShoeCounts(8));
    expect(p[EVENT.playerWin] + p[EVENT.bankerWin] + p[EVENT.tie]).toBeCloseTo(1, 12);
  });

  it('agrees with dealing every possible coup from a small shoe', () => {
    // 11 cards: enumerate every ordered six-card deal and settle it with the engine.
    const values = [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const counts = Array(10).fill(0);
    values.forEach((value) => { counts[value]++; });
    const tally = { any: 0, blazing7: 0, coverAll: 0, fortune7: 0, golden8: 0, heavenly9: 0, total: 0 };
    const rules = normalizeBaccaratRules();
    const used = Array(values.length).fill(false);
    const order = [];
    const walk = () => {
      if (order.length === 6) {
        const queue = order.map(index => card(values[index] === 0 ? 'K' : values[index] === 1 ? 'A' : values[index]));
        const result = dealCoup(() => queue.shift());
        tally.total++;
        ['fortune7', 'golden8', 'heavenly9', 'blazing7', 'coverAll'].forEach((id) => { tally[id] += settleWager(id, result, rules); });
        return;
      }
      for (let index = 0; index < values.length; index++) {
        if (used[index]) continue;
        used[index] = true; order.push(index);
        walk();
        order.pop(); used[index] = false;
      }
    };
    walk();
    const evs = wagerEvs(coupProbabilities(counts));
    ['fortune7', 'golden8', 'heavenly9', 'blazing7', 'coverAll'].forEach((id) => {
      expect(evs[id]).toBeCloseTo(tally[id] / tally.total, 10);
    });
  });

  it('gives a variance near 36 for the 40-to-1 bet', () => {
    const variances = wagerVariances(coupProbabilities(freshShoeCounts(8)));
    expect(variances.fortune7).toBeGreaterThan(35);
    expect(variances.fortune7).toBeLessThan(38);
    expect(variances.coverAll).toBeGreaterThan(5.5);
    expect(variances.coverAll).toBeLessThan(6.2);
  });

  it('returns null when the shoe cannot cover a coup', () => {
    expect(coupProbabilities([1, 1, 1, 1, 1, 0, 0, 0, 0, 0])).toBeNull();
  });
});

describe('counts', () => {
  it('ships balanced tags for every count at both deck sizes', () => {
    [6, 8].forEach((decks) => {
      SIDE_BET_IDS.forEach((betId) => {
        const systems = getSystems(betId, decks);
        expect(systems.length).toBeGreaterThan(1);
        systems.forEach((system) => {
          const balance = system.tags.reduce((sum, tag, v) => sum + tag * (v === 0 ? 4 : 1), 0);
          expect(balance).toBe(0);
        });
      });
    });
  });

  it('tags point the way the removal effects do', () => {
    SIDE_BET_IDS.forEach((betId) => {
      const fresh = freshShoeCounts(8);
      const base = wagerEvs(coupProbabilities(fresh))[betId];
      getSystems(betId, 8).forEach((system) => {
        const agreement = system.tags.reduce((sum, tag, v) => {
          const next = fresh.slice(); next[v]--;
          return sum + tag * (wagerEvs(coupProbabilities(next))[betId] - base) * (v === 0 ? 4 : 1);
        }, 0);
        expect(agreement).toBeGreaterThan(0);
      });
    });
  });

  it('keeps the standard Cover All and level 3 Fortune 7 counts', () => {
    //                                                      T  A  2  3   4   5   6   7  8  9
    expect(getSystem('coverAll', 'coverAll-standard').tags).toEqual([1, 1, 0, 0, -1, -1, -1, -2, 0, 0]);
    expect(getSystem('fortune7', 'fortune7-level3').tags).toEqual([0, 0, 0, 0, -1, -1, -1, -2, 3, 2]);
  });

  it('counts and true-counts', () => {
    const seen = [3, 1, 0, 0, 2, 0, 1, 1, 0, 0];
    expect(runningCount([1, 1, 0, 0, -1, -1, -1, -2, 0, 0], seen)).toBe(3 + 1 - 2 - 1 - 2);
    expect(trueCount(8, 208)).toBe(2);
  });

  it('has a negative edge at a neutral count and a positive one past the trigger', () => {
    SIDE_BET_IDS.forEach((betId) => {
      const system = getSystem(betId, getRecommendedSystemId(betId));
      const trigger = getTrigger(system);
      expect(edgeAt(system, 0)).toBeLessThan(0);
      expect(edgeAt(system, trigger + 1)).toBeGreaterThan(0);
      expect(edgeAt(system, trigger - 1.5)).toBeLessThan(0);
    });
  });

  it('falls back to the recommended count for an unknown choice', () => {
    const choices = normalizeSystemChoices({ fortune7: 'nope' }, 8);
    expect(choices.fortune7).toBe(getRecommendedSystemId('fortune7', 8));
    expect(Object.keys(choices)).toEqual(SIDE_BET_IDS);
  });

  it('sizes fractional Kelly bets, rounded and capped', () => {
    const ramp = { bankroll: 120000, fraction: 0.75, maxBet: 500, step: 25 };
    expect(kellyBet(0.01253, 5.9, ramp)).toBe(200);
    expect(kellyBet(0.00806, 37, ramp)).toBe(25);
    expect(kellyBet(0.00267, 37, ramp)).toBe(0);
    expect(kellyBet(0.09, 5.9, ramp)).toBe(500);
    expect(kellyBet(-0.01, 5.9, ramp)).toBe(0);
  });

  it('builds a ramp that never bets a negative bucket', () => {
    const system = getSystem('coverAll', 'coverAll-standard');
    rampRows(system, {}, { bankroll: 120000, fraction: 0.75, maxBet: 500, step: 25 }).forEach((row) => {
      if (row.edge <= 0) expect(row.bet).toBe(0);
    });
  });
});
