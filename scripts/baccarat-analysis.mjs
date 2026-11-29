// Measures every 5 Treasures count against the exact edge.
//
//   node scripts/baccarat-analysis.mjs [shoesPerDeckCount]
//
// Plays shoes, computes the exact edge of each side bet before every coup,
// then scores each count by how much of the available profit it captures,
// searches for better tags, and writes the edge-by-true-count tables the app
// uses for its bet ramp to src/baccarat/edgeTables.json.
import { Worker } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import { coupProbabilities, EVENT_COUNT, freshShoeCounts, wagerEvs, wagerVariances } from '../src/baccarat/exactEv.js';
import { PUBLISHED_SYSTEMS } from '../src/baccarat/publishedSystems.js';

const SHOES = Number(process.argv[2]) || 12000;
const CUT_CARDS = 14;
const STRIDE = 11 + EVENT_COUNT;
const BETS = ['fortune7', 'golden8', 'heavenly9', 'blazing7', 'coverAll'];
const RANKS = ['T', 'A', '2', '3', '4', '5', '6', '7', '8', '9'];
const WEIGHT = v => (v === 0 ? 4 : 1);
const BIN_MIN = -40; // half-true-count bins from -20
const BIN_COUNT = 140;

const simulate = (decks) => new Promise((resolve, reject) => {
  const workers = Math.max(1, os.cpus().length - 2);
  const per = Math.ceil(SHOES / workers);
  const chunks = [];
  let done = 0;
  for (let w = 0; w < workers; w++) {
    const worker = new Worker(new URL('./baccarat-sim-worker.mjs', import.meta.url), {
      workerData: { cutCards: CUT_CARDS, decks, seed: 1000 * decks + w * 7919 + 17, shoes: per },
    });
    worker.on('message', (data) => {
      chunks.push(data);
      if (++done === workers) {
        const all = new Float64Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
        let offset = 0;
        chunks.forEach((chunk) => { all.set(chunk, offset); offset += chunk.length; });
        resolve(all);
      }
    });
    worker.on('error', reject);
  }
});

const balance = tags => tags.reduce((sum, tag, v) => sum + tag * WEIGHT(v), 0);
const describe = tags => RANKS.map((rank, v) => (tags[v] ? `${rank}:${tags[v] > 0 ? '+' : ''}${tags[v]}` : null)).filter(Boolean).join(' ');

// Tags are searched once, on the eight-deck shoe, and reused for six decks so
// a count means the same thing at either table.
const foundTags = {};

const analyse = async (decks) => {
  const data = await simulate(decks);
  const n = data.length / STRIDE;
  const fresh = freshShoeCounts(decks);
  const seen = Array.from({ length: 10 }, () => new Int16Array(n));
  const decksLeft = new Float64Array(n);
  const ev = {};
  const variance = {};
  const evAlt = new Float64Array(n); // Blazing 7s on the 40-to-1 two-card table
  BETS.forEach((bet) => { ev[bet] = new Float64Array(n); variance[bet] = new Float64Array(n); });
  for (let i = 0; i < n; i++) {
    const base = i * STRIDE;
    for (let v = 0; v < 10; v++) seen[v][i] = fresh[v] - data[base + v];
    decksLeft[i] = data[base + 10] / 52;
    const p = data.subarray(base + 11, base + STRIDE);
    const evs = wagerEvs(p);
    const variances = wagerVariances(p);
    BETS.forEach((bet) => { ev[bet][i] = evs[bet]; variance[bet][i] = variances[bet]; });
    evAlt[i] = wagerEvs(p, { blazingTwoCardPays: 40 }).blazing7;
  }

  const runningCount = (tags) => {
    const rc = new Float64Array(n);
    for (let v = 0; v < 10; v++) {
      if (!tags[v]) continue;
      const column = seen[v];
      const tag = tags[v];
      for (let i = 0; i < n; i++) rc[i] += tag * column[i];
    }
    return rc;
  };

  // Flat-bet profit per 100 coups when betting every coup at or above the
  // best half-point true count. `from`/`to` pick the train or test half.
  const sums = new Float64Array(BIN_COUNT);
  const score = (rc, evs, from, to, shiftColumn = null, shiftSign = 0, shiftColumn2 = null) => {
    sums.fill(0);
    for (let i = from; i < to; i++) {
      let count = rc[i];
      if (shiftColumn) count += shiftSign * (shiftColumn[i] - shiftColumn2[i]);
      let bin = Math.floor((count / decksLeft[i]) * 2) - BIN_MIN;
      if (bin < 0) bin = 0; else if (bin >= BIN_COUNT) bin = BIN_COUNT - 1;
      sums[bin] += evs[i];
    }
    let best = 0;
    let bestBin = BIN_COUNT;
    let running = 0;
    for (let bin = BIN_COUNT - 1; bin >= 0; bin--) {
      running += sums[bin];
      if (running > best) { best = running; bestBin = bin; }
    }
    return { trigger: (bestBin + BIN_MIN) / 2, value: (best / (to - from)) * 100 };
  };

  const table = (tags, evs, variances, alternate = null) => {
    const rc = runningCount(tags);
    const bins = Array.from({ length: BIN_COUNT }, () => ({ alt: 0, count: 0, ev: 0, variance: 0 }));
    for (let i = 0; i < n; i++) {
      let bin = Math.floor((rc[i] / decksLeft[i]) * 2) - BIN_MIN;
      if (bin < 0) bin = 0; else if (bin >= BIN_COUNT) bin = BIN_COUNT - 1;
      bins[bin].count++;
      bins[bin].ev += evs[i];
      bins[bin].variance += variances[i];
      if (alternate) bins[bin].alt += alternate[i];
    }
    return { bins, rc };
  };

  const half = Math.floor(n / 2);
  const search = (bet, level) => {
    const evs = ev[bet];
    const base = wagerEvs(coupProbabilities(fresh))[bet];
    const eor = fresh.map((_, v) => {
      const next = fresh.slice(); next[v]--;
      return wagerEvs(coupProbabilities(next))[bet] - base;
    });
    const peak = Math.max(...eor.map(Math.abs));
    if (level === 0) return { eor, tags: fresh.map(() => 0) };
    let best = null;
    const consider = (tags) => {
      if (balance(tags) !== 0 || tags.some(tag => Math.abs(tag) > level)) return;
      let rc = runningCount(tags);
      let current = score(rc, evs, 0, half).value;
      let improved = true;
      while (improved) {
        improved = false;
        let move = null;
        for (let i = 1; i < 10; i++) {
          for (let j = 1; j < 10; j++) {
            if (i === j || tags[i] + 1 > level || tags[j] - 1 < -level) continue;
            const value = score(rc, evs, 0, half, seen[i], 1, seen[j]).value;
            if (value > current + 1e-9) { current = value; move = [i, j]; }
          }
        }
        if (move) {
          tags[move[0]]++; tags[move[1]]--;
          rc = runningCount(tags);
          improved = true;
        }
      }
      if (!best || current > best.value) best = { tags: tags.slice(), value: current };
    };
    for (let scaleStep = 2; scaleStep <= 12; scaleStep++) {
      const scale = (level * scaleStep) / (8 * peak);
      const start = eor.map(effect => Math.max(-level, Math.min(level, Math.round(effect * scale))));
      // Repair the balance by nudging the ranks whose rounding error is largest.
      let guard = 0;
      while (balance(start) !== 0 && guard++ < 60) {
        const direction = balance(start) > 0 ? -1 : 1;
        let pick = -1;
        let pickCost = Infinity;
        for (let v = 1; v < 10; v++) {
          if (Math.abs(start[v] + direction) > level) continue;
          const cost = Math.abs(start[v] + direction - eor[v] * scale) - Math.abs(start[v] - eor[v] * scale);
          if (cost < pickCost) { pickCost = cost; pick = v; }
        }
        if (pick < 0) break;
        start[pick] += direction;
      }
      consider(start);
    }
    return { eor, tags: best.tags };
  };

  const report = { decks, coups: n, bets: {} };
  console.log(`\n================ ${decks} decks · ${n.toLocaleString()} coups · cut card ${CUT_CARDS} from the end ================`);
  for (const bet of BETS) {
    const evs = ev[bet];
    let perfect = 0;
    let perfectCount = 0;
    for (let i = 0; i < n; i++) if (evs[i] > 0) { perfect += evs[i]; perfectCount++; }
    const perfectValue = (perfect / n) * 100;
    const systems = PUBLISHED_SYSTEMS.filter(system => system.bet === bet).map(system => ({ ...system }));
    let eor = null;
    for (const level of [1, 2, 3, 4, 6]) {
      const key = `${bet}-optimal-${level}`;
      if (!foundTags[key]) foundTags[key] = search(bet, level);
      const found = foundTags[key];
      if (!eor) eor = search(bet, 0).eor;
      const reached = Math.max(...found.tags.map(Math.abs));
      if (reached === level && !systems.some(system => system.tags.join() === found.tags.join())) {
        systems.push({ bet, id: key, name: `Optimized level ${level}`, tags: found.tags });
      }
    }
    console.log(`\n--- ${bet} · perfect play ${perfectValue.toFixed(3)} units/100 coups, edge on ${(100 * perfectCount / n).toFixed(2)}% of coups`);
    console.log(`    effect of removing one card (% of a unit): ${eor.map((effect, v) => `${RANKS[v]} ${(effect * 100).toFixed(3)}`).join('  ')}`);
    report.bets[bet] = { eor: eor.map(effect => Number(effect.toFixed(6))), perfectValue: Number(perfectValue.toFixed(4)), systems: {} };
    for (const system of systems) {
      const { bins, rc } = table(system.tags, evs, variance[bet], bet === 'blazing7' ? evAlt : null);
      const tested = score(rc, evs, half, n);
      const whole = score(rc, evs, 0, n);
      let betCount = 0; let betEv = 0; let growth = 0;
      const triggerBin = whole.trigger * 2 - BIN_MIN;
      bins.forEach((bin, index) => {
        if (index >= triggerBin) { betCount += bin.count; betEv += bin.ev; }
        if (bin.count && bin.ev > 0) growth += (bin.ev / bin.count) ** 2 / (bin.variance / bin.count) * (bin.count / n);
      });
      console.log(`    ${system.name.padEnd(22)} ${describe(system.tags).padEnd(58)} bet at TC ${String(whole.trigger).padStart(4)}  ${whole.value.toFixed(3)} u/100 (${(100 * whole.value / perfectValue).toFixed(0)}% of perfect, held-out ${tested.value.toFixed(3)})  freq ${(100 * betCount / n).toFixed(2)}%  avg edge ${(100 * betEv / betCount).toFixed(2)}%  kelly growth ${(growth * 1e6).toFixed(2)}`);

      // Edge table for the app: half-point buckets, thin tails merged.
      const rows = [];
      const MIN_SAMPLES = 400;
      let low = bins.findIndex(bin => bin.count >= MIN_SAMPLES);
      let high = bins.length - 1 - [...bins].reverse().findIndex(bin => bin.count >= MIN_SAMPLES);
      const merge = (from, to) => {
        let count = 0; let total = 0; let spread = 0; let alt = 0;
        for (let index = from; index <= to; index++) { count += bins[index].count; total += bins[index].ev; spread += bins[index].variance; alt += bins[index].alt; }
        return { alt, count, spread, total };
      };
      const push = (tc, merged) => rows.push([
        tc,
        Number((merged.total / merged.count).toFixed(5)),
        Number((merged.spread / merged.count).toFixed(3)),
        Number((merged.count / n).toFixed(5)),
        ...(bet === 'blazing7' ? [Number((merged.alt / merged.count).toFixed(5))] : []),
      ]);
      push((low + BIN_MIN) / 2, merge(0, low));
      for (let index = low + 1; index < high; index++) push((index + BIN_MIN) / 2, merge(index, index));
      push((high + BIN_MIN) / 2, merge(high, bins.length - 1));
      const entry = { frequency: Number((betCount / n).toFixed(4)), name: system.name, rows, tags: system.tags, trigger: whole.trigger, value: Number(whole.value.toFixed(4)) };
      if (bet === 'blazing7') {
        const altScore = score(rc, evAlt, 0, n);
        entry.trigger40 = altScore.trigger;
        entry.value40 = Number(altScore.value.toFixed(4));
        console.log(`      on the 40-to-1 two-card table: bet at TC ${altScore.trigger}, ${altScore.value.toFixed(3)} u/100`);
      }
      report.bets[bet].systems[system.id] = entry;
    }
  }
  return report;
};

const output = {};
for (const decks of [8, 6]) output[decks] = await analyse(decks);
writeFileSync(new URL('../src/baccarat/edgeTables.json', import.meta.url), `${JSON.stringify(output)}\n`);
console.log('\nwrote src/baccarat/edgeTables.json');
