// F-033: controlled read-load scenario for a LOCAL synthetic stand only (no dependencies, Node 22).
// It refuses any non-loopback target, signs in once, then runs N virtual users against read-only endpoints
// for a fixed duration and prints p50/p95/p99 latency, throughput and error rate per endpoint.
// It never writes business data. Not part of run-all/CI. See tests/load/README.md before running.
//
//   FAIZA_LOAD_LOGIN=admin FAIZA_LOAD_PASSWORD=... node tests/load/read-mix.mjs --base=http://127.0.0.1:5090 --vus=10 --duration=60
//   options: --vus (1..50)  --duration seconds (5..900)  --think ms between requests per user (default 200)  --json=<file>
import fs from 'node:fs';

const option = (name, fallback) => {
  const hit = process.argv.slice(2).find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const base = new URL(option('base', process.env.FAIZA_LOAD_BASE || 'http://127.0.0.1:5090'));
const vus = Math.min(50, Math.max(1, Number(option('vus', 10))));
const duration = Math.min(900, Math.max(5, Number(option('duration', 60))));
const think = Math.max(0, Number(option('think', 200)));
const thresholds = {readP95Ms: 500, errorRate: 0.01};

if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
  console.error('Refusing to load a non-local target: this scenario is for a local synthetic stand only.');
  process.exit(2);
}
const login = process.env.FAIZA_LOAD_LOGIN, password = process.env.FAIZA_LOAD_PASSWORD;
if (!login || !password) {
  console.error('Set FAIZA_LOAD_LOGIN and FAIZA_LOAD_PASSWORD (a user of the synthetic stand; never a production account).');
  process.exit(2);
}

const today = new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Dushanbe'});
const monthStart = today.slice(0, 8) + '01';
// Weighted read mix similar to a cashier/accountant workday. Endpoints without a rate-limit policy only,
// so 429 responses do not distort the measurement.
const headers = token => ({Authorization: `Bearer ${token}`, 'X-Faiza-Request': '1', Accept: 'application/json'});

const signIn = await fetch(new URL('/api/auth/login', base), {
  method: 'POST', headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1'}, body: JSON.stringify({login, password}),
});
if (!signIn.ok) { console.error(`Sign-in failed: HTTP ${signIn.status}`); process.exit(2); }
const {accessToken} = await signIn.json();
if (!accessToken) { console.error('Sign-in returned no access token (2FA or password change required for this user?).'); process.exit(2); }

// /api/summary and /api/shifts need a cashbox: the first cashbox visible to the load user.
const cashboxes = await (await fetch(new URL('/api/cashboxes', base), {headers: headers(accessToken)})).json();
const cashboxId = Array.isArray(cashboxes) ? cashboxes[0]?.id : undefined;
const mix = [
  ['GET /api/dashboard', `/api/dashboard?from=${monthStart}&to=${today}`, 3],
  ['GET /api/operations', `/api/operations?from=${monthStart}&to=${today}`, 4],
  ['GET /api/cashboxes', '/api/cashboxes', 2],
  ['GET /api/auth/session', '/api/auth/session', 1],
  ...(cashboxId ? [
    ['GET /api/summary', `/api/summary?cashboxId=${cashboxId}&from=${monthStart}&to=${today}`, 2],
    ['GET /api/shifts', `/api/shifts?cashboxId=${cashboxId}&date=${today}`, 2],
  ] : []),
];
if (!cashboxId) console.warn('No visible cashbox: /api/summary and /api/shifts are skipped.');
const weighted = mix.flatMap(([name, path, weight]) => Array(weight).fill([name, path]));
const stats = new Map(mix.map(([name]) => [name, {latencies: [], errors: 0, statuses: {}}]));
const deadline = Date.now() + duration * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function user(index) {
  let i = index;
  while (Date.now() < deadline) {
    const [name, path] = weighted[i++ % weighted.length];
    const stat = stats.get(name);
    const started = performance.now();
    try {
      const response = await fetch(new URL(path, base), {headers: headers(accessToken)});
      await response.arrayBuffer();
      stat.statuses[response.status] = (stat.statuses[response.status] || 0) + 1;
      if (!response.ok) stat.errors++;
    } catch {
      stat.errors++;
      stat.statuses.network = (stat.statuses.network || 0) + 1;
    }
    stat.latencies.push(performance.now() - started);
    if (think) await sleep(think * (0.5 + Math.random()));
  }
}

const quantile = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : 0;
const startedAt = Date.now();
await Promise.all(Array.from({length: vus}, (_, i) => user(i)));
const seconds = (Date.now() - startedAt) / 1000;

const endpoints = [...stats].map(([name, s]) => {
  const sorted = [...s.latencies].sort((a, b) => a - b);
  return {endpoint: name, requests: sorted.length, errors: s.errors, statuses: s.statuses,
    p50Ms: +quantile(sorted, 0.5).toFixed(1), p95Ms: +quantile(sorted, 0.95).toFixed(1), p99Ms: +quantile(sorted, 0.99).toFixed(1)};
});
const all = [...stats.values()].flatMap(s => s.latencies).sort((a, b) => a - b);
const errors = endpoints.reduce((sum, e) => sum + e.errors, 0);
const summary = {
  target: base.origin, vus, durationSeconds: +seconds.toFixed(1), thinkMs: think, requests: all.length,
  rps: +(all.length / seconds).toFixed(1), errorRate: all.length ? +(errors / all.length).toFixed(4) : 0,
  p50Ms: +quantile(all, 0.5).toFixed(1), p95Ms: +quantile(all, 0.95).toFixed(1), p99Ms: +quantile(all, 0.99).toFixed(1),
  thresholds,
};
summary.pass = summary.p95Ms <= thresholds.readP95Ms && summary.errorRate <= thresholds.errorRate;
console.table(endpoints.map(({statuses, ...rest}) => rest));
console.log(JSON.stringify(summary, null, 2));
const json = option('json');
if (json) fs.writeFileSync(json, JSON.stringify({summary, endpoints}, null, 2) + '\n');
if (!summary.pass) process.exitCode = 1;
