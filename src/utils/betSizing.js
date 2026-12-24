export const BET_UNIT = 25;
export const TABLE_MIN_BET = 5;
export const TABLE_MAX_BET = 10000;
export const CHIP_STEP = 2.5;

const ALL_CHIPS = [1000, 500, 100, 25, 5, 2.5];

/**
 * Limits and chips for a table. From a $25 minimum up the table plays in
 * green chips and larger, so wagers move in $25 steps. Below that every chip
 * is in play and the step is the $2.50 chip.
 */
export const getTableLimits = (rules = null) => {
  const min = rules?.tableMin ?? TABLE_MIN_BET;
  const step = min >= 25 ? 25 : CHIP_STEP;
  return { chips: ALL_CHIPS.filter(chip => chip >= step), max: TABLE_MAX_BET, min, step };
};

const DEFAULT_LIMITS = getTableLimits();

/** Nearest legal wager to an amount. */
export const clampWager = (amount, limits = DEFAULT_LIMITS) => (
  Math.min(limits.max, Math.max(limits.min, Math.round(amount / limits.step) * limits.step))
);

// A legal wager sits between the table limits on a whole number of steps.
export const isValidTableWager = (wager, limits = DEFAULT_LIMITS) => (
  Number.isFinite(wager)
  && wager >= limits.min
  && wager <= limits.max
  && Math.abs(wager / limits.step - Math.round(wager / limits.step)) < 1e-9
);

export const getRecommendedWager = (trueCount) => {
  if (trueCount >= 5) return 200;
  if (trueCount === 4) return 150;
  if (trueCount === 3) return 100;
  if (trueCount === 2) return 50;
  return BET_UNIT;
};

export const BET_RAMP_GUIDE_ROWS = [
  ['+1 or lower', '$25', '1 unit'],
  ['+2', '$50', '2 units'],
  ['+3', '$100', '4 units'],
  ['+4', '$150', '6 units'],
  ['+5 or higher', '$200', '8 units'],
];
