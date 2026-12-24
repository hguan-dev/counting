import { cellAt, getStrategyTables, indexApplies, indexPhrase } from './strategyTables';

export const calculateTotal = (cards) => {
  if (!cards || !Array.isArray(cards)) return 0;
  let sum = 0;
  let aces = 0;
  cards.forEach(c => {
    let val = c.numericValue !== undefined ? c.numericValue : (['J', 'Q', 'K'].includes(c.value) ? 10 : c.value === 'A' ? 11 : parseInt(c.value, 10) || 0);
    sum += val;
    if (c.value === 'A') aces += 1;
  });
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces -= 1;
  }
  return sum;
};

export const isSoftHand = (cards) => {
  if (!cards || !Array.isArray(cards)) return false;
  let hardTotal = 0;
  let aces = 0;
  cards.forEach((card) => {
    if (card.value === 'A') {
      hardTotal += 1;
      aces += 1;
    } else if (['J', 'Q', 'K'].includes(card.value)) {
      hardTotal += 10;
    } else {
      hardTotal += Number(card.numericValue ?? card.value) || 0;
    }
  });
  return aces > 0 && hardTotal + 10 <= 21;
};

const getNumericValue = (card) => (
  card.numericValue !== undefined
    ? card.numericValue
    : (['J', 'Q', 'K'].includes(card.value) ? 10 : card.value === 'A' ? 11 : Number(card.value))
);

const BASIC = 'Basic Strategy';
const DEVIATION = 'Hi-Lo Deviation';
const VERB = { double: 'double', hit: 'hit', none: null, split: 'split', stand: 'stand', surrender: 'surrender' };
const capitalize = text => text.charAt(0).toUpperCase() + text.slice(1);
const pairName = value => (value === 11 ? 'A,A' : `${value},${value}`);

/**
 * Multi-deck basic strategy with the expanded Hi-Lo index plays on top, read
 * from the tables in strategyTables.js.
 *
 * `rules` picks the tables: dealerHitsSoft17 (H17 vs S17), doubleAfterSplit
 * (DAS), and lateSurrender. `allowSurrender` additionally gates surrender for
 * the specific hand (e.g. it is no longer a two-card hand). Pass
 * `ignoreDeviations` to get pure basic strategy regardless of the count.
 * Basic strategy is the play at a neutral count, so an index written from the
 * other side (15 vs Ace: surrender at -1 or higher) still reads as basic.
 * Zero indices are running-count plays, so pass `runningCount` when you have
 * it; otherwise the true count stands in for its sign.
 *
 * A hand is checked for surrender first, then for a split, then played as
 * its soft or hard total. Pass `allowSplit: false` for a pair that cannot be
 * split again, and `allowDouble: false` for a hand that cannot double (three
 * cards, or a split hand without double after split): it then plays soft 18
 * and up as a stand and anything else as a hit.
 */
export const getDetailedPlay = (
  pCards,
  dUpCard,
  tc,
  {
    allowDouble = true,
    allowSplit = true,
    allowSurrender = true,
    ignoreDeviations = false,
    rules = null,
    runningCount = null,
  } = {},
) => {
  const options = { allowDouble, allowSplit, allowSurrender, rules };
  if (ignoreDeviations) {
    const neutral = getDetailedPlay(pCards, dUpCard, 0, { ...options, runningCount: 0 });
    return { ...neutral, type: BASIC };
  }

  const tables = getStrategyTables(rules);
  const surrenderOffered = (rules ? Boolean(rules.lateSurrender) : true) && allowSurrender;

  const d = getNumericValue(dUpCard);
  const p = calculateTotal(pCards);
  const isPair = pCards.length === 2 && getNumericValue(pCards[0]) === getNumericValue(pCards[1]);
  const pairValue = isPair ? getNumericValue(pCards[0]) : null;
  const isSoft = isSoftHand(pCards);
  const rc = Number.isFinite(runningCount) ? runningCount : tc;
  const versus = `vs ${d === 11 ? 'Ace' : d}`;

  // Index plays that fired on the way to the decision, and those that did not.
  const fired = [];
  const pending = [];
  const read = (cell, label, declined) => {
    if (!cell) return 'none';
    if (!cell.index) return cell.base;
    const applies = indexApplies(cell.index, tc, rc);
    const verb = VERB[cell.index.action];
    const text = `${verb ? capitalize(verb) : declined} ${indexPhrase(cell.index)}`;
    if (applies) fired.push({ action: cell.index.action, base: cell.base, label, text });
    else pending.push(text);
    return applies ? cell.index.action : cell.base;
  };

  const finish = (wanted, label) => {
    const action = wanted === 'double' && !allowDouble ? (p >= 18 ? 'stand' : 'hit') : wanted;
    // A deviation is a play the count changed: compare with the neutral count.
    const neutralCount = tc === 0 && rc === 0;
    const isDeviation = fired.length > 0 && !neutralCount
      && getDetailedPlay(pCards, dUpCard, 0, { ...options, runningCount: 0 }).action !== action;
    // The last index that fired explains the play only if it produced it. One
    // that declined a surrender or a split leaves the total's own play to state.
    const last = fired[fired.length - 1];
    const lastDecides = Boolean(last) && last.label === label && last.action === wanted;
    const sentences = fired.slice(0, lastDecides ? -1 : fired.length)
      .map(entry => `${entry.label} ${versus}: ${entry.text.charAt(0).toLowerCase()}${entry.text.slice(1)}.`);
    if (lastDecides) {
      const basicVerb = isDeviation ? VERB[last.base] : null;
      const instead = basicVerb ? ` (basic strategy ${basicVerb === 'hit' ? 'hits' : `${basicVerb}s`})` : '';
      sentences.push(`${label} ${versus}: ${last.text.charAt(0).toLowerCase()}${last.text.slice(1)}${instead}.`);
    } else {
      sentences.push(`${label} ${versus}: ${wanted}.`);
    }
    if (action !== wanted) sentences.push(`Double is not available, so ${action}.`);
    if (isPair && !allowSplit) sentences.push('This pair cannot be split again, so it plays as its total.');
    pending.forEach(text => sentences.push(`${text}.`));
    return { action, rule: sentences.join(' '), type: isDeviation ? DEVIATION : BASIC };
  };

  const hardLabel = `Hard ${p}`;

  // Late surrender on the original two cards. 8,8 has its own row; any other
  // pair is looked up by its total.
  if (surrenderOffered && pCards.length === 2 && !isSoft) {
    const hand = pairValue === 8 ? '8,8' : String(p);
    const label = pairValue === 8 ? '8,8' : hardLabel;
    if (read(cellAt(tables.surrender, hand, d), label, 'No surrender') === 'surrender') {
      return finish('surrender', label);
    }
  }

  if (isPair && allowSplit) {
    const label = pairName(pairValue);
    if (read(cellAt(tables.pairs, pairValue, d), label, 'No split') === 'split') {
      return finish('split', label);
    }
  }

  if (isSoft) {
    if (p < 13) return finish('hit', `Soft ${p}`);
    return finish(read(cellAt(tables.soft, p, d), `Soft ${p}`), `Soft ${p}`);
  }
  if (p >= 18) return finish('stand', hardLabel);
  if (p <= 6) return finish('hit', hardLabel);
  return finish(read(cellAt(tables.hard, p, d), hardLabel), hardLabel);
};
