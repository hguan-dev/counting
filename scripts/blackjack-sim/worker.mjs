// Blackjack play simulation. Mode "stats": per true-count bin results in units.
// Mode "paths": bankroll paths with real bets.
import { parentPort, workerData } from 'node:worker_threads';

const {
  table: tableArr, tcMin, tcN, h17, seed, mode,
  decks = 6, cutCards = 247, exitAt = -99, twoFrom = 99,
  rounds = 1e6, binMin = -5, binMax = 7,
  bets = null, bankroll = 0, hours = 0, paths = 0, time = null, deviations = true, rsa = false,
} = workerData;
const table = Int8Array.from(tableArr);
const TOTAL = decks * 52;
const shoe = new Uint8Array(TOTAL);
{
  let k = 0;
  for (let d = 0; d < decks * 4; d++) {
    for (let r = 2; r <= 9; r++) shoe[k++] = r;
    shoe[k++] = 10; shoe[k++] = 10; shoe[k++] = 10; shoe[k++] = 10; shoe[k++] = 11;
  }
}
let s = seed >>> 0;
const rnd = () => {
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let pos = 0; let rc = 0;
const shuffle = () => {
  for (let i = TOTAL - 1; i > 0; i--) {
    const j = (rnd() * (i + 1)) | 0;
    const x = shoe[i]; shoe[i] = shoe[j]; shoe[j] = x;
  }
  pos = 1; rc = 0; // one burn card, unseen
};
const TAG = new Int8Array(12); for (let r = 2; r <= 6; r++) TAG[r] = 1; TAG[10] = -1; TAG[11] = -1;
const draw = () => { const c = shoe[pos++]; rc += TAG[c]; return c; };
// True count the way it is taken at the table: decks left to the nearest
// half deck, floored quotient.
const trueCount = () => {
  let left = Math.round((TOTAL - pos) / 26) / 2;
  if (left < 0.5) left = 0.5;
  return Math.floor(rc / left);
};
const lookup = (kind, val, dealer, surr) => {
  let tc = deviations ? trueCount() : 0;
  if (tc < tcMin) tc = tcMin; else if (tc >= tcMin + tcN) tc = tcMin + tcN - 1;
  const rcNeg = deviations && rc < 0 ? 1 : 0;
  return table[((((kind * 22 + val) * 12 + dealer) * tcN + (tc - tcMin)) * 2 + rcNeg) * 2 + surr];
};

// Per-hand scratch (two spots x up to four hands).
const fTotal = new Int8Array(8); const fBet = new Float64Array(8); const fState = new Int8Array(8); // 0 live, 1 bust, 2 surrender, 3 blackjack
let fCount = 0;
const h1 = new Int8Array(4); const h2 = new Int8Array(4);

const playSpot = (c1, c2, up) => {
  let nh = 1; h1[0] = c1; h2[0] = c2; let fromSplit = false;
  for (let i = 0; i < nh; i++) {
    const a = h1[i]; let b = h2[i];
    if (b === 0) b = draw();
    let total; let soft; let bet = 1; let state = 0;
    if (fromSplit && a === 11) {
      if (rsa && b === 11 && nh < 4) { h2[i] = 0; h1[nh] = 11; h2[nh] = 0; nh++; i--; continue; }
      total = b === 11 ? 12 : 11 + b;
    } else {
      total = a + b; soft = a === 11 || b === 11;
      if (total === 22) total = 12;
      let n = 2;
      let again = false;
      while (total < 21) {
        let kind; let val;
        if (n === 2 && a === b && nh < 4) { kind = 4; val = a; } else { kind = soft ? (n === 2 ? 2 : 3) : (n === 2 ? 0 : 1); val = total; }
        const act = lookup(kind, val, up, !fromSplit && n === 2 ? 1 : 0);
        if (act === 0) break;
        if (act === 4) { state = 2; break; }
        if (act === 3) { h2[i] = 0; h1[nh] = a; h2[nh] = 0; nh++; fromSplit = true; again = true; break; }
        const c = draw();
        if (c === 11) { if (total + 11 > 21) total += 1; else { total += 11; soft = true; } } else total += c;
        if (total > 21 && soft) { total -= 10; soft = false; }
        n++;
        if (act === 2) { bet = 2; break; }
      }
      if (again) { i--; continue; }
      if (total > 21) state = 1;
    }
    fTotal[fCount] = total; fBet[fCount] = bet; fState[fCount] = state; fCount++;
  }
};

// Plays one round with `spots` hands; returns the net for each spot in units
// of that spot's bet via out[0], out[1].
const out = new Float64Array(2);
const spotEnd = new Int8Array(2);
const playRound = (spots) => {
  const p1a = draw(); const p2a = spots === 2 ? draw() : 0; const up = draw();
  const p1b = draw(); const p2b = spots === 2 ? draw() : 0; const hole = shoe[pos++];
  out[0] = 0; out[1] = 0;
  const bj1 = p1a + p1b === 21; const bj2 = spots === 2 && p2a + p2b === 21;
  const dealerBj = up + hole === 21;
  if (up === 11 && deviations && trueCount() >= 3) {
    const ins = dealerBj ? 1 : -0.5;
    out[0] += ins; if (spots === 2) out[1] += ins;
  }
  if (dealerBj) {
    rc += TAG[hole];
    if (!bj1) out[0] -= 1;
    if (spots === 2 && !bj2) out[1] -= 1;
    return;
  }
  fCount = 0;
  if (bj1) out[0] += 1.5; else playSpot(p1a, p1b, up);
  spotEnd[0] = fCount;
  if (spots === 2) { if (bj2) out[1] += 1.5; else playSpot(p2a, p2b, up); }
  spotEnd[1] = fCount;
  rc += TAG[hole];
  let live = false;
  for (let i = 0; i < fCount; i++) if (fState[i] === 0) { live = true; break; }
  let dt = up + hole; let dsoft = up === 11 || hole === 11;
  if (dt === 22) dt = 12;
  if (live) {
    while (dt < 17 || (dt === 17 && dsoft && h17)) {
      const c = draw();
      if (c === 11) { if (dt + 11 > 21) dt += 1; else { dt += 11; dsoft = true; } } else dt += c;
      if (dt > 21 && dsoft) { dt -= 10; dsoft = false; }
    }
  }
  for (let i = 0; i < fCount; i++) {
    const spot = i < spotEnd[0] ? 0 : 1;
    const st = fState[i];
    if (st === 2) out[spot] -= 0.5;
    else if (st === 1) out[spot] -= fBet[i];
    else if (dt > 21 || fTotal[i] > dt) out[spot] += fBet[i];
    else if (fTotal[i] < dt) out[spot] -= fBet[i];
  }
};

const NB = binMax - binMin + 1;
const binOf = (tc) => (tc < binMin ? 0 : tc > binMax ? NB - 1 : tc - binMin);

if (mode === 'stats') {
  // Per bin: rounds, sum and sum of squares of the round total (units per
  // spot), plus the single-spot moments and cross term for two-spot rounds.
  const n = new Float64Array(NB); const sum = new Float64Array(NB); const sq = new Float64Array(NB);
  const one = new Float64Array(NB); const oneSq = new Float64Array(NB); const cross = new Float64Array(NB);
  let shoes = 0; let hops = 0; let r1 = 0; let r2 = 0; let cards = 0;
  shuffle(); shoes++;
  for (let r = 0; r < rounds; r++) {
    if (pos >= cutCards) { cards += pos; shuffle(); shoes++; }
    let tc = trueCount();
    if (tc <= exitAt) { cards += pos; shuffle(); hops++; tc = 0; }
    const spots = tc >= twoFrom ? 2 : 1;
    playRound(spots);
    const b = binOf(tc);
    const x = out[0] + out[1];
    n[b]++; sum[b] += x; sq[b] += x * x;
    one[b] += out[0]; oneSq[b] += out[0] * out[0]; cross[b] += out[0] * out[1];
    if (spots === 2) r2++; else r1++;
  }
  parentPort.postMessage({ n, sum, sq, one, oneSq, cross, shoes, hops, r1, r2, cards });
} else {
  // Bankroll paths with real money. bets[bin] is the wager per spot.
  const T = time;
  const results = [];
  let hourN = 0; let hourSum = 0; let hourSq = 0; let roundsAll = 0; let secondsAll = 0;
  let wagered = 0; let netAll = 0; let netSq = 0;
  for (let p = 0; p < paths; p++) {
    let bank = bankroll; let low = bankroll; let seconds = 0; let ruined = 0;
    let hourStart = bank; let nextHour = 3600;
    shuffle(); seconds += 0;
    const limit = hours * 3600;
    while (seconds < limit) {
      if (pos >= cutCards) { shuffle(); seconds += T.shuffle; }
      let tc = trueCount();
      if (tc <= exitAt) { shuffle(); seconds += T.hop; tc = 0; }
      const spots = tc >= twoFrom ? 2 : 1;
      const bet = bets[binOf(tc)];
      playRound(spots);
      const net = bet * (out[0] + out[1]);
      bank += net; netAll += net; netSq += net * net; wagered += bet * spots; roundsAll++;
      seconds += spots === 2 ? T.two : T.one;
      if (bank < low) low = bank;
      if (seconds >= nextHour) { const h = bank - hourStart; hourN++; hourSum += h; hourSq += h * h; hourStart = bank; nextHour += 3600; }
      if (bank <= 0) { ruined = 1; break; }
    }
    secondsAll += seconds;
    results.push([bank, low, ruined, seconds / 3600]);
  }
  parentPort.postMessage({ results, hourN, hourSum, hourSq, roundsAll, secondsAll, wagered, netAll, netSq });
}
