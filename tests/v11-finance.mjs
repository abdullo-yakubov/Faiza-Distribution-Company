// V11 (F-002..F-005) — финансовый контроль на реальном PostgreSQL: согласование межкассовых переводов (порог, независимый
// согласующий, запрет самосогласования, отклонение с причиной, идемпотентность, конкурентные решения, аудит), закрытие и
// повторное открытие финансовых периодов (пересечение, другой сотрудник, обязательное обоснование, запрет проведения)
// и сверка нумерации ПКО/РКО. Синтетические данные; пересоздаёт схему public базы <имя>_test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startApi, today} from './support/v81-harness.mjs';

const api = await startApi({name: 'v11-finance'});
const {expect, test, results, sql, request} = api;

try {
  await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const boxA = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса А V11', currencyId: currency.id, branchId: 1}}, 201)).id;
  const boxB = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса Б V11', currencyId: currency.id, branchId: 1}}, 201)).id;
  const cashier = await api.employee(['cashier'], [boxA, boxB]);
  const accountantA = await api.employee(['accountant'], [boxA, boxB]);
  const accountantB = await api.employee(['accountant'], [boxA, boxB]);
  const accountantC = await api.employee(['accountant'], [boxA, boxB]);
  const manager = await api.employee(['manager'], [boxA, boxB]);
  const auditor = await api.employee(['auditor'], [boxA, boxB]);
  const as = user => ({auth: user.token});
  const key = () => crypto.randomUUID();
  const date = today();
  const balance = async box => (await expect(`/cashboxes/${box}/balance`, as(accountantA))).balance;
  const transfer = (extra = {}) => ({sourceCashboxId: boxA, targetCashboxId: boxB, date, amount: '10.00', description: 'Подкрепление кассы (синт.)', requestKey: key(), ...extra});
  const decide = (id, action, user, body = {reason: null}, status = 200) => expect(`/transfers/${id}/${action}`, {method: 'POST', ...as(user), body}, status);
  const operationsOf = id => sql(`SELECT count(*) FROM "Operations" WHERE "TransferId" = ${Number(id)}`);

  // Подготовка: смены в обеих кассах и 1000.00 в кассе А.
  await expect('/categories', {method: 'POST', body: {name: 'Выручка V11', type: 'income', parentId: null}}, 204);
  const income = (await expect('/categories?type=income')).find(x => x.name === 'Выручка V11').id;
  for (const box of [boxA, boxB]) await expect('/shifts/open', {method: 'POST', ...as(cashier), body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
  const doc = await expect('/operations', {method: 'POST', ...as(cashier), body: {cashboxId: boxA, date, type: 'income', amount: '1000.00', description: 'Выручка (синт.)', categoryId: income, requestKey: key()}}, 201);
  await expect(`/operations/${doc.id}/post`, {method: 'POST', ...as(cashier), body: {expectedVersion: doc.version}});

  await test('Threshold: admin sets it (audited), invalid values are 400, accountant reads but cannot change', async () => {
    for (const threshold of ['0', '-1', '0.001']) await expect('/settings/transfer-approval', {method: 'PUT', body: {threshold}}, 400);
    await expect('/settings/transfer-approval', {method: 'PUT', ...as(accountantA), body: {threshold: '1.00'}}, 403);
    const saved = await expect('/settings/transfer-approval', {method: 'PUT', body: {threshold: '100.00'}});
    assert.equal(saved.threshold, '100.00');
    assert.equal((await expect('/settings/transfer-approval', as(accountantA))).threshold, '100.00');
    await expect('/settings/transfer-approval', as(cashier), 403);
    assert.equal(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" = 'transfer_approval_threshold_updated'`), '1');
  });

  await test('Below the threshold a transfer posts directly; at the threshold it waits and balances do not move', async () => {
    const direct = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '99.99'})}, 201);
    assert.equal(direct.status, 'posted');
    assert.ok(direct.sourceOperationId && direct.targetOperationId);
    const [beforeA, beforeB] = [await balance(boxA), await balance(boxB)];
    const body = transfer({amount: '100.00'});
    const pending = await expect('/transfers', {method: 'POST', ...as(cashier), body}, 201);
    assert.equal(pending.status, 'pending_approval');
    assert.equal(pending.requiredApprovals, 1);
    assert.equal(pending.sourceOperationId, null);
    assert.equal(await balance(boxA), beforeA, 'pending transfer does not change the source balance');
    assert.equal(await balance(boxB), beforeB, 'pending transfer does not change the target balance');
    const replay = await expect('/transfers', {method: 'POST', ...as(cashier), body}, 200);
    assert.equal(replay.id, pending.id, 'identical retry returns the saved draft');
    await expect('/transfers', {method: 'POST', ...as(cashier), body: {...body, amount: '101.00'}}, 409);
    const voluntary = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '1.00', submitForApproval: true})}, 201);
    assert.equal(voluntary.status, 'pending_approval', 'the author may submit a small transfer for approval');
  });

  await test('Self-approval and self-rejection are refused; cashier and manager cannot decide', async () => {
    const own = await expect('/transfers', {method: 'POST', ...as(accountantA), body: transfer({amount: '150.00'})}, 201);
    await decide(own.id, 'approve', accountantA, {reason: null}, 403);
    await decide(own.id, 'reject', accountantA, {reason: 'Сам себе (синт.)'}, 403);
    await decide(own.id, 'approve', cashier, {reason: null}, 403);
    await decide(own.id, 'approve', manager, {reason: null}, 403);
    const fresh = await expect(`/transfers/${own.id}`, as(accountantA));
    assert.equal(fresh.status, 'pending_approval');
    assert.equal(operationsOf(own.id), '0', 'refused decisions create no cash documents');
    const queue = await expect('/transfers/approvals', as(accountantA));
    assert.equal(queue.items.find(x => x.transfer.id === own.id)?.canDecide, false, 'the author sees no decision for an own transfer');
    const other = await expect('/transfers/approvals', as(accountantB));
    assert.equal(other.items.find(x => x.transfer.id === own.id)?.canDecide, true, 'an independent accountant may decide');
    const auditorQueue = await expect('/transfers/approvals', as(auditor));
    assert.ok(auditorQueue.items.every(x => x.canDecide === false), 'the auditor reviews but never decides');
  });

  await test('Independent approval posts atomically; a retried approval is idempotent and the decision is final', async () => {
    const pending = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '200.00'})}, 201);
    const [beforeA, beforeB] = [Number(await balance(boxA)), Number(await balance(boxB))];
    const posted = await decide(pending.id, 'approve', accountantB, {reason: 'Проверено (синт.)'});
    assert.equal(posted.status, 'posted');
    assert.ok(posted.sourceOperationId && posted.targetOperationId);
    assert.equal(operationsOf(pending.id), '2', 'one expense and one income');
    assert.equal(Number(await balance(boxA)), beforeA - 200);
    assert.equal(Number(await balance(boxB)), beforeB + 200);
    const again = await decide(pending.id, 'approve', accountantB);
    assert.equal(again.status, 'posted');
    assert.equal(Number(await balance(boxA)), beforeA - 200, 'retry does not post twice');
    await decide(pending.id, 'reject', accountantC, {reason: 'Поздно (синт.)'}, 409);
    await decide(pending.id, 'approve', accountantC, {reason: null}, 409);
    const history = await expect(`/transfers/${pending.id}/history`, as(accountantA));
    assert.deepEqual(history.decisions.map(d => d.action), ['submitted', 'approved']);
    assert.equal(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" = 'cash_transfer_approved' AND "EntityId" = '${pending.id}'`), '1');
  });

  await test('Rejection requires a reason, keeps balances and cannot be approved afterwards', async () => {
    const pending = await expect('/transfers', {method: 'POST', ...as(accountantA), body: transfer({amount: '120.00'})}, 201);
    const [beforeA, beforeB] = [await balance(boxA), await balance(boxB)];
    await decide(pending.id, 'reject', accountantB, {reason: '   '}, 400);
    await decide(pending.id, 'reject', accountantB, {reason: 'x'.repeat(501)}, 400);
    const rejected = await decide(pending.id, 'reject', accountantB, {reason: 'Нет основания (синт.)'});
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.rejectionReason, 'Нет основания (синт.)');
    assert.equal((await decide(pending.id, 'reject', accountantB, {reason: 'Нет основания (синт.)'})).status, 'rejected', 'identical retry is idempotent');
    await decide(pending.id, 'approve', accountantC, {reason: null}, 409);
    assert.equal(await balance(boxA), beforeA);
    assert.equal(await balance(boxB), beforeB);
    assert.equal(operationsOf(pending.id), '0');
    assert.equal(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" = 'cash_transfer_rejected' AND "EntityId" = '${pending.id}'`), '1');
  });

  await test('Concurrent approvals by two approvers post the transfer exactly once', async () => {
    const pending = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '130.00'})}, 201);
    const before = Number(await balance(boxA));
    const responses = await Promise.all([accountantB, accountantC].map(user => request(`/transfers/${pending.id}/approve`, {method: 'POST', auth: user.token, body: {reason: null}})));
    const statuses = responses.map(r => r.status).sort();
    assert.deepEqual(statuses, [200, 409], `statuses ${statuses}`);
    assert.equal(Number(await balance(boxA)), before - 130, 'debited once');
    assert.equal(operationsOf(pending.id), '2', 'exactly one expense and one income');
    assert.equal(sql(`SELECT count(*) FROM "TransferDecisions" WHERE "TransferId" = ${Number(pending.id)} AND "Action" = 'approved'`), '1');
  });

  await test('The database refuses a decision by the author even past the API', async () => {
    const pending = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '140.00'})}, 201);
    const result = sql(`UPDATE "Transfers" SET "Status" = 'rejected', "DecidedBy" = "CreatedBy", "DecidedAt" = now(), "RejectionReason" = 'x' WHERE "Id" = ${Number(pending.id)}`, true);
    assert.notEqual(result.status, 0, 'CK_Transfers_IndependentDecision rejects DecidedBy = CreatedBy');
    await decide(pending.id, 'reject', accountantB, {reason: 'Очистка (синт.)'});
  });

  await test('Financial periods: close, overlap, independent reopening with reason and RBAC', async () => {
    await expect('/financial-periods', as(cashier), 403);
    await expect('/financial-periods', as(manager));
    await expect('/financial-periods/close', {method: 'POST', ...as(manager), body: {branchId: 1, kind: 'day', startDate: date, endDate: date, note: null}}, 403);
    await expect('/financial-periods/close', {method: 'POST', ...as(accountantA), body: {branchId: 1, kind: 'week', startDate: date, endDate: date, note: null}}, 400);
    await expect('/financial-periods/close', {method: 'POST', ...as(accountantA), body: {branchId: 1, kind: 'custom', startDate: date, endDate: '2000-01-01', note: null}}, 400);

    const waiting = await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '110.00'})}, 201);
    const period = await expect('/financial-periods/close', {method: 'POST', ...as(accountantA), body: {branchId: 1, kind: 'day', startDate: date, endDate: date, note: 'Закрытие дня (синт.)'}}, 201);
    assert.equal(period.status, 'closed');
    await expect('/financial-periods/close', {method: 'POST', ...as(accountantB), body: {branchId: 1, kind: 'custom', startDate: date, endDate: date, note: null}}, 409);

    const before = await balance(boxA);
    await expect('/transfers', {method: 'POST', ...as(cashier), body: transfer({amount: '5.00'})}, 409);
    await decide(waiting.id, 'approve', accountantB, {reason: null}, 409);
    assert.equal((await expect(`/transfers/${waiting.id}`, as(accountantA))).status, 'pending_approval', 'failed posting rolls the decision back');
    assert.equal(sql(`SELECT count(*) FROM "TransferDecisions" WHERE "TransferId" = ${Number(waiting.id)} AND "Action" LIKE 'approved%'`), '0');
    assert.equal(await balance(boxA), before);

    await expect(`/financial-periods/${period.id}/reopen`, {method: 'POST', ...as(accountantB), body: {reason: '  '}}, 400);
    await expect(`/financial-periods/${period.id}/reopen`, {method: 'POST', ...as(accountantA), body: {reason: 'Исправление (синт.)'}}, 403);
    await expect(`/financial-periods/${period.id}/reopen`, {method: 'POST', ...as(manager), body: {reason: 'Исправление (синт.)'}}, 403);
    const reopened = await expect(`/financial-periods/${period.id}/reopen`, {method: 'POST', ...as(accountantB), body: {reason: 'Исправление (синт.)'}});
    assert.equal(reopened.status, 'reopened');
    assert.equal(reopened.reopenReason, 'Исправление (синт.)');
    await expect(`/financial-periods/${period.id}/reopen`, {method: 'POST', ...as(accountantC), body: {reason: 'Повтор (синт.)'}}, 409);
    assert.equal((await decide(waiting.id, 'approve', accountantB)).status, 'posted', 'after reopening the transfer posts');
    assert.equal(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" IN ('financial_period_closed','financial_period_reopened')`), '2');
  });

  await test('Numbering: 20 concurrent postings get unique consecutive PKO numbers without gaps', async () => {
    const drafts = [];
    for (let i = 0; i < 20; i++) drafts.push(await expect('/operations', {method: 'POST', ...as(cashier), body: {cashboxId: boxB, date, type: 'income', amount: '1.00', description: 'Параллельная выручка (синт.)', categoryId: income, requestKey: key()}}, 201));
    const before = Number(sql(`SELECT COALESCE(max("LastNumber"), 0) FROM "Sequences" WHERE "CashboxId" = ${Number(boxB)} AND "Type" = 'income' AND "Year" = ${Number(date.slice(0, 4))}`));
    const statuses = [];
    // Проведение идёт в Serializable-транзакции с блокировкой кассы: из одновременных проведений в одну кассу фиксируется
    // одно, остальные получают 409 «повторите попытку» (F-027: сервер не повторяет запись сам), клиент повторяет запрос.
    for (let round = 0; round < 25 && drafts.some(d => !d.done); round++) {
      const pending = drafts.filter(d => !d.done);
      const responses = await Promise.all(pending.map(d => request(`/operations/${d.id}/post`, {method: 'POST', auth: cashier.token, body: {expectedVersion: d.version}})));
      for (const [i, r] of responses.entries()) { statuses.push(r.status); if (r.status === 200) pending[i].done = true; else if (process.env.DEBUG_NUMBERING) console.log(round, r.status, (await r.text()).slice(0, 200)); }
      assert.ok(responses.every(r => r.status === 200 || r.status === 409), 'only success or serialization conflict: ' + statuses.join(','));
      assert.ok(responses.some(r => r.status === 200), 'every round posts at least one document (no livelock)');
    }
    assert.ok(drafts.every(d => d.done), 'every draft is eventually posted by retrying 409');
    const numbers = sql(`SELECT "DocumentNumber" FROM "Operations" WHERE "Id" IN (${drafts.map(d => Number(d.id)).join(',')}) ORDER BY 1`).split(/\r?\n/).map(n => n.trim());
    assert.equal(new Set(numbers).size, 20, 'numbers are unique');
    const sequence = numbers.map(n => Number(n.match(/(\d+)$/)[1])).sort((a, b) => a - b);
    assert.deepEqual(sequence, Array.from({length: 20}, (_, i) => before + 1 + i), 'numbers continue the counter without gaps');
  });

  await test('Numbering reconciliation: PKO/RKO sequences of both cashboxes are consistent after transfers', async () => {
    const year = date.slice(0, 4);
    for (const box of [boxA, boxB]) {
      const report = await expect(`/reports/document-numbering?cashboxId=${box}&year=${year}`, as(accountantA));
      assert.equal(report.consistent, true, JSON.stringify(report.sequences.map(x => x.anomalies)));
      assert.deepEqual(report.sequences.map(x => x.kind), ['ПКО', 'РКО']);
      assert.ok(report.sequences.every(x => x.gaps === 0 && x.duplicates === 0));
    }
    await expect(`/reports/document-numbering?cashboxId=${boxA}&year=${year}`, as(auditor));
    await expect(`/reports/document-numbering?cashboxId=${boxA}&year=${year}`, as(cashier), 403);
    await expect(`/reports/document-numbering?cashboxId=${boxA}&year=1999`, as(accountantA), 400);
    assert.equal(sql(`SELECT count(*) FROM (SELECT "CashboxId", "Type", "DocumentNumber" FROM "Operations" WHERE "DocumentNumber" IS NOT NULL GROUP BY 1, 2, 3 HAVING count(*) > 1) d`), '0');
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 finance: ${results.length - failed}/${results.length} passed`);
}
