#!/usr/bin/env node
// p95 latency harness for POST /api/recommendations.
// Defaults to localhost; refuses non-localhost unless --allow-remote is passed.
// Does NOT write to the DB. Run:  node scripts/bench-recommendations.mjs --n 50
// Output: table on stdout + JSON at docs/eval/out/p95-<ts>.json (gitignored).
import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const arg = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const URL_ = arg('url', 'http://127.0.0.1:3000');
const N = Number(arg('n', '50'));
const WARMUP = Number(arg('warmup', '5'));
const ALLOW_REMOTE = args.includes('--allow-remote');

const isLocal = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(URL_);
if (!isLocal && !ALLOW_REMOTE) {
  console.error(`REFUSING: ${URL_} is not localhost. Pass --allow-remote for a deliberate prod run.`);
  process.exit(1);
}

const vectors = [
  [0.8, 0.3, 0.9, 0.6],
  [0.5, 0.5, 0.5, 0.5],
  [0.95, 0.85, 0.75, 0.55],
  [0.25, 0.3, 0.85, 0.25],
  [0.9, 0.7, 0.35, 0.2],
  [0.55, 0.5, 0.1, 0.85],
  [0.98, 0.95, 0.2, 0.6],
  [0.45, 0.4, 0.35, 0.35],
];

async function one(i) {
  const body = { primaryVector: vectors[i % vectors.length], limit: 10 };
  if (i % 5 === 0) { body.guestVector = [0.5, 0.7, 0.4, 0.8]; body.guestWeight = 0.5; }
  const t0 = performance.now();
  const res = await fetch(`${URL_}/api/recommendations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const st = res.headers.get('server-timing') || '';
  await res.arrayBuffer();
  const ms = performance.now() - t0;
  const server = {};
  for (const part of st.split(',')) {
    const m = part.trim().match(/^([a-z0-9_-]+);dur=([0-9.]+)/i);
    if (m) server[m[1]] = Number(m[2]);
  }
  return { status: res.status, ms, server };
}

function pct(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function main() {
  console.log(`url=${URL_} n=${N} warmup=${WARMUP} remote=${!isLocal}`);
  for (let i = 0; i < WARMUP; i++) await one(i);
  const results = [];
  for (let i = 0; i < N; i++) results.push(await one(i));
  const ok = results.filter((r) => r.status === 200);
  const err = results.filter((r) => r.status !== 200);
  const times = ok.map((r) => r.ms).sort((a, b) => a - b);
  const stat = {
    n: ok.length, errors: err.length,
    p50: +pct(times, 50).toFixed(1), p95: +pct(times, 95).toFixed(1),
    p99: +pct(times, 99).toFixed(1), max: +times[times.length - 1].toFixed(1),
  };
  console.log(JSON.stringify(stat));
  console.log(`target p95 < 300 ms: ${stat.p95 < 300 ? 'PASS' : 'FAIL'}`);
  // server-side (Server-Timing) summary, when the header is present
  const serverStats = {};
  for (const key of ['app', 'search', 'hydrate']) {
    const vals = ok.map((r) => r.server?.[key]).filter((v) => typeof v === 'number').sort((a, b) => a - b);
    if (vals.length) {
      serverStats[key] = {
        p50: +pct(vals, 50).toFixed(1), p95: +pct(vals, 95).toFixed(1),
        p99: +pct(vals, 99).toFixed(1), max: +vals[vals.length - 1].toFixed(1),
      };
    }
  }
  if (Object.keys(serverStats).length) console.log('server-timing:', JSON.stringify(serverStats));
  mkdirSync('docs/eval/out', { recursive: true });
  const out = join('docs/eval/out', `p95-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  writeFileSync(out, JSON.stringify({ url: URL_, ...stat, server: serverStats, samples: results }, null, 2));
  console.log('wrote', out);
}
main().catch((e) => { console.error(e); process.exit(1); });
