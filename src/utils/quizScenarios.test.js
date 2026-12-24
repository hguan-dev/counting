import { describe, expect, test } from 'vitest';
import { Card } from '../models/Card';
import { getDetailedPlay } from './strategyEngine';
import { DEFAULT_RULES } from './tableRules';
import { buildQuizScenario, cardsForHand, getEvGap, isDifficultSpot, QUIZ_MAX_EV_GAP } from './quizScenarios';

const spot = (values, dealer, trueCount = 0) => {
  const cards = values.map(value => new Card('♠', value));
  const dealerCard = new Card('♥', dealer);
  const evaluation = getDetailedPlay(cards, dealerCard, trueCount, { rules: DEFAULT_RULES });
  return { cards, dealerCard, evaluation, rules: DEFAULT_RULES, trueCount };
};

describe('quiz scenarios', () => {
  test('obvious spots are left out and close calls are kept', () => {
    expect(isDifficultSpot(spot(['5', '6'], '6'))).toBe(false);
    expect(isDifficultSpot(spot(['10', '9'], '7'))).toBe(false);
    expect(isDifficultSpot(spot(['10', '6'], '10'))).toBe(true);
    expect(isDifficultSpot(spot(['A', '7'], '2'))).toBe(true);
    expect(isDifficultSpot(spot(['10', '2'], '3'))).toBe(true);
  });

  const seeded = (seed) => {
    let state = seed;
    return () => {
      state = (state * 16807) % 2147483647;
      return state / 2147483647;
    };
  };
  const S17_NO_LS = { ...DEFAULT_RULES, dealerHitsSoft17: false, lateSurrender: false };

  test('builds two cards for every kind of chart hand', () => {
    const random = seeded(3);
    for (let index = 0; index < 50; index += 1) {
      const hard = cardsForHand('16', random);
      expect(hard[0].numericValue + hard[1].numericValue).toBe(16);
      expect(hard[0].numericValue).not.toBe(hard[1].numericValue);
      expect(cardsForHand('A,7', random).map(card => card.numericValue)).toEqual([11, 7]);
      expect(cardsForHand('10,10', random).map(card => card.numericValue)).toEqual([10, 10]);
      expect(cardsForHand('7', random).reduce((sum, card) => sum + card.numericValue, 0)).toBe(7);
    }
  });

  test('most questions are index plays or rule plays', () => {
    const random = seeded(7);
    const kinds = { close: 0, deviation: 0, rule: 0 };
    for (let index = 0; index < 600; index += 1) kinds[buildQuizScenario(DEFAULT_RULES, random).kind] += 1;
    expect(kinds.deviation / 600).toBeGreaterThan(0.45);
    expect(kinds.rule / 600).toBeGreaterThan(0.18);
    expect(kinds.close / 600).toBeLessThan(0.3);
  });

  test('index questions sit on or next to an index and fire about half the time', () => {
    [DEFAULT_RULES, S17_NO_LS].forEach((rules) => {
      const random = seeded(11);
      let asked = 0;
      let fired = 0;
      for (let index = 0; index < 800; index += 1) {
        const scenario = buildQuizScenario(rules, random);
        if (scenario.kind !== 'deviation') continue;
        asked += 1;
        if (scenario.evaluation.type !== 'Basic Strategy') fired += 1;
        const again = getDetailedPlay(scenario.cards, scenario.dealerCard, scenario.trueCount, {
          allowSurrender: scenario.surrenderAllowed, rules,
        });
        expect(again.action).toBe(scenario.evaluation.action);
        // The play at this count differs from the play a few counts away.
        const plays = new Set([-3, -2, -1, 0, 1, 2, 3].map(shift => getDetailedPlay(
          scenario.cards, scenario.dealerCard, scenario.trueCount + shift, { allowSurrender: scenario.surrenderAllowed, rules },
        ).action));
        expect(plays.size).toBeGreaterThan(1);
      }
      expect(fired / asked).toBeGreaterThan(0.35);
      expect(fired / asked).toBeLessThan(0.75);
    });
  });

  test('no surrender is offered where the table has none', () => {
    const random = seeded(5);
    for (let index = 0; index < 300; index += 1) {
      expect(buildQuizScenario(S17_NO_LS, random).evaluation.action).not.toBe('surrender');
    }
  });

  test('every close-call question is a close call or a count deviation', () => {
    const random = seeded(7);
    for (let index = 0; index < 300; index += 1) {
      const scenario = buildQuizScenario(DEFAULT_RULES, random);
      if (scenario.kind !== 'close') continue;
      const closeCall = getEvGap({ ...scenario, rules: DEFAULT_RULES }) < QUIZ_MAX_EV_GAP;
      expect(closeCall || scenario.evaluation.type !== 'Basic Strategy').toBe(true);
    }
  });
});
