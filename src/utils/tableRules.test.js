import { describe, expect, test } from 'vitest';
import { DEFAULT_RULES, matchesPreset, normalizeRules, RULE_PRESETS } from './tableRules';

describe('casino rule presets', () => {
  const preset = id => RULE_PRESETS.find(entry => entry.id === id);

  test('Ballys is six-deck H17 with DAS and late surrender', () => {
    expect(preset('ballys').rules).toMatchObject({
      blackjackPayout: 1.5, dealerHitsSoft17: true, decks: 6, doubleAfterSplit: true, lateSurrender: true, penetration: 0.7, tableMin: 50,
    });
    expect(preset('ballys').bankroll).toBeGreaterThanOrEqual(50 * 100);
  });

  test('Rivers is six-deck S17 with DAS and no surrender', () => {
    expect(preset('rivers').rules).toMatchObject({
      blackjackPayout: 1.5, dealerHitsSoft17: false, decks: 6, doubleAfterSplit: true, lateSurrender: false, penetration: 0.7, tableMin: 100,
    });
    expect(preset('rivers').bankroll).toBeGreaterThanOrEqual(100 * 100);
  });

  test('a preset survives normalizing and is recognized afterwards', () => {
    RULE_PRESETS.forEach((entry) => {
      const rules = normalizeRules({ ...DEFAULT_RULES, decks: 2, ...entry.rules });
      expect(rules).toEqual(entry.rules);
      expect(matchesPreset(rules, entry)).toBe(true);
      expect(RULE_PRESETS.filter(other => matchesPreset(rules, other))).toHaveLength(1);
    });
  });

  test('changing any rule leaves the preset', () => {
    expect(matchesPreset({ ...preset('ballys').rules, decks: 8 }, preset('ballys'))).toBe(false);
  });
});
