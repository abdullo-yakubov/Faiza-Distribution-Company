// V11 — уведомления GET /api/notifications на реальном PostgreSQL: состав по ролям и кассам, изоляция филиалов,
// независимость согласующего, безопасность текущего сотрудника, резервные копии только администратору.
// Синтетические данные; пересоздаёт схему public базы <имя>_test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startApi, today} from './support/v81-harness.mjs';

const api = await startApi({name: 'v11-notifications'});
const {expect, test, results, sql, request} = api;

try {
  await api.bootstrapAdmin();
  const date = today();
  const key = () => crypto.randomUUID();
  const as = user => ({auth: user.token});
  const currency = (await expect('/currencies'))[0];
  const boxA = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса А (уведомления)', currencyId: currency.id, branchId: 1}}, 201)).id;
  const boxB = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса Б (уведомления)', currencyId: currency.id, branchId: 1}}, 201)).id;
  const foreignBox = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 2 (уведомления)', currencyId: currency.id, branchId: 2}}, 201)).id;
  const cashier = await api.employee(['cashier'], [boxA, boxB]);
  const accountant = await api.employee(['accountant'], [boxA, boxB]);
  const authorAccountant = await api.employee(['accountant'], [boxA, boxB]);
  const foreignAccountant = await api.employee(['accountant'], [foreignBox]);
  const foreignCashier = await api.employee(['cashier'], [foreignBox]);
  const storekeeper = await api.employee(['storekeeper'], [boxA]);
  const list = (user, status = 200) => expect('/notifications', {...as(user), headers: {'X-Faiza-Background': '1'}}, status);
  const kinds = items => items.map(x => x.kind);
  const has = (items, id) => items.some(x => x.id === id);

  // Подготовка: смены, остаток 1000.00 в кассе А, порог согласования переводов 100.00.
  await expect('/categories', {method: 'POST', body: {name: 'Выручка уведомления', type: 'income', parentId: null}}, 204);
  const income = (await expect('/categories?type=income')).find(x => x.name === 'Выручка уведомления').id;
  for (const box of [boxA, boxB]) await expect('/shifts/open', {method: 'POST', ...as(cashier), body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
  const doc = await expect('/operations', {method: 'POST', ...as(cashier), body: {cashboxId: boxA, date, type: 'income', amount: '1000.00', description: 'Выручка (синт.)', categoryId: income, requestKey: key()}}, 201);
  await expect(`/operations/${doc.id}/post`, {method: 'POST', ...as(cashier), body: {expectedVersion: doc.version}});
  await expect('/settings/transfer-approval', {method: 'PUT', body: {threshold: '100.00'}});
  const pendingTransfer = await expect('/transfers', {method: 'POST', ...as(cashier), body: {sourceCashboxId: boxA, targetCashboxId: boxB, date, amount: '150.00', description: 'Перевод на согласование (синт.)', requestKey: key()}}, 201);
  assert.equal(pendingTransfer.status, 'pending_approval');
  const ownTransfer = await expect('/transfers', {method: 'POST', ...as(authorAccountant), body: {sourceCashboxId: boxA, targetCashboxId: boxB, date, amount: '120.00', description: 'Собственный перевод (синт.)', requestKey: key()}}, 201);
  await expect('/counterparties', {method: 'POST', body: {name: 'ООО «Должник уведомления»', kind: 'client'}}, 204);
  const party = (await expect('/counterparties')).find(x => x.name === 'ООО «Должник уведомления»').id;
  const settlement = await expect('/settlements', {method: 'POST', ...as(accountant), body: {counterpartyId: party, direction: 'receivable', basisType: 'order', basisReference: 'NOTIFY-1', totalAmount: '50.00', dueDate: date, branchId: 1, requestKey: key()}}, [200, 201]);
  sql(`UPDATE "Settlements" SET "DueDate" = '${date}'::date - 3 WHERE "Id" = ${Number(settlement.id)}`);

  await test('Response shape: stable string ids, known kinds and severities, link is a hash route, ids are unique', async () => {
    const items = await list(accountant);
    assert.ok(Array.isArray(items) && items.length > 0);
    for (const x of items) {
      assert.equal(typeof x.id, 'string');
      assert.ok(['urgent', 'warning', 'info'].includes(x.severity), x.severity);
      assert.ok(x.title && x.text && x.createdAt && x.kind);
      assert.match(x.link, /^#\//);
    }
    assert.equal(new Set(items.map(x => x.id)).size, items.length);
    const order = {urgent: 0, warning: 1, info: 2};
    assert.deepEqual(items.map(x => order[x.severity]), items.map(x => order[x.severity]).sort());
    await expect('/notifications', {auth: null}, 401);
  });

  await test('Approver sees a foreign transfer awaiting approval as urgent; the author never sees own document', async () => {
    const items = await list(accountant);
    const mine = items.find(x => x.id === `approval_pending:transfer-${pendingTransfer.id}`);
    assert.ok(mine, 'transfer of another author is listed');
    assert.equal(mine.severity, 'urgent');
    assert.ok(!has(await list(authorAccountant), `approval_pending:transfer-${ownTransfer.id}`), 'own transfer is hidden from its author');
    assert.ok(has(await list(authorAccountant), `approval_pending:transfer-${pendingTransfer.id}`));
    assert.ok(!has(await list(cashier), `approval_pending:transfer-${pendingTransfer.id}`), 'a cashier cannot approve and is not asked to');
    assert.ok(!kinds(await list(cashier)).includes('approval_pending'));
  });

  await test('An approver from another branch does not see foreign transfers or settlements', async () => {
    const items = await list(foreignAccountant);
    assert.ok(!has(items, `approval_pending:transfer-${pendingTransfer.id}`));
    assert.ok(!has(items, `overdue_settlement:${settlement.id}`), 'foreign branch settlement is hidden');
    assert.ok(!JSON.stringify(items).includes('NOTIFY-1'));
  });

  await test('Overdue settlement is visible to the accountant of the branch and not to a cashier', async () => {
    assert.ok(has(await list(accountant), `overdue_settlement:${settlement.id}`));
    assert.ok(!has(await list(cashier), `overdue_settlement:${settlement.id}`));
    assert.ok(!has(await list(foreignCashier), `overdue_settlement:${settlement.id}`));
  });

  await test('Open shift reminder appears only after 18:00 Dushanbe and only for the cashbox of the user', async () => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Dushanbe', hour: '2-digit', hourCycle: 'h23'}).format(new Date()));
    const own = kinds(await list(cashier)).includes('shift_open_late');
    assert.equal(own, hour >= 18, 'reminder follows the 18:00 rule');
    assert.ok(!kinds(await list(foreignCashier)).includes('shift_open_late'), 'a cashier of another branch is not reminded of foreign shifts');
    // Смена за прошедший день напоминает всегда.
    sql(`UPDATE "Shifts" SET "Date" = '${date}'::date - 1 WHERE "CashboxId" = ${Number(boxB)} AND "Status" = 'open'`);
    const late = (await list(cashier)).filter(x => x.kind === 'shift_open_late');
    assert.ok(late.length >= 1);
    assert.ok(!kinds(await list(foreignCashier)).includes('shift_open_late'));
  });

  await test('Failed logins are reported only to the affected employee as urgent security items', async () => {
    for (let i = 0; i < 2; i++) await request('/auth/login', {method: 'POST', auth: null, body: {login: cashier.login, password: 'Wrong-' + key()}});
    const items = await list(cashier);
    const failed = items.find(x => x.kind === 'security_failed_logins');
    assert.ok(failed, 'the owner sees failed sign-ins');
    assert.equal(failed.severity, 'urgent');
    assert.ok(!kinds(await list(accountant)).includes('security_failed_logins'), 'other employees do not see them');
    assert.ok(!kinds(await list(foreignCashier)).includes('security_failed_logins'));
    const again = (await list(cashier)).find(x => x.kind === 'security_failed_logins');
    assert.equal(again.id, failed.id, 'id is stable between polls');
  });

  await test('Backup problem is shown to the administrator only', async () => {
    assert.ok(kinds(await list({token: api.state.token})).includes('backup_problem'));
    for (const user of [accountant, cashier, storekeeper]) assert.ok(!kinds(await list(user)).includes('backup_problem'));
  });

  await test('An ERP-only employee gets a list without cash items instead of 403', async () => {
    const items = await list(storekeeper);
    for (const kind of ['approval_pending', 'overdue_settlement', 'shift_difference_pending', 'backup_problem']) assert.ok(!kinds(items).includes(kind), kind);
  });

  await test('Closed shift with a difference awaits review: reviewer sees it, the closer does not', async () => {
    sql(`UPDATE "Shifts" SET "Date" = '${date}'::date WHERE "CashboxId" = ${Number(boxB)} AND "Status" = 'open'`);
    const open = await expect(`/shifts?cashboxId=${boxB}`, as(cashier));
    const shift = open.find(s => s.status === 'open');
    await expect(`/shifts/${shift.id}/close`, {method: 'POST', ...as(cashier), body: {closingBalance: '1.00', note: 'Расхождение (синт.)'}}, [200, 201]);
    const id = `shift_difference_pending:${shift.id}`;
    assert.ok(has(await list(accountant), id));
    assert.ok(!has(await list(cashier), id), 'the employee who closed the shift cannot review it');
    assert.ok(!has(await list(foreignAccountant), id));
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 notifications: ${results.length - failed}/${results.length} passed`);
  if (failed) process.exitCode = 1;
}
