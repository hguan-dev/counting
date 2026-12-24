export const CHIP_DENOMINATIONS = [1000, 500, 100, 25, 5, 2.5];
const DENOMINATIONS = CHIP_DENOMINATIONS;

// What the rack holds back in each small chip before it colors up to blacks,
// so a bet like $75 or $125 can always be clicked out: at least 8 greens
// whenever the rack has $200 or more.
const SMALL_CHIP_FLOAT = { 25: 300, 5: 50, 2.5: 10 };

// Break a bankroll into a realistic rack: the first $2,000 as playing chips
// (blacks, greens, reds, pinks), anything above as $500 / $1,000 checks.
export const breakIntoStacks = (amount, chips) => {
  const counts = {};
  let remaining = Math.max(0, Math.round(amount * 2) / 2);
  const highRoll = Math.max(0, remaining - 2000);
  let high = highRoll;
  [1000, 500].forEach((denomination) => {
    counts[denomination] = Math.floor(high / denomination);
    high -= counts[denomination] * denomination;
  });
  remaining -= highRoll - high;
  const small = [25, 5, 2.5].filter(denomination => chips.includes(denomination));
  const floatBelow = denomination => small
    .filter(chip => chip < denomination)
    .reduce((sum, chip) => sum + SMALL_CHIP_FLOAT[chip], 0);
  [100, ...small].forEach((denomination) => {
    const spendable = Math.max(0, remaining - floatBelow(denomination));
    counts[denomination] = Math.floor(spendable / denomination + 1e-9);
    remaining -= counts[denomination] * denomination;
  });
  return DENOMINATIONS
    .filter(denomination => counts[denomination] > 0)
    .map(denomination => ({ count: counts[denomination], denomination }));
};
