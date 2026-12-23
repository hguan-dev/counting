import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import os from 'node:os';

const DIR = new URL('.', import.meta.url).pathname;
export const WORKERS = Math.max(1, os.cpus().length - 2);
export const loadTable = name => JSON.parse(readFileSync(`${DIR}${name}`, 'utf8'));
export const BIN_MIN = -5; export const BIN_MAX = 7;
export const BINS = Array.from({ length: BIN_MAX - BIN_MIN + 1 }, (_, i) => BIN_MIN + i);

const spawn = data => new Promise((resolve, reject) => {
  const worker = new Worker(`${DIR}worker.mjs`, { workerData: data });
  worker.on('message', resolve); worker.on('error', reject);
});

export const runStats = async (table, { rounds, seed = 1, ...policy }) => {
  const per = Math.ceil(rounds / WORKERS);
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, w) => spawn({
    ...table, ...policy, binMin: BIN_MIN, binMax: BIN_MAX, mode: 'stats', rounds: per, seed: seed * 1000003 + w * 7919 + 17,
  })));
  const total = { n: [], sum: [], sq: [], one: [], oneSq: [], cross: [], shoes: 0, hops: 0, r1: 0, r2: 0, cards: 0 };
  for (const key of ['n', 'sum', 'sq', 'one', 'oneSq', 'cross']) total[key] = BINS.map((_, b) => parts.reduce((a, p) => a + p[key][b], 0));
  for (const key of ['shoes', 'hops', 'r1', 'r2', 'cards']) total[key] = parts.reduce((a, p) => a + p[key], 0);
  total.rounds = total.r1 + total.r2;
  return total;
};

export const runPaths = async (table, { paths, seed = 1, ...rest }) => {
  const per = Math.ceil(paths / WORKERS);
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, w) => spawn({
    ...table, ...rest, binMin: BIN_MIN, binMax: BIN_MAX, mode: 'paths', paths: per, seed: seed * 1000003 + w * 104729 + 91,
  })));
  const agg = { results: parts.flatMap(p => p.results) };
  for (const key of ['hourN', 'hourSum', 'hourSq', 'roundsAll', 'secondsAll', 'wagered', 'netAll', 'netSq']) agg[key] = parts.reduce((a, p) => a + p[key], 0);
  return agg;
};

// Seconds. One-spot heads-up play with no table changes comes to 219 rounds
// an hour, the calculator's heads-up fast figure.
export const TIME = { one: 14.5, two: 19.6, shuffle: 90, hop: 180 };

// Per-bin moments for a policy: share of rounds, mean and second moment of the
// round result per unit bet per spot.
export const moments = stats => BINS.map((tc, b) => ({
  tc,
  f: stats.n[b] / stats.rounds,
  m: stats.n[b] ? stats.sum[b] / stats.n[b] : 0,
  s: stats.n[b] ? stats.sq[b] / stats.n[b] : 0,
  n: stats.n[b],
}));

export const secondsPerRound = (stats, time = TIME) => (
  (stats.r1 * time.one + stats.r2 * time.two + (stats.shoes - 1) * time.shuffle + stats.hops * time.hop) / stats.rounds
);

export const evaluate = (rows, bets, bankroll, roundsPerHour) => {
  let mu = 0; let second = 0;
  rows.forEach((row, i) => { mu += row.f * bets[i] * row.m; second += row.f * bets[i] * bets[i] * row.s; });
  const variance = second - mu * mu;
  return {
    evHour: mu * roundsPerHour,
    sdHour: Math.sqrt(variance * roundsPerHour),
    ror: mu > 0 ? Math.exp(-2 * mu * bankroll / variance) : 1,
    n0Hours: mu > 0 ? variance / (mu * mu) / roundsPerHour : Infinity,
    mu, variance,
  };
};
