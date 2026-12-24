// Finds the bet spread that earns the most per hour at a chosen risk of ruin,
// from a card-by-card simulation that plays the trainer's own chart and index
// plays. Six decks, double after split, split to four hands, one card on split
// aces.
//
//   npm run sim:spread -- rules=h17 surrender=yes bankroll=60000 min=50
//   npm run sim:spread -- rules=s17 surrender=no min=100 ror=0.05,0.03
//   npm run sim:spread -- current=-1:50,0:50,1:100,2:100,3:200,4:300,5:400,6:500,7:500
//   npm run sim:spread -- verify='-2|2|0.02'
//
// Options (key=value):
//   rules      h17 or s17 (default h17)
//   surrender  yes or no (default yes)
//   rsa        yes if split aces may be split again (default no)
//   pen        share of the six decks dealt before the shuffle (default 0.79,
//              which is 4.75 decks)
//   bankroll   dollars (default 60000)
//   min, max   table limits per spot (default 50 and 5000)
//   ror        risk-of-ruin targets (default 0.05,0.02,0.01)
//   current    a sheet to score, as count:bet pairs per spot; it is scored on
//              the leave-at -2, two-spots-from +2 structure
//   pick       structures to print in full, as leave|two-spots-from pairs
//              (default -2|2,-2|99; 99 means one spot throughout)
//   verify     leave|two-spots-from|target: replays that sheet as bankroll
//              paths at real bets (paths=12000 hours=3000)
//   rounds     rounds simulated per structure (default 1e9, about 10 seconds
//              each on a laptop; results are cached in .cache)
//
// True count is the running count over decks left to the nearest half deck,
// floored, so the "0" row is every count from 0 up to 1. A structure is where
// you leave the table and where you spread to two spots. Timing: 14.5 seconds
// for a one-spot round heads up, 19.6 for two spots, 90 for a shuffle and 180
// to find the next table, which starts a fresh shoe.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadTable, runPaths, runStats, moments, secondsPerRound, evaluate, TIME } from './lib.mjs';

const DIR = new URL('.', import.meta.url).pathname;
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')));
const h17 = (args.rules || 'h17') !== 's17';
const surrender = (args.surrender || 'yes') !== 'no';
const rsa = args.rsa === 'yes';
const cutCards = args.pen ? Math.round(312 * Number(args.pen)) : 247;
const bankroll = Number(args.bankroll) || 60000;
const minBet = Number(args.min) || 50;
const maxBet = Number(args.max) || 5000;
const rounds = Number(args.rounds) || 1e9;
const targets = (args.ror || '0.05,0.02,0.01').split(',').map(Number);
// The suffix names the strategy tables the cache was built from. Change it
// whenever src/utils/strategyTables.js changes, so stale results are not reused.
const name = `${h17 ? 'h17' : 's17'}-${surrender ? 'ls' : 'nols'}-expanded`;
const statsName = `${name}-${rsa ? 'rsa' : 'nrsa'}${cutCards === 247 ? '' : `-cut${cutCards}`}`;

mkdirSync(`${DIR}.cache`, { recursive: true });
const tableFile = `.cache/table-${name}.json`;
if (!existsSync(`${DIR}${tableFile}`)) {
  execFileSync('npx', ['vite-node', `${DIR}gen-table.mjs`, h17 ? 'h17' : 's17', surrender ? 'ls' : 'nols', `${DIR}${tableFile}`], { stdio: 'inherit' });
}
const table = loadTable(tableFile);

const EXITS = [-99, -4, -3, -2, -1];
const TWOS = [99, 4, 3, 2, 1, 0];
const cacheFile = `${DIR}.cache/stats-${statsName}-${rounds}.json`;
const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {};
{
  let seed = 1;
  for (const exitAt of EXITS) {
    for (const twoFrom of TWOS) {
      const key = `${exitAt}|${twoFrom}`;
      seed++;
      if (cache[key]) continue;
      process.stderr.write(`simulating leave ${exitAt}, two spots from ${twoFrom}\n`);
      cache[key] = await runStats(table, { rounds, exitAt, twoFrom, rsa, cutCards, seed });
      writeFileSync(cacheFile, JSON.stringify(cache));
    }
  }
}

// Chip-friendly wagers: $25 steps to $150, $50 steps to $1,000, $100 beyond.
const ALLOWED = [];
for (let v = 25; v <= 150; v += 25) ALLOWED.push(v);
for (let v = 200; v <= 1000; v += 50) ALLOWED.push(v);
for (let v = 1100; v <= 10000; v += 100) ALLOWED.push(v);
const allowed = ALLOWED.filter(v => v >= minBet && v <= maxBet);
const down = (v) => { let pick = allowed[0]; for (const a of allowed) if (a <= v) pick = a; return pick; };
const next = v => allowed.find(a => a > v);

// Most EV per round with risk of ruin at or under the target. The continuous
// answer is bet = c x edge / second moment, clipped to the limits. That ramp
// is rounded down to chips, then raised one chip step at a time wherever the
// step buys the most EV per unit of variance and still fits the target.
const optimise = (rows, target) => {
  const active = rows.map(row => row.f > 0);
  const ramp = c => rows.map((row, i) => (!active[i] ? 0 : row.m > 0 ? Math.min(maxBet, Math.max(minBet, c * row.m / row.s)) : minBet));
  const ok = bets => evaluate(rows, bets, bankroll, 1).ror <= target;
  let good = -1;
  for (let c = 100; c < 1e7; c *= 1.02) if (ok(ramp(c))) good = c;
  if (good < 0) return null;
  let a = good; let b = good * 1.02;
  for (let i = 0; i < 60; i++) { const mid = (a + b) / 2; if (ok(ramp(mid))) a = mid; else b = mid; }
  let bets = ramp(a).map(bet => (bet ? down(bet) : 0));
  for (;;) {
    let bestGain = 0; let bestBets = null;
    const base = evaluate(rows, bets, bankroll, 1);
    rows.forEach((row, i) => {
      if (!active[i] || row.m <= 0) return;
      const up = next(bets[i]);
      if (!up) return;
      const trial = bets.slice(); trial[i] = up;
      const e = evaluate(rows, trial, bankroll, 1);
      if (e.ror > target || e.mu <= base.mu) return;
      const gain = (e.mu - base.mu) / Math.max(1e-12, e.variance - base.variance);
      if (gain > bestGain) { bestGain = gain; bestBets = trial; }
    });
    if (!bestBets) break;
    bets = bestBets;
  }
  return ok(bets) ? bets : null;
};

const label = v => (v === 99 ? 'never' : `${v >= 0 ? '+' : ''}${v}`);
const leave = v => (v === -99 ? 'never' : `<=${v}`);
const structure = (exitAt, twoFrom) => {
  const stats = cache[`${exitAt}|${twoFrom}`];
  return { exitAt, twoFrom, rows: moments(stats), rph: 3600 / secondsPerRound(stats) };
};
const fmt = e => `EV $${e.evHour.toFixed(0)}/hr  SD $${e.sdHour.toFixed(0)}  RoR ${(100 * e.ror).toFixed(2)}%  N0 ${e.n0Hours.toFixed(1)} hrs`;
const betsLine = (st, bets) => st.rows.map((row, i) => (row.f ? `${row.tc}:${row.tc >= st.twoFrom ? '2x' : ''}${bets[i]}` : null)).filter(Boolean).join('  ');

console.log(`6 decks ${h17 ? 'H17' : 'S17'} DAS ${rsa ? 'RSA' : 'NRSA'} ${surrender ? 'late surrender' : 'no surrender'}, ${(cutCards / 52).toFixed(2)} decks dealt  |  bankroll $${bankroll}  min $${minBet}  max $${maxBet}  |  ${rounds / 1e6}M rounds per structure`);
console.log('\nBest EV per hour at each risk of ruin:');
console.log(`leave at  two from   rounds/hr  ${targets.map(t => `@${100 * t}%`.padStart(8)).join('')}`);
for (const exitAt of EXITS) {
  for (const twoFrom of TWOS) {
    const st = structure(exitAt, twoFrom);
    const res = targets.map((t) => { const bets = optimise(st.rows, t); return bets ? evaluate(st.rows, bets, bankroll, st.rph).evHour : null; });
    console.log(`${leave(exitAt).padEnd(8)}  ${label(twoFrom).padEnd(9)}  ${st.rph.toFixed(0).padStart(9)}  ${res.map(r => (r ? `$${r.toFixed(0)}` : 'n/a').padStart(8)).join('')}`);
  }
}

if (args.current) {
  const st = structure(-2, 2);
  const sheet = Object.fromEntries(args.current.split(',').map(pair => pair.split(':').map(Number)));
  const bets = st.rows.map(row => (row.f ? sheet[row.tc] ?? 0 : 0));
  console.log(`\nSheet as entered (${betsLine(st, bets)})`);
  console.log(`  ${fmt(evaluate(st.rows, bets, bankroll, st.rph))}`);
}

const picks = (args.pick || '-2|2,-2|99').split(',').map(p => p.split('|').map(Number));
if (args.verify) { const [e, t] = args.verify.split('|').map(Number); if (!picks.some(p => p[0] === e && p[1] === t)) picks.push([e, t]); }
const chosen = [];
for (const [exitAt, twoFrom] of picks) {
  const st = structure(exitAt, twoFrom);
  console.log(`\nLeave at ${leave(exitAt)}, two spots from ${label(twoFrom)}  (${st.rph.toFixed(0)} rounds/hr)`);
  st.rows.forEach((row) => { if (row.f) console.log(`    ${String(row.tc).padStart(3)}  ${(100 * row.f).toFixed(2).padStart(6)}% of rounds  edge ${(100 * row.m / (row.tc >= twoFrom ? 2 : 1)).toFixed(2).padStart(6)}%`); });
  for (const t of targets) {
    const bets = optimise(st.rows, t);
    if (!bets) { console.log(`  target ${100 * t}%: not reachable at this minimum`); continue; }
    console.log(`  target ${100 * t}%: ${betsLine(st, bets)}`);
    console.log(`     ${fmt(evaluate(st.rows, bets, bankroll, st.rph))}`);
    chosen.push({ st, t, bets });
  }
}

if (args.verify) {
  const [ve, vt, vr] = args.verify.split('|').map(Number);
  const pick = chosen.find(c => c.st.exitAt === ve && c.st.twoFrom === vt && c.t === vr);
  if (!pick) throw new Error(`verify needs a target from ror= that is reachable: ${args.verify}`);
  const hours = Number(args.hours) || 3000; const paths = Number(args.paths) || 12000;
  const started = Date.now();
  const res = await runPaths(table, { exitAt: ve, twoFrom: vt, bets: pick.bets, bankroll, hours, paths, rsa, cutCards, time: TIME, seed: 77 });
  const n = res.results.length;
  const ruined = res.results.filter(r => r[2]).length;
  const meanHour = res.hourSum / res.hourN; const sdHour = Math.sqrt(res.hourSq / res.hourN - meanHour * meanHour);
  const lows = res.results.map(r => r[1]).sort((a, b) => a - b);
  const q = p => lows[Math.floor(p * (n - 1))];
  console.log(`\nBankroll paths at real bets: ${n} paths of up to ${hours} hours, ${(res.roundsAll / 1e9).toFixed(2)}B rounds, ${((Date.now() - started) / 1000).toFixed(0)}s`);
  console.log(`  bets ${betsLine(pick.st, pick.bets)}`);
  console.log(`  formula:   ${fmt(evaluate(pick.st.rows, pick.bets, bankroll, pick.st.rph))}`);
  console.log(`  simulated: EV $${meanHour.toFixed(0)}/hr  SD $${sdHour.toFixed(0)}/hr  ruined ${(100 * ruined / n).toFixed(2)}% (se ${(100 * Math.sqrt(ruined * (n - ruined) / n) / n).toFixed(2)})  ${(res.roundsAll / (res.secondsAll / 3600)).toFixed(0)} rounds/hr  $${(res.wagered / res.roundsAll).toFixed(0)} out per round`);
  console.log(`  lowest point of the bankroll: median $${q(0.5).toFixed(0)}, worst 25% below $${q(0.25).toFixed(0)}, worst 10% below $${q(0.1).toFixed(0)}`);
  const ruinAt = res.results.filter(r => r[2]).map(r => r[3]).sort((a, b) => a - b);
  if (ruinAt.length) console.log(`  time of ruin: median ${ruinAt[Math.floor(ruinAt.length / 2)].toFixed(0)} hrs, 90% by ${ruinAt[Math.floor(ruinAt.length * 0.9)].toFixed(0)} hrs`);
}
