import { describe, expect, test } from 'vitest';
import { Card } from '../models/Card';
import { getDetailedPlay } from './strategyEngine';
import { describeIndexSet, getDeviationGuideGroups, getDeviations } from './deviations';

const card = value => new Card('♠', String(value));
const play = (hand, dealer, trueCount, options = {}) => (
  getDetailedPlay(hand.map(card), card(dealer), trueCount, options).action
);

describe('complete six-deck H17 Hi-Lo deviations', () => {
  test('applies surrender indices and their reverse plays', () => {
    expect(play([10, 6], 8, 4)).toBe('surrender');
    expect(play([10, 6], 8, 3)).toBe('hit');
    expect(play([10, 6], 9, -1)).toBe('hit');
    expect(play([10, 6], 9, 0)).toBe('surrender');
    expect(play([10, 6], 10, -5)).toBe('surrender');
    expect(play([10, 6], 'A', -5)).toBe('surrender');
    expect(play([10, 7], 'A', -5)).toBe('surrender');
    expect(play([10, 5], 8, 7)).toBe('surrender');
    expect(play([10, 5], 8, 6)).toBe('hit');
    expect(play([10, 4], 9, 6)).toBe('surrender');
    expect(play([10, 4], 9, 5)).toBe('hit');
    expect(play([10, 4], 'A', 4)).toBe('surrender');
    expect(play([10, 4], 'A', 3)).toBe('hit');
    expect(play([8, 8], 10, 1)).toBe('surrender');
    expect(play([8, 8], 10, 0)).toBe('split');
    expect(play([10, 5], 9, 2)).toBe('surrender');
    expect(play([10, 5], 9, 1)).toBe('hit');
    expect(play([10, 5], 10, 0, { runningCount: -1 })).toBe('hit');
    expect(play([10, 5], 10, 0, { runningCount: 0 })).toBe('surrender');
    expect(play([10, 5], 'A', -1)).toBe('surrender');
    expect(play([10, 5], 'A', -2)).toBe('hit');
    expect(play([10, 4], 10, 4)).toBe('surrender');
    expect(play([10, 4], 10, 3)).toBe('hit');
    expect(play([7, 7], 10, 4)).toBe('surrender');
  });

  test('applies hard-total stand and hit indices without surrender', () => {
    const noSurrender = { allowSurrender: false };
    expect(play([10, 6], 9, 4, noSurrender)).toBe('stand');
    expect(play([10, 6], 9, 3, noSurrender)).toBe('hit');
    expect(play([10, 6], 10, 0, { allowSurrender: false, runningCount: 1 })).toBe('stand');
    expect(play([10, 6], 10, 0, { allowSurrender: false, runningCount: 0 })).toBe('hit');
    expect(play([10, 6], 10, 0, { allowSurrender: false, runningCount: -1 })).toBe('hit');
    expect(play([10, 6], 7, 8, noSurrender)).toBe('stand');
    expect(play([10, 6], 7, 7, noSurrender)).toBe('hit');
    expect(play([10, 6], 8, 7, noSurrender)).toBe('stand');
    expect(play([10, 6], 8, 6, noSurrender)).toBe('hit');
    expect(play([10, 5], 7, 11, noSurrender)).toBe('stand');
    expect(play([10, 5], 8, 10, noSurrender)).toBe('stand');
    expect(play([10, 5], 9, 8, noSurrender)).toBe('stand');
    expect(play([10, 5], 9, 7, noSurrender)).toBe('hit');
    expect(play([10, 4], 'A', 10, noSurrender)).toBe('stand');
    expect(play([10, 4], 'A', 9, noSurrender)).toBe('hit');
    expect(play([10, 2], 5, -2)).toBe('hit');
    expect(play([10, 2], 5, -1)).toBe('stand');
    expect(play([10, 2], 6, -5)).toBe('stand');
    expect(play([10, 6], 'A', 3, noSurrender)).toBe('stand');
    expect(play([10, 6], 'A', 2, noSurrender)).toBe('hit');
    expect(play([10, 5], 10, 4, noSurrender)).toBe('stand');
    expect(play([10, 5], 10, 3, noSurrender)).toBe('hit');
    expect(play([10, 5], 'A', 5, noSurrender)).toBe('stand');
    expect(play([10, 5], 'A', 4, noSurrender)).toBe('hit');
    expect(play([10, 3], 2, -1)).toBe('hit');
    expect(play([10, 3], 2, 0)).toBe('stand');
    expect(play([10, 2], 2, 3)).toBe('stand');
    expect(play([10, 2], 2, 2)).toBe('hit');
    expect(play([10, 2], 3, 2)).toBe('stand');
    expect(play([10, 2], 3, 1)).toBe('hit');
    expect(play([10, 2], 4, 0, { runningCount: -1 })).toBe('hit');
    expect(play([10, 2], 4, 0, { runningCount: 0 })).toBe('stand');
  });

  test('applies every hard doubling index', () => {
    expect(play([6, 4], 10, 4)).toBe('double');
    expect(play([6, 4], 10, 3)).toBe('hit');
    expect(play([6, 4], 'A', 3)).toBe('double');
    expect(play([6, 4], 'A', 2)).toBe('hit');
    expect(play([5, 4], 2, 1)).toBe('double');
    expect(play([5, 4], 2, 0)).toBe('hit');
    expect(play([5, 4], 7, 3)).toBe('double');
    expect(play([5, 4], 7, 2)).toBe('hit');
    expect(play([5, 3], 6, 2)).toBe('double');
    expect(play([5, 3], 6, 1)).toBe('hit');
    expect(play([5, 3], 2, 15)).toBe('double');
    expect(play([5, 3], 3, 9)).toBe('double');
    expect(play([5, 3], 4, 6)).toBe('double');
    expect(play([5, 3], 5, 4)).toBe('double');
    expect(play([5, 3], 5, 3)).toBe('hit');
    expect(play([4, 3], 5, 10)).toBe('double');
    expect(play([4, 3], 6, 9)).toBe('double');
    expect(play([4, 3], 6, 8)).toBe('hit');
    expect(play([5, 6], 'A', -1)).toBe('hit');
    expect(play([5, 6], 'A', 0)).toBe('double');
    expect(play([6, 4], 9, -1)).toBe('hit');
    expect(play([6, 4], 9, 0)).toBe('double');
    expect(play([5, 5], 10, 4)).toBe('double');
  });

  test('applies soft-total indices and H17 basic plays', () => {
    expect(play(['A', 8], 4, 3)).toBe('double');
    expect(play(['A', 8], 4, 2)).toBe('stand');
    expect(play(['A', 8], 5, 1)).toBe('double');
    expect(play(['A', 8], 5, 0)).toBe('stand');
    expect(play(['A', 8], 6, 0, { runningCount: -1 })).toBe('stand');
    expect(play(['A', 8], 6, 0, { runningCount: 0 })).toBe('double');
    expect(play(['A', 6], 2, 1)).toBe('double');
    expect(play(['A', 6], 2, 0)).toBe('hit');
    expect(play(['A', 7], 2, 0)).toBe('double');
    expect(play(['A', 7], 2, 0, { runningCount: -1 })).toBe('stand');
    expect(play(['A', 9], 2, 10)).toBe('double');
    expect(play(['A', 9], 6, 4)).toBe('double');
    expect(play(['A', 9], 6, 3)).toBe('stand');
    expect(play(['A', 8], 2, 8)).toBe('double');
    expect(play(['A', 8], 3, 5)).toBe('double');
    expect(play(['A', 8], 3, 4)).toBe('stand');
    expect(play(['A', 5], 3, 4)).toBe('double');
    expect(play(['A', 4], 3, 7)).toBe('double');
    expect(play(['A', 3], 4, 2)).toBe('double');
    expect(play(['A', 3], 4, 1)).toBe('hit');
    expect(play(['A', 2], 2, 12)).toBe('double');
    expect(play(['A', 2], 4, 3)).toBe('double');
    expect(play(['A', 2], 5, 0, { runningCount: -1 })).toBe('hit');
    expect(play(['A', 2], 5, 0, { runningCount: 0 })).toBe('double');
  });

  test('applies all ten-splitting indices', () => {
    expect(play([10, 10], 4, 6)).toBe('split');
    expect(play([10, 10], 4, 5)).toBe('stand');
    expect(play([10, 10], 5, 5)).toBe('split');
    expect(play([10, 10], 5, 4)).toBe('stand');
    expect(play([10, 10], 6, 4)).toBe('split');
    expect(play([10, 10], 6, 3)).toBe('stand');
    expect(play([10, 10], 2, 10)).toBe('split');
    expect(play([10, 10], 3, 8)).toBe('split');
    expect(play([10, 10], 3, 7)).toBe('stand');
  });

  test('applies the other pair indices with and without DAS', () => {
    const noDas = { rules: { dealerHitsSoft17: true, doubleAfterSplit: false, lateSurrender: true } };
    const noSurrender = { allowSurrender: false };
    expect(play([9, 9], 7, 3)).toBe('split');
    expect(play([9, 9], 7, 2)).toBe('stand');
    expect(play([9, 9], 7, 6, noDas)).toBe('stand');
    expect(play([9, 9], 7, 7, noDas)).toBe('split');
    expect(play([9, 9], 'A', 2)).toBe('split');
    expect(play([9, 9], 'A', 2, noDas)).toBe('stand');
    expect(play([8, 8], 10, 7, noSurrender)).toBe('split');
    expect(play([8, 8], 10, 8, noSurrender)).toBe('stand');
    expect(play([7, 7], 8, 4)).toBe('split');
    expect(play([7, 7], 8, 4, noDas)).toBe('hit');
    expect(play([6, 6], 2, 0, noDas)).toBe('hit');
    expect(play([6, 6], 2, 1, noDas)).toBe('split');
    expect(play([4, 4], 3, 7)).toBe('split');
    expect(play([4, 4], 4, 3)).toBe('split');
    expect(play([4, 4], 4, 2)).toBe('hit');
    expect(play([3, 3], 2, 7, noDas)).toBe('hit');
    expect(play([3, 3], 2, 8, noDas)).toBe('split');
    expect(play([3, 3], 8, 5)).toBe('split');
    expect(play([2, 2], 3, 3, noDas)).toBe('split');
    expect(play([2, 2], 8, 4)).toBe('hit');
  });

  test('basic strategy ignores the count', () => {
    const basic = { ignoreDeviations: true };
    expect(play([10, 6], 9, -4, basic)).toBe('surrender');
    expect(play([10, 5], 10, -4, basic)).toBe('surrender');
    // H17 basic strategy surrenders 15 vs Ace: the chart writes it as an index
    // from the other side (surrender at -1 or higher), and it is still basic.
    expect(play([10, 5], 'A', 6, basic)).toBe('surrender');
    expect(play([10, 5], 'A', -4, basic)).toBe('surrender');
    expect(play([10, 10], 6, 9, basic)).toBe('stand');
    expect(play(['A', 8], 6, -4, basic)).toBe('double');
  });

  test('a hand that cannot double or split plays the next best thing', () => {
    expect(play([5, 6], 6, 0, { allowDouble: false })).toBe('hit');
    expect(play(['A', 7], 5, 0, { allowDouble: false })).toBe('stand');
    expect(play(['A', 6], 5, 0, { allowDouble: false })).toBe('hit');
    expect(play(['A', 8], 5, 2, { allowDouble: false })).toBe('stand');
    expect(play([5, 3], 6, 3, { allowDouble: false })).toBe('hit');
    expect(play([8, 8], 10, 0, { allowSplit: false, allowSurrender: false, runningCount: 1 })).toBe('stand');
    expect(play([8, 8], 6, 0, { allowSplit: false })).toBe('stand');
    expect(play([2, 2], 5, 0, { allowSplit: false })).toBe('hit');
    const evaluation = getDetailedPlay([card(5), card(6)], card(6), 0, { allowDouble: false });
    expect(evaluation.rule).toBe('Hard 11 vs 6: double. Double is not available, so hit.');
  });

  test('names the index in the rule text', () => {
    const evaluation = getDetailedPlay([card(10), card(6)], card(7), 8, { allowSurrender: false });
    expect(evaluation.type).toBe('Hi-Lo Deviation');
    expect(evaluation.rule).toBe('Hard 16 vs 7: stand at TC +8 or higher (basic strategy hits).');
    const basic = getDetailedPlay([card(10), card(6)], card(7), 0, { allowSurrender: false });
    expect(basic.type).toBe('Basic Strategy');
    expect(basic.rule).toBe('Hard 16 vs 7: hit. Stand at TC +8 or higher.');
  });
});

describe('six-deck S17 Hi-Lo deviations', () => {
  const s17 = { dealerHitsSoft17: false, doubleAfterSplit: true, lateSurrender: true };
  const s17NoLs = { ...s17, lateSurrender: false };

  test('doubles 11 vs Ace only from TC +1', () => {
    expect(play([5, 6], 'A', 1, { rules: s17 })).toBe('double');
    expect(play([5, 6], 'A', 0, { rules: s17 })).toBe('hit');
  });

  test('doubles 10 vs Ace from TC +4, not the H17 +3', () => {
    expect(play([6, 4], 'A', 4, { rules: s17 })).toBe('double');
    expect(play([6, 4], 'A', 3, { rules: s17 })).toBe('hit');
  });

  test('doubles soft 19 vs 6 from TC +1 and stands below it', () => {
    expect(play(['A', 8], 6, 1, { rules: s17 })).toBe('double');
    expect(play(['A', 8], 6, 0, { rules: s17, runningCount: 2 })).toBe('stand');
  });

  test('surrenders 15 vs Ace from TC +2, not the H17 −1', () => {
    expect(play([10, 5], 'A', 2, { rules: s17 })).toBe('surrender');
    expect(play([10, 5], 'A', 1, { rules: s17 })).toBe('hit');
    expect(play([10, 5], 'A', -1, { rules: s17 })).toBe('hit');
  });

  test('stands on 15 and 16 vs Ace only from TC +9 without surrender', () => {
    expect(play([10, 6], 'A', 8, { rules: s17NoLs })).toBe('hit');
    expect(play([10, 5], 'A', 8, { rules: s17NoLs })).toBe('hit');
  });

  test('applies the S17-only indices', () => {
    const noDas = { rules: { ...s17, doubleAfterSplit: false } };
    expect(play([10, 6], 7, 12, { rules: s17 })).toBe('surrender');
    expect(play([10, 4], 8, 12, { rules: s17 })).toBe('surrender');
    expect(play([10, 4], 'A', 6, { rules: s17 })).toBe('surrender');
    expect(play([10, 7], 'A', 0, { rules: s17 })).toBe('stand');
    expect(play([8, 8], 'A', 0, { rules: s17 })).toBe('split');
    expect(play([10, 6], 'A', 9, { rules: s17NoLs })).toBe('stand');
    expect(play([10, 5], 'A', 9, { rules: s17NoLs })).toBe('stand');
    expect(play([10, 2], 6, -1, { rules: s17 })).toBe('hit');
    expect(play([10, 2], 6, 0, { rules: s17 })).toBe('stand');
    expect(play([5, 4], 8, 8, { rules: s17 })).toBe('double');
    expect(play([4, 3], 4, 13, { rules: s17 })).toBe('double');
    expect(play(['A', 7], 2, 0, { rules: s17, runningCount: 1 })).toBe('double');
    expect(play(['A', 7], 2, 0, { rules: s17, runningCount: 0 })).toBe('stand');
    expect(play(['A', 7], 'A', 1, { rules: s17 })).toBe('stand');
    expect(play(['A', 7], 'A', 0, { rules: s17 })).toBe('hit');
    expect(play(['A', 5], 2, 13, { rules: s17 })).toBe('double');
    expect(play(['A', 4], 4, 0, { rules: s17, runningCount: -1 })).toBe('hit');
    expect(play(['A', 3], 5, -2, { rules: s17 })).toBe('hit');
    expect(play(['A', 2], 6, -2, { rules: s17 })).toBe('hit');
    expect(play(['A', 2], 6, -1, { rules: s17 })).toBe('double');
    expect(play([9, 9], 'A', 3, { rules: s17 })).toBe('split');
    expect(play([9, 9], 'A', 2, { rules: s17 })).toBe('stand');
    expect(play([8, 8], 10, 9, { rules: s17NoLs })).toBe('stand');
    expect(play([8, 8], 10, 8, { rules: s17NoLs })).toBe('split');
    expect(play([4, 4], 5, -1, { rules: s17 })).toBe('hit');
    expect(play([4, 4], 5, 0, { rules: s17 })).toBe('split');
    expect(play([3, 3], 2, 0, { rules: s17, runningCount: -1 })).toBe('hit');
    expect(play([3, 3], 2, 0, { rules: s17, runningCount: 0 })).toBe('split');
    expect(play([3, 3], 4, 0, { ...noDas, runningCount: -1 })).toBe('hit');
    expect(play([3, 3], 4, 0, { ...noDas, runningCount: 0 })).toBe('split');
    expect(play([6, 6], 2, 2, noDas)).toBe('split');
    expect(play([6, 6], 2, 1, noDas)).toBe('hit');
  });

  test('never surrenders without late surrender', () => {
    expect(play([10, 6], 8, 6, { rules: s17NoLs })).toBe('hit');
    expect(play([10, 4], 10, 6, { rules: s17NoLs })).toBe('hit');
    expect(play([10, 6], 9, 4, { rules: s17NoLs })).toBe('stand');
  });
});

describe('rule-aware index set', () => {
  const rulesFor = (h17, ls) => ({ dealerHitsSoft17: h17, doubleAfterSplit: true, lateSurrender: ls });
  const codes = rules => getDeviations(rules).map(d => `${d.cell.hand}v${d.cell.dealer} ${d.cell.code}`);

  test('H17 and S17 get their own Ace indices', () => {
    expect(codes(rulesFor(true, true))).toEqual(expect.arrayContaining(['10v11 D ≥ +3', '15v11 R ≥ −1', 'A,8v6 S RC<0']));
    expect(codes(rulesFor(true, true))).not.toEqual(expect.arrayContaining(['11v11 D ≥ +1']));
    expect(codes(rulesFor(false, true))).toEqual(expect.arrayContaining(['10v11 D ≥ +4', '11v11 D ≥ +1', '15v11 R ≥ +2', 'A,8v6 D ≥ +1']));
    expect(codes(rulesFor(false, true))).not.toEqual(expect.arrayContaining(['10v11 D ≥ +3', '16v11 S ≥ +3', '15v11 S ≥ +5']));
  });

  test('no LS drops every surrender index', () => {
    [true, false].forEach((h17) => {
      expect(getDeviations(rulesFor(h17, false)).some(d => d.play.action === 'surrender')).toBe(false);
      expect(getDeviationGuideGroups(rulesFor(h17, false)).map(g => g.title)).not.toContain('Surrender');
    });
  });

  test('the index list follows the chart, cell for cell', () => {
    const h17 = codes(rulesFor(true, true));
    expect(h17).toHaveLength(75);
    expect(h17).toEqual(expect.arrayContaining([
      '16v9 H ≤ −1', '15v10 H RC<0', '8,8v10 R ≥ +1', '8,8v10 S ≥ +8', '16v10 S RC>0',
      '11v11 H ≤ −1', '10v9 H ≤ −1', 'A,7v2 S RC<0', 'A,2v5 H RC<0', 'A,10v6 D ≥ +7', '9,9v7 P ≥ +3',
    ]));
    const s17 = codes(rulesFor(false, true));
    expect(s17).toHaveLength(84);
    expect(s17).toEqual(expect.arrayContaining([
      '16v7 R ≥ +12', '14v11 R ≥ +6', 'A,7v2 D RC>0', 'A,7v11 S ≥ +1', '4,4v5 H ≤ −1', '3,3v2 H RC<0',
    ]));
    const noDas = getDeviations({ dealerHitsSoft17: true, doubleAfterSplit: false, lateSurrender: true })
      .map(d => `${d.cell.hand}v${d.cell.dealer} ${d.cell.code}`);
    expect(noDas).toEqual(expect.arrayContaining(['9,9v7 P ≥ +7', '8,8v10 S ≥ +5', '6,6v2 P ≥ +1', '3,3v2 P ≥ +8']));
    expect(noDas).not.toEqual(expect.arrayContaining(['7,7v8 P ≥ +4']));
  });

  test('the guide names the active index set', () => {
    expect(describeIndexSet(rulesFor(true, true))).toBe('Expanded H17 indices, DAS, late surrender');
    expect(describeIndexSet(rulesFor(false, false))).toBe('Expanded S17 indices, DAS, no surrender');
  });

  test('a pair at the four-hand limit is never told to split', () => {
    const rules = { dealerHitsSoft17: true, doubleAfterSplit: true, lateSurrender: true };
    ['A', 2, 3, 4, 6, 7, 8, 9].forEach((value) => {
      [2, 5, 6, 7, 10, 'A'].forEach((dealer) => {
        [-4, 0, 3, 8].forEach((trueCount) => {
          const result = getDetailedPlay([card(value), card(value)], card(dealer), trueCount, {
            allowDouble: true, allowSplit: false, allowSurrender: false, rules, runningCount: trueCount,
          });
          expect(result.action).not.toBe('split');
        });
      });
    });
    const eights = getDetailedPlay([card(8), card(8)], card(6), 0, { allowSplit: false, allowSurrender: false, rules });
    expect(eights.action).toBe('stand');
    expect(eights.rule).toContain('cannot be split again');
  });
});
