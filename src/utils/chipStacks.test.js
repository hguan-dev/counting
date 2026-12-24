import { describe, expect, it } from 'vitest';
import { breakIntoStacks } from './chipStacks';
import { getTableLimits } from './betSizing';

const total = stacks => stacks.reduce((sum, { count, denomination }) => sum + count * denomination, 0);
const countOf = (stacks, denomination) => stacks.find(stack => stack.denomination === denomination)?.count ?? 0;

describe('breakIntoStacks', () => {
  it('keeps a stack of greens on a casino trip bankroll', () => {
    [[50, 15000], [100, 10000], [50, 14925], [100, 9700]].forEach(([tableMin, bankroll]) => {
      const stacks = breakIntoStacks(bankroll, getTableLimits({ tableMin }).chips);
      expect(countOf(stacks, 25)).toBeGreaterThanOrEqual(8);
      expect(total(stacks)).toBe(bankroll);
    });
  });

  it('keeps every small chip on a low table', () => {
    const stacks = breakIntoStacks(2000, getTableLimits({ tableMin: 5 }).chips);
    [25, 5, 2.5].forEach(chip => expect(countOf(stacks, chip)).toBeGreaterThan(0));
    expect(total(stacks)).toBe(2000);
  });

  it('never invents chips on a short bankroll', () => {
    const stacks = breakIntoStacks(125, getTableLimits({ tableMin: 50 }).chips);
    expect(total(stacks)).toBe(125);
  });
});
