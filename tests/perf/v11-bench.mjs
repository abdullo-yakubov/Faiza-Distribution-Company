// V11 Phase 03 — performance and financial consistency benchmark on a DISPOSABLE synthetic database.
//
//   node scripts/pg-start.mjs && dotnet build backend/FaizaDistribution.sln -c Release
//   node tests/perf/v11-bench.mjs [--documents=100000] [--requests=200] [--parallel=8] [--levels=10,25,50] [--seconds=45]
//
// What it does:
//   1. Drops and recreates the public schema of an existing faiza_<name>_perf_<suffix> database (--db, default
//      faiza_<name>_perf_100k); any other database name is refused.
//   2. Starts the Release API (environment Test, real PostgreSQL, 2FA required) on 127.0.0.1:5094, applies migrations,
//      completes the first administrator sign-in with password change and TOTP.
//   3. Seeds synthetic data with tests/perf/seed-synthetic.mjs (documents, settlements, 500 products, lots, stock).
//   4. Measures read endpoints (reports, journal, CRM/ERP/inventory search), writes (draft + posting, transfers,
//      approvals), same-cashbox contention, and a mixed read/write load at several virtual-user levels.
//   5. Checks financial consistency after the concurrent load: API balance equals the SQL ledger sum, document numbers
//      are unique and gap-free per cashbox, each posted transfer has two equal sides, pending transfers move nothing.
// Rate limits are raised for the benchmark (documented in the result) so that the limiter does not hide latency.
// Results: .runtime/perf/v11-bench-<time>.json; numbers in PERFORMANCE_REPORT.md are copied only from this file.
import {phones} from '../support/phones.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {loadConfig, pgTool} from '../support/environment.mjs';
import {totp, newPassword, today} from '../support/v81-harness.mjs';

const arg = (name, fallback) => process.argv.slice(2).find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const documents = Number(arg('documents', 100000));
const total = Number(arg('requests', 200));
const parallel = Number(arg('parallel', 8));
const levels = arg('levels', '10,25,50').split(',').map(Number);
const seconds = Number(arg('seconds', 45));
const port = Number(arg('port', 5094));
const base = `http://127.0.0.1:${port}`;

const cfg = loadConfig();
const conn = cfg.ConnectionStrings__CashDb;
const fields = Object.fromEntries(conn.split(';').filter(Boolean).map(p => { const i = p.indexOf('='); return [p.slice(0, i).trim(), p.slice(i + 1)]; }));
const database = arg('db', `${fields.Database}_perf_100k`);
assert.match(database, /^faiza_[a-z0-9_]+_perf_[a-z0-9]+$/, 'refusing a database that is not a disposable perf database');
const perfConn = conn.replace(/Database=[^;]+/, 'Database=' + database);
const psql = (sql, db = database) => {
  const r = spawnSync(pgTool('psql'), ['-h', fields.Host, '-p', fields.Port || '5432', '-U', fields.Username, '-d', db, '-w', '-X', '-qtA', '-v', 'ON_ERROR_STOP=1'],
    {input: sql, env: {...process.env, PGPASSWORD: fields.Password}, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};

// 1. Fresh schema in an existing disposable perf database (the application role cannot create databases).
psql('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

// 2. API process.
const dll = path.resolve('backend/src/FaizaDistribution.Api/bin/Release/net10.0/FaizaDistribution.Api.dll');
assert.ok(fs.existsSync(dll), 'build first: dotnet build backend/FaizaDistribution.sln -c Release');
const adminPassword = newPassword();
const limits = Object.fromEntries(['analytics', 'assistant', 'jobs', 'integration', 'credentials', 'login', 'password', 'session', 'backup', 'search'].map(p => ['RateLimits__' + p, '1000000']));
const env = {...process.env, ...cfg, ConnectionStrings__CashDb: perfConn, ASPNETCORE_URLS: base, ASPNETCORE_ENVIRONMENT: 'Test',
  Logs__Directory: '.runtime/perf-logs', DataProtection__KeysDirectory: '.runtime/test-keys-perf', Jwt__Issuer: 'FaizaCash', Jwt__Audience: 'FaizaCash',
  Security__RequireTwoFactor: 'true', Security__SeparateAdminDuties: 'true', Seed__AdminLogin: 'admin', Seed__AdminPassword: adminPassword,
  Backups__IntervalHours: '0', Logging__LogLevel__Default: 'Warning', 'Logging__LogLevel__Microsoft.EntityFrameworkCore': 'Warning', ...limits};
fs.rmSync('.runtime/test-keys-perf', {recursive: true, force: true});
const log = fs.openSync('.runtime/v11-bench-server.log', 'w');
const server = spawn('dotnet', [dll], {env, stdio: ['ignore', log, log]});
const stop = () => new Promise(r => { if (server.exitCode !== null) return r(); server.once('exit', r); server.kill(); });

const headers = {'Content-Type': 'application/json', 'X-Faiza-Request': '1', 'User-Agent': 'faiza-perf'};
const call = (p, {method = 'GET', body, token} = {}) => fetch(base + '/api' + p, {method, headers: {...headers, ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
async function ok(p, options = {}, status = [200, 201, 204]) {
  const r = await call(p, options), text = await r.text();
  assert.ok([].concat(status).includes(r.status), `${options.method || 'GET'} ${p}: ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const key = () => crypto.randomUUID();
const failures = {};
const note = async (label, r) => { const k = label + ' ' + r.status; if (!failures[k]) failures[k] = {count: 0, sample: await r.clone().text().then(x => x.slice(0, 200), () => '')}; failures[k].count++; };
const memoryMb = () => {
  const out = spawnSync('tasklist', ['/FI', `PID eq ${server.pid}`, '/FO', 'CSV', '/NH'], {encoding: 'utf8'}).stdout ?? '';
  const kb = Number(out.split('","')[4]?.replace(/[^\d]/g, ''));
  return Number.isFinite(kb) ? Math.round(kb / 1024) : null;
};
const quantile = (sorted, q) => sorted.length ? +sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * q) - 1)].toFixed(1) : null;
const summary = (name, times, extra = {}) => {
  const sorted = [...times].sort((a, b) => a - b);
  return {name, samples: sorted.length, p50: quantile(sorted, 0.5), p95: quantile(sorted, 0.95), p99: quantile(sorted, 0.99), max: quantile(sorted, 1), ...extra};
};

const result = {startedAt: new Date().toISOString(), database, documentsRequested: documents,
  machine: {cpu: os.cpus()[0].model, threads: os.cpus().length, ramGb: +(os.totalmem() / 2 ** 30).toFixed(1), freeRamGbAtStart: +(os.freemem() / 2 ** 30).toFixed(1), os: `${os.type()} ${os.release()}`},
  runtime: {node: process.version, dotnet: spawnSync('dotnet', ['--version'], {encoding: 'utf8'}).stdout.trim(), postgres: psql('SHOW server_version;', 'postgres'), build: 'Release', environment: 'Test'},
  settings: {requestsPerEndpoint: total, parallel, levels, secondsPerLevel: seconds, rateLimits: 'raised to 1000000/min for the benchmark'},
  thresholds: {readP95Ms: 500, writeP95Ms: 1000, errorRate: 0.01}, seed: null, reads: [], writes: [], contention: null, load: [], consistency: null};

try {
  for (let i = 0; i < 240; i++) { try { if ((await fetch(base + '/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 500)); if (i === 239) throw new Error('API startup failed; see .runtime/v11-bench-server.log'); }

  // First administrator sign-in: password change and mandatory 2FA, as in production.
  let admin = (await ok('/auth/login', {method: 'POST', body: {login: 'admin', password: adminPassword}})).accessToken;
  const adminNew = newPassword();
  admin = (await ok('/auth/change-password', {method: 'POST', token: admin, body: {oldPassword: adminPassword, newPassword: adminNew}})).accessToken;
  const setup = await ok('/auth/2fa/setup', {method: 'POST', token: admin, body: {password: adminNew}});
  admin = (await ok('/auth/2fa/enable', {method: 'POST', token: admin, body: {code: totp(setup.secret)}})).session.accessToken;

  // 3. Synthetic data.
  const seeded = spawnSync(process.execPath, ['tests/perf/seed-synthetic.mjs', perfConn, String(documents)], {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  assert.equal(seeded.status, 0, seeded.stderr);
  result.seed = JSON.parse(seeded.stdout.trim().split('\n').at(-1));
  console.log('seed', JSON.stringify(result.seed));

  async function employee(roles, boxes) {
    const password = newPassword(), login = roles[0] + crypto.randomBytes(4).toString('hex');
    const user = await ok('/users', {method: 'POST', token: admin, body: {...phones, login, password, fullName: 'Синт. ' + login, roles, mustChangePassword: false}});
    for (const cashboxId of boxes) await ok('/access', {method: 'POST', token: admin, body: {userId: user.id, cashboxId}});
    const first = await ok('/auth/login', {method: 'POST', body: {login, password}});
    const s = await ok('/auth/2fa/setup', {method: 'POST', token: first.accessToken, body: {password}});
    return {...user, token: (await ok('/auth/2fa/enable', {method: 'POST', token: first.accessToken, body: {code: totp(s.secret)}})).session.accessToken};
  }

  const date = today();
  const currency = (await ok('/currencies', {token: admin}))[0].id;
  const income = (await ok('/categories?type=income', {token: admin}))[0].id;
  const expense = (await ok('/categories?type=expense', {token: admin}))[0].id;
  // Fresh cashboxes for writes: shifts open with a zero balance; the synthetic ledger has no shifts.
  const writeBoxes = [];
  for (let i = 0; i < parallel; i++) writeBoxes.push((await ok('/cashboxes', {method: 'POST', token: admin, body: {name: `Касса нагрузки ${i + 1}`, currencyId: currency, branchId: 1}})).id);
  const cashiers = [];
  for (const box of writeBoxes) cashiers.push(await employee(['cashier'], [box, ...writeBoxes.filter(b => b !== box)]));
  const accountantA = await employee(['accountant'], writeBoxes);
  const accountantB = await employee(['accountant'], writeBoxes);
  for (const box of writeBoxes) await ok('/shifts/open', {method: 'POST', token: cashiers[0].token, body: {cashboxId: box, date, openingBalance: '0.00'}});

  // 4a. Reads on the seeded data (each endpoint: one cold call, then `total` calls with `parallel` workers).
  const synBox = Number(psql(`SELECT min("Id") FROM "Cashboxes" WHERE "Code" LIKE 'SYN-%';`));
  const to = date, from = new Date(Date.parse(date) - 29 * 864e5).toISOString().slice(0, 10), yearFrom = new Date(Date.parse(date) - 179 * 864e5).toISOString().slice(0, 10);
  const reads = [
    ['dashboard (30 days)', `/dashboard?from=${from}&to=${to}`],
    ['operations journal page', `/operations?cashboxId=${synBox}&from=${from}&to=${to}&pageSize=25`],
    ['operations journal text search', `/operations?cashboxId=${synBox}&from=${yearFrom}&to=${to}&q=${encodeURIComponent('накладной 12')}&pageSize=25`],
    ['cashbook report (30 days)', `/reports/cashbook?cashboxId=${synBox}&from=${from}&to=${to}`],
    ['cashbook report (180 days)', `/reports/cashbook?cashboxId=${synBox}&from=${yearFrom}&to=${to}`],
    ['cash reconciliation report', `/reports/cash-reconciliation?cashboxId=${synBox}&from=${yearFrom}&to=${to}`],
    ['PKO/RKO numbering report', `/reports/document-numbering?cashboxId=${writeBoxes[0]}&year=${date.slice(0, 4)}`],
    ['settlements list', '/settlements?pageSize=25'],
    ['analytics finance', `/analytics/finance?from=${from}&to=${to}`],
    ['CRM partners search', `/distribution/partners?q=${encodeURIComponent('Контрагент 1')}&page=1&pageSize=25`],
    ['ERP products search', `/distribution/products?q=${encodeURIComponent('Товар 4')}&page=1&pageSize=25`],
    ['inventory stock search', `/distribution/stock?q=${encodeURIComponent('Товар 1')}&page=1&pageSize=25`],
    ['sales orders list', '/distribution/sales-orders?page=1&pageSize=25'],
    ['audit journal page', '/audit?pageSize=50'],
  ];
  for (const [name, url] of reads) {
    const cold = performance.now(); const first = await call(url, {token: admin}); await first.arrayBuffer(); const coldMs = +(performance.now() - cold).toFixed(1);
    assert.ok(first.ok, `${name}: ${first.status}`);
    const times = []; let failed = 0, next = 0, bytes = 0;
    const wall = performance.now();
    await Promise.all(Array.from({length: parallel}, async () => { while (next++ < total) { const t = performance.now(); const r = await call(url, {token: admin}); bytes = (await r.arrayBuffer()).byteLength; times.push(performance.now() - t); if (!r.ok) failed++; } }));
    const s = summary(name, times, {coldMs, throughputPerSec: +(times.length / ((performance.now() - wall) / 1000)).toFixed(1), errorRate: +(failed / times.length).toFixed(4), responseBytes: bytes});
    result.reads.push(s); console.log('read', JSON.stringify(s));
  }

  // 4b. Writes: each cashier creates and posts documents in its own cashbox (no contention).
  const createTimes = [], postTimes = []; let writeErrors = 0;
  const perCashier = Math.ceil(total / parallel);
  await Promise.all(cashiers.map(async (c, i) => {
    for (let n = 0; n < perCashier; n++) {
      const type = n % 5 === 4 ? 'expense' : 'income';
      let t = performance.now();
      const r = await call('/operations', {method: 'POST', token: c.token, body: {cashboxId: writeBoxes[i], date, type, amount: type === 'income' ? '100.00' : '30.00', description: 'Синтетическая нагрузка', categoryId: type === 'income' ? income : expense, requestKey: key()}});
      createTimes.push(performance.now() - t);
      if (r.status !== 201) { writeErrors++; await note('create', r); continue; }
      const draft = await r.json();
      t = performance.now();
      const p = await call(`/operations/${draft.id}/post`, {method: 'POST', token: c.token, body: {expectedVersion: draft.version}});
      postTimes.push(performance.now() - t);
      if (p.status !== 200) { writeErrors++; await note('post', p); } else await p.arrayBuffer();
    }
  }));
  result.writes.push(summary('create draft (8 cashiers, own cashbox)', createTimes, {errors: writeErrors}));
  result.writes.push(summary('post document (8 cashiers, own cashbox)', postTimes, {errors: writeErrors}));

  // Transfers below the approval threshold post immediately; above it they wait for an independent approver.
  await ok('/settings/transfer-approval', {method: 'PUT', token: admin, body: {threshold: '50.00'}});
  const direct = [], pendingIds = []; let transferErrors = 0;
  await Promise.all(cashiers.map(async (c, i) => {
    for (let n = 0; n < Math.ceil(total / parallel / 2); n++) {
      let t = performance.now();
      const r = await call('/transfers', {method: 'POST', token: c.token, body: {sourceCashboxId: writeBoxes[i], targetCashboxId: writeBoxes[(i + 1) % parallel], date, amount: '10.00', description: 'Подкрепление (синт.)', requestKey: key()}});
      direct.push(performance.now() - t); if (r.status !== 201) { transferErrors++; await note('transfer', r); } await r.arrayBuffer();
      t = performance.now();
      const p = await call('/transfers', {method: 'POST', token: c.token, body: {sourceCashboxId: writeBoxes[i], targetCashboxId: writeBoxes[(i + 1) % parallel], date, amount: '60.00', description: 'Крупный перевод (синт.)', requestKey: key()}});
      if (p.status === 201) pendingIds.push((await p.json()).id); else { transferErrors++; await note('transfer pending', p); }
    }
  }));
  result.writes.push(summary('transfer below threshold (posted at once)', direct, {errors: transferErrors}));
  const approvals = []; let approvalErrors = 0, approvalConflicts = 0, next = 0;
  await Promise.all(Array.from({length: parallel}, async (_, w) => {
    while (next < pendingIds.length) {
      const id = pendingIds[next++];
      for (let attempt = 0; attempt < 20; attempt++) {
        const t = performance.now();
        const r = await call(`/transfers/${id}/approve`, {method: 'POST', token: (w % 2 ? accountantA : accountantB).token, body: {reason: null}});
        approvals.push(performance.now() - t);
        if (r.status === 200) { await r.arrayBuffer(); break; }
        if (r.status === 409) { approvalConflicts++; await note('approve', r); continue; }
        approvalErrors++; break;
      }
    }
  }));
  result.writes.push(summary('approve pending transfer (independent accountant)', approvals, {transfers: pendingIds.length, errors: approvalErrors, serializationConflictsRetried: approvalConflicts}));
  for (const w of result.writes) console.log('write', JSON.stringify(w));

  // 4c. Contention: 8 cashiers post into ONE cashbox at the same time; conflicts are retried by the client.
  {
    const drafts = [];
    for (let n = 0; n < 40; n++) drafts.push({...await ok('/operations', {method: 'POST', token: cashiers[n % parallel].token, body: {cashboxId: writeBoxes[0], date, type: 'income', amount: '1.00', description: 'Конкуренция (синт.)', categoryId: income, requestKey: key()}}), author: cashiers[n % parallel]});
    let attempts = 0, conflicts = 0, rounds = 0; const wall = performance.now();
    while (drafts.some(d => !d.done) && rounds++ < 200) {
      const batch = drafts.filter(d => !d.done).slice(0, parallel);
      const rs = await Promise.all(batch.map(d => call(`/operations/${d.id}/post`, {method: 'POST', token: d.author.token, body: {expectedVersion: d.version}})));
      for (const [i, r] of rs.entries()) { attempts++; const text = await r.text(); if (r.status === 200) batch[i].done = true; else if (r.status === 409) conflicts++; else throw new Error('unexpected ' + r.status + ' ' + text.slice(0, 200)); }
    }
    const elapsed = (performance.now() - wall) / 1000;
    result.contention = {documents: drafts.length, parallel, attempts, conflicts409: conflicts, allPosted: drafts.every(d => d.done), seconds: +elapsed.toFixed(2), postedPerSec: +(drafts.length / elapsed).toFixed(1)};
    console.log('contention', JSON.stringify(result.contention));
  }

  // 4d. Mixed load: each virtual user loops 80% reads / 20% draft+post in its cashier's cashbox (shared by VUs → real contention).
  const mixReads = reads.filter(([name]) => !/180 days|analytics|reconciliation/.test(name)).map(([, url]) => url);
  for (const vus of levels) {
    const times = {read: [], write: []}; let errors = 0, conflicts = 0, ops = 0;
    const until = Date.now() + seconds * 1000, memStart = memoryMb(); let memPeak = memStart ?? 0;
    const sampler = setInterval(() => { const m = memoryMb(); if (m > memPeak) memPeak = m; }, 1000);
    await Promise.all(Array.from({length: vus}, async (_, v) => {
      const c = cashiers[v % parallel], box = writeBoxes[v % parallel];
      while (Date.now() < until) {
        ops++;
        if (Math.random() < 0.8) {
          const url = mixReads[Math.floor(Math.random() * mixReads.length)].replace(`cashboxId=${synBox}`, `cashboxId=${box}`);
          const t = performance.now(); const r = await call(url, {token: url.includes('/distribution/') || url.includes('/audit') || url.includes('/dashboard') || url.includes('/settlements') ? admin : c.token}); await r.arrayBuffer();
          times.read.push(performance.now() - t); if (!r.ok) errors++;
        } else {
          const t = performance.now();
          const r = await call('/operations', {method: 'POST', token: c.token, body: {cashboxId: box, date, type: 'income', amount: '5.00', description: 'Смешанная нагрузка', categoryId: income, requestKey: key()}});
          if (r.status !== 201) { errors++; await r.arrayBuffer(); continue; }
          const d = await r.json();
          const p = await call(`/operations/${d.id}/post`, {method: 'POST', token: c.token, body: {expectedVersion: d.version}}); await p.arrayBuffer();
          times.write.push(performance.now() - t);
          if (p.status === 409) conflicts++; else if (!p.ok) errors++;
        }
      }
    }));
    clearInterval(sampler);
    const level = {virtualUsers: vus, seconds, requests: ops, throughputPerSec: +(ops / seconds).toFixed(1), errorRate: +(errors / Math.max(1, ops)).toFixed(4),
      postConflicts409: conflicts, conflictRate: +(conflicts / Math.max(1, times.write.length)).toFixed(4), memoryMbStart: memStart, memoryMbPeak: memPeak,
      read: summary('reads', times.read), write: summary('draft + post', times.write)};
    result.load.push(level); console.log('load', JSON.stringify(level));
  }

  // 5. Financial consistency after all concurrent writes (unposted 409 drafts stay drafts and must not move money).
  const consistency = {cashboxes: []};
  for (const box of writeBoxes) {
    const api = (await ok(`/cashboxes/${box}/balance`, {token: admin})).balance;
    const ledger = psql(`SELECT to_char(COALESCE(sum(CASE WHEN "Type"='income' THEN "Amount" ELSE -"Amount" END), 0), 'FM9999999999990.00') FROM "Operations" WHERE "CashboxId" = ${box} AND "Status" = 'posted';`);
    const numbering = await ok(`/reports/document-numbering?cashboxId=${box}&year=${date.slice(0, 4)}`, {token: accountantA.token});
    consistency.cashboxes.push({box, apiBalance: api, ledgerSum: ledger, equal: api === ledger, numberingConsistent: numbering.consistent});
  }
  consistency.duplicateNumbers = Number(psql(`SELECT count(*) FROM (SELECT "CashboxId","DocumentNumber" FROM "Operations" WHERE "DocumentNumber" IS NOT NULL GROUP BY 1,2 HAVING count(*) > 1) d;`));
  consistency.unbalancedTransfers = Number(psql(`SELECT count(*) FROM "Transfers" t WHERE t."Status" = 'posted' AND (SELECT count(*) FROM "Operations" o WHERE o."TransferId" = t."Id" AND o."Status" = 'posted') <> 2 OR EXISTS (SELECT 1 FROM "Operations" o WHERE o."TransferId" = t."Id" GROUP BY o."TransferId" HAVING min(o."Amount") <> max(o."Amount"));`));
  consistency.pendingTransfersWithOperations = Number(psql(`SELECT count(*) FROM "Transfers" t WHERE t."Status" <> 'posted' AND EXISTS (SELECT 1 FROM "Operations" o WHERE o."TransferId" = t."Id");`));
  consistency.systemTotalZeroSumTransfers = psql(`SELECT to_char(COALESCE(sum(CASE WHEN "Type"='income' THEN "Amount" ELSE -"Amount" END), 0), 'FM9999999999990.00') FROM "Operations" WHERE "TransferId" IS NOT NULL AND "Status" = 'posted';`);
  consistency.passed = consistency.cashboxes.every(x => x.equal && x.numberingConsistent) && !consistency.duplicateNumbers && !consistency.unbalancedTransfers && !consistency.pendingTransfersWithOperations && consistency.systemTotalZeroSumTransfers === '0.00';
  result.consistency = consistency; console.log('consistency', JSON.stringify(consistency));
  if (!consistency.passed) process.exitCode = 1;
} catch (error) {
  console.error('FAIL ' + error.stack); process.exitCode = 1; result.error = error.message;
} finally {
  await stop();
  result.failures = failures; console.log('failures', JSON.stringify(failures));
  result.finishedAt = new Date().toISOString();
  fs.mkdirSync('.runtime/perf', {recursive: true});
  const file = `.runtime/perf/v11-bench-${result.startedAt.replace(/[:.]/g, '-')}.json`;
  fs.writeFileSync(file, JSON.stringify(result, null, 2));
  console.log('saved ' + file);
}
