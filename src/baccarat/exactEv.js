// Exact expectation of every 5 Treasures wager for any remaining shoe.
// `counts[v]` is how many unseen cards have point value v (index 0 holds the
// tens and faces). Every way the next coup can come out is enumerated without
// replacement, so the result is the true edge, not an estimate from a count.

import { TIE_PAYS } from './engine.js';

export const EVENT = {
  playerWin: 0,
  bankerWin: 1,
  tie: 2,
  fortune7: 3,
  golden8: 4,
  heavenlyOne: 5,
  heavenlyBoth: 6,
  blazingThree: 7,
  blazingTwo: 8,
  any: 9,
};
export const EVENT_COUNT = 10;

// Banker draws on [bankerTotal][player's third card].
const BANKER_DRAWS = Array.from({ length: 10 }, (_, total) => (
  Array.from({ length: 10 }, (_, third) => {
    if (total <= 2) return true;
    if (total === 3) return third !== 8;
    if (total === 4) return third >= 2 && third <= 7;
    if (total === 5) return third >= 4 && third <= 7;
    if (total === 6) return third === 6 || third === 7;
    return false;
  })
));

export const coupProbabilities = (counts, out = new Float64Array(EVENT_COUNT)) => {
  out.fill(0);
  const c = Array.from(counts);
  let total = 0;
  for (let v = 0; v < 10; v++) total += c[v];
  if (total < 6) return null;

  const firstFour = total * (total - 1) * (total - 2) * (total - 3);
  const fifth = total - 4;
  const sixth = total - 5;

  const record = (pf, pThree, bf, bThree, weight) => {
    const seven = pf === 7 && bf === 7;
    let hit = false;
    if (pf > bf) {
      out[0] += weight;
      if (pThree && pf === 8) { out[4] += weight; hit = true; }
    } else if (bf > pf) {
      out[1] += weight;
      if (bThree && bf === 7) { out[3] += weight; hit = true; }
    } else {
      out[2] += weight;
      if (seven && pThree === bThree) {
        out[pThree ? 7 : 8] += weight;
        hit = true;
      }
    }
    const nines = (pThree && pf === 9 ? 1 : 0) + (bThree && bf === 9 ? 1 : 0);
    if (nines === 2) { out[6] += weight; hit = true; }
    else if (nines === 1) { out[5] += weight; hit = true; }
    if (hit) out[9] += weight;
  };

  for (let a = 0; a < 10; a++) {
    if (c[a] === 0) continue;
    const wa = c[a];
    c[a]--;
    for (let b = a; b < 10; b++) {
      if (c[b] === 0) continue;
      const wb = wa * c[b] * (a === b ? 1 : 2);
      c[b]--;
      const pt = (a + b) % 10;
      for (let d = 0; d < 10; d++) {
        if (c[d] === 0) continue;
        const wd = wb * c[d];
        c[d]--;
        for (let e = d; e < 10; e++) {
          if (c[e] === 0) continue;
          const w4 = (wd * c[e] * (d === e ? 1 : 2)) / firstFour;
          const bt = (d + e) % 10;
          if (pt >= 8 || bt >= 8) {
            record(pt, false, bt, false, w4);
            continue;
          }
          c[e]--;
          if (pt <= 5) {
            for (let x = 0; x < 10; x++) {
              if (c[x] === 0) continue;
              const w5 = (w4 * c[x]) / fifth;
              const pf = (pt + x) % 10;
              if (BANKER_DRAWS[bt][x]) {
                c[x]--;
                for (let y = 0; y < 10; y++) {
                  if (c[y] === 0) continue;
                  record(pf, true, (bt + y) % 10, true, (w5 * c[y]) / sixth);
                }
                c[x]++;
              } else {
                record(pf, true, bt, false, w5);
              }
            }
          } else if (bt <= 5) {
            for (let y = 0; y < 10; y++) {
              if (c[y] === 0) continue;
              record(pt, false, (bt + y) % 10, true, (w4 * c[y]) / fifth);
            }
          } else {
            record(pt, false, bt, false, w4);
          }
          c[e]++;
        }
        c[d]++;
      }
      c[b]++;
    }
    c[a]++;
  }
  return out;
};

// Expected value per unit staked on each wager, given event probabilities.
export const wagerEvs = (p, rules = {}) => {
  const blazingTwo = rules.blazingTwoCardPays ?? 50;
  return {
    banker: rules.commissionFree ? p[1] - p[3] - p[0] : 0.95 * p[1] - p[0],
    blazing7: 201 * p[7] + (blazingTwo + 1) * p[8] - 1,
    coverAll: 7 * p[9] - 1,
    fortune7: 41 * p[3] - 1,
    golden8: 26 * p[4] - 1,
    heavenly9: 76 * p[6] + 11 * p[5] - 1,
    player: p[0] - p[1],
    tie: (TIE_PAYS + 1) * p[2] - 1,
  };
};

// Variance of the result per unit staked, for Kelly sizing.
export const wagerVariances = (p, rules = {}) => {
  const blazingTwo = rules.blazingTwoCardPays ?? 50;
  const evs = wagerEvs(p, rules);
  const spread = (outcomes) => {
    let hit = 0;
    let second = 0;
    outcomes.forEach(([probability, pays]) => { hit += probability; second += probability * pays * pays; });
    return second + (1 - hit);
  };
  const bankerSecond = rules.commissionFree ? p[1] - p[3] + p[0] : 0.9025 * p[1] + p[0];
  return {
    banker: bankerSecond - evs.banker ** 2,
    blazing7: spread([[p[7], 200], [p[8], blazingTwo]]) - evs.blazing7 ** 2,
    coverAll: spread([[p[9], 6]]) - evs.coverAll ** 2,
    fortune7: spread([[p[3], 40]]) - evs.fortune7 ** 2,
    golden8: spread([[p[4], 25]]) - evs.golden8 ** 2,
    heavenly9: spread([[p[6], 75], [p[5], 10]]) - evs.heavenly9 ** 2,
    player: p[0] + p[1] - evs.player ** 2,
    tie: spread([[p[2], TIE_PAYS]]) - evs.tie ** 2,
  };
};

export const freshShoeCounts = decks => Array.from({ length: 10 }, (_, v) => (v === 0 ? 16 : 4) * decks);

export const shoeEvs = (counts, rules) => {
  const probabilities = coupProbabilities(counts);
  return probabilities ? wagerEvs(probabilities, rules) : null;
};
