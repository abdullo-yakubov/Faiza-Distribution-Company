// Run from the repository root: node tests/v11-performance.mjs
// V11 F-024..F-028 regressions: the aggregated posting window, extracted finance services and the one-query
// AccessMiddleware must keep balances, reconciliation, idempotency and immediate revocation exactly as before.
// Uses only the dedicated loopback *_test database; resets its public schema (same harness as ledger-integrity.mjs).
import {phones} from './support/phones.mjs';
import {loadConfig, pgTool, testBase, testPort} from './support/environment.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import {spawn, spawnSync} from 'node:child_process';

const cfg = loadConfig();
const fields = Object.fromEntries(cfg.ConnectionStrings__CashDb.split(';').filter(Boolean).map(part => {
  const at = part.indexOf('=');
  return [part.slice(0, at).trim().toLowerCase(), part.slice(at + 1)];
}));
assert.ok(['localhost', '127.0.0.1', '::1'].includes(fields.host), 'Tests require loopback PostgreSQL');
assert.match(fields.database, /^faiza_[a-z0-9]+$/, 'Expected development base name before _test suffix');
const testDatabase = fields.database + '_test';
const dll = process.env.FAIZA_API_DLL || 'backend/src/FaizaDistribution.Api/bin/Debug/net10.0/FaizaDistribution.Api.dll';
assert.ok(fs.existsSync(dll), 'Build the backend first');
await new Promise((resolve, reject) => {
  const probe = net.createServer();
  probe.once('error', reject);
  probe.listen(Number(testPort), '127.0.0.1', () => probe.close(resolve));
});

const lock = '.runtime/database-tests.lock';
fs.closeSync(fs.openSync(lock, 'wx'));
const removeLock = () => { try { fs.unlinkSync(lock); } catch {} };
process.once('exit', removeLock);
let server, log, adminToken;
const results = [];
const suffix = crypto.randomUUID().slice(0, 8);

async function request(url, {method = 'GET', body, token = adminToken} = {}) {
  const response = await fetch(testBase + '/api' + url, {
    method,
    headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  let data; try { data = JSON.parse(text); } catch { data = text; }
  return {status: response.status, data};
}
async function expect(url, options, status) {
  const result = await request(url, options);
  assert.equal(result.status, status, `${options?.method || 'GET'} ${url}: expected ${status}, received ${result.status} ${JSON.stringify(result.data).slice(0, 300)}`);
  return result.data;
}
async function check(name, run) {
  try { await run(); results.push({name, status: 'passed'}); console.log('PASS ' + name); }
  catch (error) { results.push({name, status: 'failed', error: error.message}); console.log('FAIL ' + name + ': ' + error.message); }
}
function sql(statement) {
  const result = spawnSync(pgTool('psql'), ['-h', '127.0.0.1', '-U', fields.username, '-d', testDatabase, '-w', '-At', '-v', 'ON_ERROR_STOP=1'],
    {env: {...process.env, PGPASSWORD: fields.password}, input: statement, encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
// Деньги сравниваются строками '0.00' через копейки BigInt — без двоичной плавающей точки.
const cents = text => { const [i, d = ''] = String(text).split('.'); const sign = i.startsWith('-') ? -1n : 1n; return sign * (BigInt(i.replace('-', '')) * 100n + BigInt((d + '00').slice(0, 2))); };
const money = value => { const sign = value < 0n ? '-' : ''; const abs = value < 0n ? -value : value; return `${sign}${abs / 100n}.${String(abs % 100n).padStart(2, '0')}`; };

try {
  const reset = spawnSync(pgTool('psql'), ['-h', '127.0.0.1', '-U', fields.username, '-d', testDatabase, '-w', '-v', 'ON_ERROR_STOP=1'],
    {env: {...process.env, PGPASSWORD: fields.password}, input: 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;', encoding: 'utf8'});
  assert.equal(reset.status, 0, 'Could not reset the dedicated test database');
  const initialPassword = crypto.randomBytes(20).toString('hex') + 'Aa1';
  log = fs.openSync('.runtime/v11-performance-server.log', 'w');
  server = spawn('dotnet', [dll], {
    env: {...process.env, ...cfg, ConnectionStrings__CashDb: cfg.ConnectionStrings__CashDb.replace(/Database=([^;]+)/i, 'Database=' + testDatabase),
      ASPNETCORE_URLS: testBase, ASPNETCORE_ENVIRONMENT: 'Test', Seed__AdminLogin: 'perf-admin', Seed__AdminPassword: initialPassword,
      Jwt__Key: crypto.randomBytes(48).toString('hex'), Jwt__Issuer: 'FaizaCash', Jwt__Audience: 'FaizaCash', Logs__Directory: '.runtime/v11-performance-logs'},
    stdio: ['ignore', log, log]
  });
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    if (server.exitCode !== null) throw new Error('Test API exited during startup; inspect .runtime/v11-performance-server.log');
    try { ready = (await fetch(testBase + '/health', {signal: AbortSignal.timeout(1000)})).ok; } catch {}
    if (!ready) await new Promise(resolve => setTimeout(resolve, 250));
  }
  assert.ok(ready, 'Test API did not become ready');
  adminToken = (await expect('/auth/login', {method: 'POST', body: {login: 'perf-admin', password: initialPassword}, token: null}, 200)).accessToken;
  adminToken = (await expect('/auth/change-password', {method: 'POST', body: {oldPassword: initialPassword, newPassword: crypto.randomBytes(20).toString('hex') + 'Aa1'}}, 200)).accessToken;
  const users = {}, tokens = {}, passwords = {};
  for (const role of ['accountant', 'cashier', 'manager']) {
    passwords[role] = crypto.randomBytes(20).toString('hex') + 'Aa1';
    users[role] = await expect('/users', {method: 'POST', body: {...phones, login: `perf-${role}-${suffix}`, fullName: 'Perf ' + role, password: passwords[role], roles: [role], mustChangePassword: false}}, 201);
    tokens[role] = (await expect('/auth/login', {method: 'POST', body: {login: `perf-${role}-${suffix}`, password: passwords[role]}, token: null}, 200)).accessToken;
  }
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Dushanbe'}).format(new Date());
  const day = offset => new Date(Date.parse(date + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
  const currency = (await expect('/currencies', {}, 200))[0].id;
  const makeBox = async code => (await expect('/cashboxes', {method: 'POST', body: {code: `${code}-${suffix}`, name: code, currencyId: currency}}, 201)).id;
  await expect('/categories', {method: 'POST', body: {name: 'Perf income ' + suffix, type: 'income'}}, 204);
  await expect('/categories', {method: 'POST', body: {name: 'Perf expense ' + suffix, type: 'expense'}}, 204);
  const cats = await expect('/categories', {}, 200);
  const income = cats.find(c => c.name === 'Perf income ' + suffix).id, expense = cats.find(c => c.name === 'Perf expense ' + suffix).id;
  // POST /counterparties отвечает 204 без тела: Id берётся из списка.
  const makeParty = async name => { await expect('/counterparties', {method: 'POST', body: {name, kind: 'client', taxCode: null, contact: null}}, 204);
    return (await expect('/counterparties', {}, 200)).find(c => c.name === name); };
  const balance = async (box, at) => (await expect(`/cashboxes/${box}/balance${at ? '?date=' + at : ''}`, {}, 200)).balance;
  const draft = (box, type, amount, opDate = date) => expect('/operations', {method: 'POST', body: {cashboxId: box, date: opDate, type, amount,
    description: 'V11 perf fixture', categoryId: type === 'income' ? income : expense, requestKey: crypto.randomUUID()}}, 201);
  const post = (row, token = adminToken) => request(`/operations/${row.id}/post`, {method: 'POST', body: {expectedVersion: row.version}, token});
  // Сумма проведённых движений по SQL — независимая сверка с IBalanceService.
  const ledgerSum = (box, through = date) => sql(`SELECT COALESCE(SUM(CASE WHEN "Type"='income' THEN "Amount" ELSE -"Amount" END),0)::numeric(18,2)
    FROM "Operations" WHERE "CashboxId"=${box} AND "Status"='posted' AND "Date"<='${through}';`);

  await check('F-025: sequential postings keep balance, PostingSeq and document numbers consistent', async () => {
    const box = await makeBox('SEQ');
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
    const plan = [['income', '500.00'], ['expense', '120.35'], ['income', '0.01'], ['expense', '379.66'], ['income', '1000.00'], ['expense', '999.99']];
    let expected = 0n;
    for (const [type, amount] of plan) {
      const row = await draft(box, type, amount);
      assert.equal((await post(row)).status, 200);
      expected += type === 'income' ? cents(amount) : -cents(amount);
      assert.equal(await balance(box), money(expected));
    }
    assert.equal(ledgerSum(box), money(expected));
    assert.equal(sql(`SELECT string_agg("PostingSeq"::text, ',' ORDER BY "PostingSeq") FROM "Operations" WHERE "CashboxId"=${box} AND "Status"='posted';`),
      plan.map((_, i) => i + 1).join(','));
    assert.equal(sql(`SELECT count(DISTINCT "DocumentNumber") FROM "Operations" WHERE "CashboxId"=${box} AND "Status"='posted';`), String(plan.length));
    const overdraft = await draft(box, 'expense', money(expected + 1n));
    assert.notEqual((await post(overdraft)).status, 200);
    assert.equal(await balance(box), money(expected));
    assert.equal((await expect(`/operations/${overdraft.id}`, {}, 200)).status, 'draft');
  });

  await check('F-025: backdated expense is rejected when a later running balance would go negative', async () => {
    const box = await makeBox('BACK');
    const earlier = day(-1);
    const shift = await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date: earlier, openingBalance: '0.00'}}, 201);
    const seed = await draft(box, 'income', '100.00', earlier);
    assert.equal((await post(seed)).status, 200);
    await expect(`/shifts/${shift.id}/close`, {method: 'POST', body: {closingBalance: '100.00'}}, 200);
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '100.00'}}, 201);
    const spend = await draft(box, 'expense', '100.00');
    assert.equal((await post(spend)).status, 200);
    assert.equal(await balance(box), '0.00');
    assert.equal(await balance(box, earlier), '100.00');
    // Расход «сегодня» сверх нуля: окно (MinRunningThroughDate/DeltaThroughDate) обязано запретить.
    const extra = await draft(box, 'expense', '0.01');
    assert.notEqual((await post(extra)).status, 200);
    assert.equal(await balance(box), '0.00');
    assert.equal(ledgerSum(box), '0.00');
  });

  await check('F-025: concurrent expenses cannot jointly overdraw; loser gets 409 and nothing changes', async () => {
    const box = await makeBox('RACE');
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
    assert.equal((await post(await draft(box, 'income', '1000.00'))).status, 200);
    const rows = await Promise.all([draft(box, 'expense', '600.00'), draft(box, 'expense', '600.00')]);
    const statuses = (await Promise.all(rows.map(row => post(row)))).map(x => x.status).sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(await balance(box), '400.00');
    assert.equal(ledgerSum(box), '400.00');
    // Повтор проигравшего запроса после 409 безопасен: тот же документ, та же версия, остаток не уходит в минус.
    const loser = (await Promise.all(rows.map(row => expect(`/operations/${row.id}`, {}, 200)))).find(x => x.status === 'draft');
    assert.equal((await post(loser)).status, 409);
    assert.equal(await balance(box), '400.00');
  });

  await check('F-025: summary, cashbook, reconciliation and closed shift agree after optimized posting', async () => {
    const box = await makeBox('RECON');
    const shift = await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
    for (const [type, amount] of [['income', '250.50'], ['expense', '50.25'], ['income', '10.00']]) assert.equal((await post(await draft(box, type, amount))).status, 200);
    const closing = await balance(box);
    assert.equal(closing, '210.25');
    const summary = await expect(`/summary?cashboxId=${box}&from=${date}&to=${date}`, {}, 200);
    assert.equal(summary.closing, closing);
    const cashbook = await expect(`/reports/cashbook?cashboxId=${box}&from=${date}&to=${date}&pageSize=100`, {}, 200);
    assert.equal(cashbook.closing, closing);
    await expect(`/shifts/${shift.id}/close`, {method: 'POST', body: {closingBalance: closing}}, 200);
    const report = await expect(`/reports/cash-reconciliation?cashboxId=${box}&from=${date}&to=${date}`, {}, 200);
    assert.equal(report.isReconciled, true);
    assert.equal(report.ledger.closing, closing);
    assert.equal(report.balanceApiClosing, closing);
    assert.deepEqual(report.findings, []);
  });

  await check('F-024: representative receipt service keeps idempotency and posts acceptance once', async () => {
    const box = await makeBox('RCPT');
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
    const party = await makeParty('Perf client ' + suffix);
    const body = {representativeId: users.manager.id, counterpartyId: party.id, basisType: 'manual', basisReference: 'PERF-' + suffix, amount: '77.70', cashboxId: box, requestKey: crypto.randomUUID()};
    const receipt = await expect('/representative-receipts', {method: 'POST', body}, 201);
    assert.equal((await expect('/representative-receipts', {method: 'POST', body}, 200)).id, receipt.id);
    await expect('/representative-receipts', {method: 'POST', body: {...body, amount: '77.71'}}, 409);
    await expect(`/representative-receipts/${receipt.id}/handover`, {method: 'POST'}, 200);
    const accepted = await expect(`/representative-receipts/${receipt.id}/accept`, {method: 'POST'}, 200);
    assert.equal(accepted.status, 'accepted');
    assert.ok(accepted.operationId);
    await expect(`/representative-receipts/${receipt.id}/accept`, {method: 'POST'}, 409);
    assert.equal(await balance(box), '77.70');
    assert.equal(ledgerSum(box), '77.70');
    assert.equal(sql(`SELECT count(*) FROM "Operations" WHERE "CashboxId"=${box} AND "Status"='posted';`), '1');
  });

  await check('F-024: settlement service keeps idempotency, allocation limits and cancel rules', async () => {
    const box = await makeBox('DEBT');
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
    const party = await makeParty('Perf debtor ' + suffix);
    const body = {counterpartyId: party.id, direction: 'receivable', basisType: 'manual', basisReference: 'DEBT-' + suffix, totalAmount: '100.00', dueDate: day(30), requestKey: crypto.randomUUID()};
    const settlement = await expect('/settlements', {method: 'POST', body}, 201);
    assert.equal((await expect('/settlements', {method: 'POST', body}, 200)).id, settlement.id);
    await expect('/settlements', {method: 'POST', body: {...body, totalAmount: '100.01'}}, 409);
    const payment = await expect('/operations', {method: 'POST', body: {cashboxId: box, date, type: 'income', amount: '60.00', description: 'Debt payment',
      categoryId: income, counterpartyId: party.id, requestKey: crypto.randomUUID()}}, 201);
    assert.equal((await post(payment)).status, 200);
    const allocated = await expect(`/settlements/${settlement.id}/allocate`, {method: 'POST', body: {operationId: payment.id, amount: '60.00'}}, 200);
    assert.equal(allocated.paidAmount, '60.00');
    assert.equal(allocated.remaining, '40.00');
    await expect(`/settlements/${settlement.id}/allocate`, {method: 'POST', body: {operationId: payment.id, amount: '1.00'}}, 409);
    await expect(`/settlements/${settlement.id}/cancel`, {method: 'POST', body: {reason: 'Perf regression'}}, 409);
    assert.equal(await balance(box), '60.00');
  });

  await check('F-026: one-query AccessMiddleware still applies cashbox access and revocation on the next request', async () => {
    const own = await makeBox('OWN'), foreign = await makeBox('FOREIGN');
    await expect('/access', {method: 'POST', body: {userId: users.cashier.id, cashboxId: own}}, 204);
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: foreign, date, openingBalance: '0.00'}}, 201);
    const foreignRow = await draft(foreign, 'income', '5.00');
    await expect(`/cashboxes/${own}/balance`, {token: tokens.cashier}, 200);
    await expect(`/cashboxes/${foreign}/balance`, {token: tokens.cashier}, 403);
    await expect(`/operations/${foreignRow.id}`, {token: tokens.cashier}, 403);
    await expect(`/operations?cashboxId=${foreign}`, {token: tokens.cashier}, 403);
    const revoke = await request(`/access/${users.cashier.id}/${own}`, {method: 'DELETE'});
    assert.ok(revoke.status >= 200 && revoke.status < 300, 'revoke access: ' + revoke.status);
    await expect(`/cashboxes/${own}/balance`, {token: tokens.cashier}, 403);
    // Смена ролей и отключение действуют без ожидания истечения JWT.
    await expect(`/users/${users.manager.id}`, {method: 'PATCH', body: {roles: ['auditor']}}, 204);
    await expect('/auth/me', {token: tokens.manager}, 401);
    await expect(`/users/${users.accountant.id}`, {method: 'PATCH', body: {active: false}}, 204);
    await expect('/auth/me', {token: tokens.accountant}, 401);
    const sessions = await request(`/users/${users.cashier.id}/sessions`, {method: 'DELETE'});
    assert.ok(sessions.status >= 200 && sessions.status < 300, 'revoke sessions: ' + sessions.status);
    await expect('/auth/me', {token: tokens.cashier}, 401);
  });
} catch (error) {
  console.error('SETUP/EXECUTION ERROR: ' + error.message);
  results.push({name: 'setup/execution', status: 'error', error: error.message});
} finally {
  if (server && server.exitCode === null) { const stopped = new Promise(resolve => server.once('exit', resolve)); server.kill(); await stopped; }
  if (log !== undefined) fs.closeSync(log);
  removeLock();
  const passed = results.filter(x => x.status === 'passed').length, failed = results.length - passed;
  fs.writeFileSync('.runtime/v11-performance-results.json', JSON.stringify({time: new Date().toISOString(), totals: {total: results.length, passed, failed}, results}, null, 2));
  console.log(`V11 performance regressions: ${passed} passed, ${failed} failed; .runtime/v11-performance-results.json`);
  process.exitCode = failed ? 1 : 0;
}
