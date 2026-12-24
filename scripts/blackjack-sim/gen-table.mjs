// Builds a flat decision table from the trainer's own strategy engine, so the
// simulation plays exactly the chart and index plays the app grades against.
// spread.mjs runs this through vite-node when a table is missing:
//   vite-node gen-table.mjs <h17|s17> <ls|nols> <output file>
import { writeFileSync } from 'node:fs';
import { getDetailedPlay } from '../../src/utils/strategyEngine.js';
import { Card } from '../../src/models/Card.js';

const h17 = process.argv[2] !== 's17';
const surrender = process.argv[3] !== 'nols';
const out = process.argv[4];
const rules = { blackjackPayout: 1.5, dealerHitsSoft17: h17, decks: 6, doubleAfterSplit: true, lateSurrender: surrender, penetration: 0.8 };
const card = v => new Card('♠', v === 11 ? 'A' : String(v));
const ACTION = { stand: 0, hit: 1, double: 2, split: 3, surrender: 4 };
const TC_MIN = -7; const TC_N = 15;
// kinds: 0 hard two-card, 1 hard 3+, 2 soft two-card, 3 soft 3+, 4 pair
const table = new Int8Array(5 * 22 * 12 * TC_N * 2 * 2).fill(-1);
const index = (kind, val, dealer, tc, rcNeg, surr) => ((((kind * 22 + val) * 12 + dealer) * TC_N + (tc - TC_MIN)) * 2 + rcNeg) * 2 + surr;

const handsFor = (kind, val) => {
  if (kind === 0) { // hard, two different non-ace cards
    for (let a = 2; a <= 10; a++) { const b = val - a; if (b > a && b <= 10) return [a, b]; }
    return null;
  }
  if (kind === 1) {
    if (val >= 6 && val <= 14) return [2, 2, val - 4];
    if (val >= 15 && val <= 21) return [10, 3, val - 13];
    return null;
  }
  if (kind === 2) return val >= 13 && val <= 20 ? [11, val - 11] : null;
  if (kind === 3) {
    if (val === 13) return [11, 11, 11];
    if (val === 14) return [11, 11, 2];
    if (val >= 15 && val <= 21) return [11, 2, val - 13];
    return null;
  }
  return val >= 2 && val <= 11 ? [val, val] : null;
};

for (let kind = 0; kind < 5; kind++) {
  for (let val = 2; val <= 21; val++) {
    const hand = handsFor(kind, val);
    for (let dealer = 2; dealer <= 11; dealer++) {
      for (let tc = TC_MIN; tc < TC_MIN + TC_N; tc++) {
        for (let rcNeg = 0; rcNeg < 2; rcNeg++) {
          for (let surr = 0; surr < 2; surr++) {
            let action;
            if (!hand) {
              // Totals that only arise as an unsplittable pair, or never.
              if (kind === 2 && val === 12) action = 1;
              else if (kind === 0 && val === 20) action = 0;
              else action = val >= 17 ? 0 : 1;
            } else {
              const twoCard = kind === 0 || kind === 2 || kind === 4;
              const play = getDetailedPlay(hand.map(card), card(dealer), tc, {
                allowSurrender: twoCard && surr === 1,
                rules,
                // The table only keeps the sign, so a running count of exactly
                // zero plays as positive.
                runningCount: rcNeg ? -1 : 1,
              });
              action = ACTION[play.action];
              if (action === undefined) throw new Error(`unknown action ${play.action}`);
              if (!twoCard && action === 2) action = (kind === 3 && val >= 18) ? 0 : 1;
              if (!twoCard && (action === 3 || action === 4)) throw new Error('bad multi-card action');
              if (kind !== 4 && action === 3) throw new Error('split on a non-pair');
            }
            table[index(kind, val, dealer, tc, rcNeg, surr)] = action;
          }
        }
      }
    }
  }
}
writeFileSync(out, JSON.stringify({ h17, surrender, tcMin: TC_MIN, tcN: TC_N, table: Array.from(table) }));
console.log(`wrote ${out}`, { h17, surrender });
