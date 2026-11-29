// Worker: plays baccarat shoes and records, before every coup, the unseen
// composition, the cards left in the shoe and the exact event probabilities.
import { parentPort, workerData } from 'node:worker_threads';
import { coupProbabilities, EVENT_COUNT } from '../src/baccarat/exactEv.js';

const { decks, shoes, cutCards, seed } = workerData;
const STRIDE = 11 + EVENT_COUNT;

let state = seed >>> 0;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const BANKER_DRAWS = (total, third) => {
  if (total <= 2) return true;
  if (total === 3) return third !== 8;
  if (total === 4) return third >= 2 && third <= 7;
  if (total === 5) return third >= 4 && third <= 7;
  if (total === 6) return third === 6 || third === 7;
  return false;
};

const total = decks * 52;
const shoe = new Uint8Array(total);
const rows = [];
const probabilities = new Float64Array(EVENT_COUNT);

for (let s = 0; s < shoes; s++) {
  let k = 0;
  for (let v = 0; v < 10; v++) {
    const copies = (v === 0 ? 16 : 4) * decks;
    for (let i = 0; i < copies; i++) shoe[k++] = v;
  }
  for (let i = total - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const swap = shoe[i]; shoe[i] = shoe[j]; shoe[j] = swap;
  }
  const unseen = Array.from({ length: 10 }, (_, v) => (v === 0 ? 16 : 4) * decks);
  let top = 0;
  // Burn: the first card is shown, then that many cards are discarded unseen.
  const burn = shoe[top++];
  unseen[burn]--;
  top += burn === 0 ? 10 : burn;

  let last = false;
  while (!last) {
    const left = total - top;
    if (left <= cutCards) last = true;
    coupProbabilities(unseen, probabilities);
    const row = new Float64Array(STRIDE);
    for (let v = 0; v < 10; v++) row[v] = unseen[v];
    row[10] = left;
    row.set(probabilities, 11);
    rows.push(row);

    const draw = () => { const v = shoe[top++]; unseen[v]--; return v; };
    const p1 = draw(); const b1 = draw(); const p2 = draw(); const b2 = draw();
    const pt = (p1 + p2) % 10;
    const bt = (b1 + b2) % 10;
    if (pt < 8 && bt < 8) {
      if (pt <= 5) {
        const third = draw();
        if (BANKER_DRAWS(bt, third)) draw();
      } else if (bt <= 5) {
        draw();
      }
    }
  }
}

const out = new Float64Array(rows.length * STRIDE);
rows.forEach((row, index) => out.set(row, index * STRIDE));
parentPort.postMessage(out, [out.buffer]);
