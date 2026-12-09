// V11 — регрессия несанкционированного доступа и IDOR на реальном PostgreSQL. Сотрудник другого филиала, роли без права
// и анонимный клиент подставляют чужие идентификаторы в маршруты кассы, смен, переводов, задолженностей, отчётов, аудита,
// CRM и администрирования. Ожидается 401/403/404 без утечки данных и без изменения строк в базе. Проверки идут напрямую
// в API, без интерфейса: сервер обязан защищать данные независимо от ограничений фронтенда.
// Синтетические данные; пересоздаёт схему public базы <имя>_test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startApi, today} from './support/v81-harness.mjs';

// Лимит выпуска секретов занижен, чтобы проверить, что он не блокирует список и отзыв клиентов.
const api = await startApi({name: 'v11-isolation', extra: {RateLimits__credentials: '20'}});
const {expect, test, results, sql, request} = api;
const denied = [403, 404];

try {
  await api.bootstrapAdmin();
  const date = today();
  const key = () => crypto.randomUUID();
  const as = user => ({auth: user.token});
  const currency = (await expect('/currencies'))[0];
  const box = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 1 (IDOR)', currencyId: currency.id, branchId: 1}}, 201)).id;
  const second = (await expect('/cashboxes', {method: 'POST', body: {name: 'Вторая касса филиала 1 (IDOR)', currencyId: currency.id, branchId: 1}}, 201)).id;
  const foreignBox = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 2 (IDOR)', currencyId: currency.id, branchId: 2}}, 201)).id;
  const cashier = await api.employee(['cashier'], [box, second]);
  const accountant = await api.employee(['accountant'], [box, second]);
  const outsider = await api.employee(['accountant'], [foreignBox]);
  const outsiderCashier = await api.employee(['cashier'], [foreignBox]);
  const outsiderAuditor = await api.employee(['auditor'], [foreignBox]);
  const outsiderManager = await api.employee(['manager'], [foreignBox]);
  const manager = await api.employee(['manager'], [box]);
  const storekeeper = await api.employee(['storekeeper'], [box]);

  await expect('/categories', {method: 'POST', body: {name: 'Выручка IDOR', type: 'income', parentId: null}}, 204);
  const income = (await expect('/categories?type=income')).find(x => x.name === 'Выручка IDOR').id;
  await expect('/counterparties', {method: 'POST', body: {name: 'ООО «Клиент IDOR»', kind: 'client'}}, 204);
  const party = (await expect('/counterparties')).find(x => x.name === 'ООО «Клиент IDOR»').id;

  const shift = await expect('/shifts/open', {method: 'POST', ...as(cashier), body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
  await expect('/shifts/open', {method: 'POST', ...as(cashier), body: {cashboxId: second, date, openingBalance: '0.00'}}, 201);
  const posted = await expect('/operations', {method: 'POST', ...as(cashier), body: {cashboxId: box, date, type: 'income', amount: '500.00', description: 'Выручка (синт.)', categoryId: income, requestKey: key()}}, 201);
  await expect(`/operations/${posted.id}/post`, {method: 'POST', ...as(cashier), body: {expectedVersion: posted.version}});
  const draft = await expect('/operations', {method: 'POST', ...as(cashier), body: {cashboxId: box, date, type: 'income', amount: '7.00', description: 'Черновик (синт.)', categoryId: income, requestKey: key()}}, 201);
  const transfer = await expect('/transfers', {method: 'POST', ...as(cashier), body: {sourceCashboxId: box, targetCashboxId: second, date, amount: '10.00', description: 'Подкрепление (синт.)', requestKey: key()}}, 201);
  const settlement = await expect('/settlements', {method: 'POST', ...as(accountant), body: {counterpartyId: party, direction: 'receivable', basisType: 'order', basisReference: 'IDOR-1', totalAmount: '50.00', dueDate: date, branchId: 1, requestKey: key()}}, [200, 201]);

  const snapshot = () => sql(`SELECT (SELECT md5(string_agg(row_to_json(o)::text, '' ORDER BY "Id")) FROM "Operations" o) || (SELECT md5(string_agg(row_to_json(s)::text, '' ORDER BY "Id")) FROM "Settlements" s) || (SELECT md5(string_agg(row_to_json(t)::text, '' ORDER BY "Id")) FROM "Transfers" t) || (SELECT md5(string_agg(row_to_json(h)::text, '' ORDER BY "Id")) FROM "Shifts" h)`);

  await test('Anonymous requests to identifier routes are 401 and never return data', async () => {
    const routes = [`/operations/${posted.id}`, `/operations/${posted.id}/history`, `/operations/${posted.id}/document.pdf`, `/cashboxes/${box}/balance`,
      `/transfers/${transfer.id}`, `/settlements/${settlement.id}/history`, `/reports/document-numbering?cashboxId=${box}&year=${date.slice(0, 4)}`,
      '/integration-clients', '/audit', '/users', '/backups'];
    for (const path of routes) {
      const response = await request(path, {auth: null});
      assert.equal(response.status, 401, path);
      assert.ok(!(await response.text()).includes('500.00'), path);
    }
    assert.equal((await request(`/operations/${draft.id}/post`, {method: 'POST', auth: null, body: {expectedVersion: draft.version}})).status, 401);
  });

  await test('IDOR: an accountant of another branch cannot read cash documents, balances or numbering of this branch', async () => {
    for (const path of [`/operations/${posted.id}`, `/operations/${posted.id}/history`, `/operations/${posted.id}/document.pdf`, `/operations/${draft.id}`,
      `/cashboxes/${box}/balance`, `/cashboxes/${box}/opening`, `/transfers/${transfer.id}`, `/transfers/${transfer.id}/history`,
      `/settlements/${settlement.id}/history`, `/reports/document-numbering?cashboxId=${box}&year=${date.slice(0, 4)}`]) {
      const response = await request(path, as(outsider));
      assert.ok(denied.includes(response.status), `${path}: ${response.status}`);
      assert.ok(!(await response.text()).includes('Выручка (синт.)'), path);
    }
    const list = await request(`/operations?cashboxId=${box}`, as(outsider));
    assert.ok([400, 403, 404].includes(list.status) && !(await list.text()).includes('Выручка (синт.)'), 'foreign cashbox filter: ' + list.status);
    const own = await expect(`/operations?cashboxId=${foreignBox}`, as(outsider));
    assert.ok(!JSON.stringify(own).includes('Выручка (синт.)'), 'own journal must not leak other branches');
    const debts = await expect('/settlements', as(outsider));
    assert.ok(!JSON.stringify(debts).includes('IDOR-1'), 'settlement list must not leak another branch');
  });

  await test('IDOR: another branch cannot change, post, submit, reverse or delete documents; rows stay unchanged', async () => {
    const before = snapshot();
    const attempts = [
      ['PATCH', `/operations/${draft.id}`, {amount: '9999.00', expectedVersion: draft.version}],
      ['POST', `/operations/${draft.id}/post`, {expectedVersion: draft.version}],
      ['POST', `/operations/${draft.id}/submit`, {expectedVersion: draft.version}],
      ['POST', `/operations/${posted.id}/reversals`, {reason: 'Попытка IDOR', requestKey: key()}],
      ['DELETE', `/operations/${draft.id}`, undefined],
      ['POST', `/shifts/${shift.id}/close`, {closingBalance: '0.00', note: 'IDOR'}],
      ['POST', `/transfers/${transfer.id}/approve`, {reason: null}],
      ['POST', `/settlements/${settlement.id}/cancel`, {reason: 'Попытка IDOR'}],
      ['PUT', `/settlements/${settlement.id}/responsible`, {responsibleId: outsider.id}],
      ['PUT', `/cashboxes/${box}/opening`, {date, amount: '1.00'}],
    ];
    for (const user of [outsider, outsiderCashier, outsiderManager]) for (const [method, path, body] of attempts) {
      const response = await request(path, {method, auth: user.token, body});
      assert.ok([400, 403, 404, 409].includes(response.status) && response.status !== 200, `${user.login} ${method} ${path}: ${response.status}`);
    }
    assert.equal(snapshot(), before, 'no row of operations, settlements, transfers or shifts may change');
    assert.equal(sql(`SELECT "Status" FROM "Operations" WHERE "Id" = ${Number(draft.id)}`), 'draft');
  });

  await test('IDOR: creating documents in a foreign cashbox is refused for every role of another branch', async () => {
    const before = sql('SELECT count(*) FROM "Operations"');
    for (const user of [outsider, outsiderCashier]) {
      const body = {cashboxId: box, date, type: 'income', amount: '1.00', description: 'Чужая касса', categoryId: income, requestKey: key()};
      assert.ok(denied.includes((await request('/operations', {method: 'POST', auth: user.token, body})).status));
      const move = {sourceCashboxId: box, targetCashboxId: foreignBox, date, amount: '1.00', description: 'Вывод из чужой кассы', requestKey: key()};
      assert.ok([400, 403, 404].includes((await request('/transfers', {method: 'POST', auth: user.token, body: move})).status));
      assert.ok(denied.includes((await request('/shifts/open', {method: 'POST', auth: user.token, body: {cashboxId: box, date, openingBalance: '0.00'}})).status));
    }
    assert.equal(sql('SELECT count(*) FROM "Operations"'), before);
  });

  await test('Audit journal of another branch is hidden from an auditor of a different branch', async () => {
    const own = await expect(`/audit?entity=operation&entityId=${posted.id}`, as(accountant));
    assert.ok(own.items.length > 0, 'the owning branch sees its document history');
    const foreign = await expect(`/audit?entity=operation&entityId=${posted.id}`, as(outsiderAuditor));
    assert.equal(foreign.items.length, 0);
    const byBox = await expect(`/audit?cashboxId=${box}`, as(outsiderAuditor), [200, 403]);
    assert.ok(!byBox?.items?.length, 'cashbox filter must not reveal another branch');
  });

  await test('CRM: interactions of another branch cannot be read through the client card or completed by id', async () => {
    await expect(`/distribution/partners/${party}`, {method: 'PUT', ...as(manager), body: {isCustomer: true, isSupplier: false, isManufacturer: false, paymentTermsDays: 7, creditLimit: null, status: 'active', note: null}});
    const nextDate = new Date(date + 'T00:00:00Z'); nextDate.setUTCDate(nextDate.getUTCDate() + 1);
    const body = {date, channel: 'call', subject: 'Звонок филиала 1 (IDOR)', result: 'Обсудили отгрузку', nextActionDate: nextDate.toISOString().slice(0, 10), nextAction: 'Перезвонить', requestKey: key()};
    const mine = await expect(`/distribution/partners/${party}/interactions`, {method: 'POST', ...as(manager), body}, 201);
    const seen = await expect(`/distribution/partners/${party}/interactions`, as(outsiderManager));
    assert.ok(!seen.some(x => x.id === mine.id) && !JSON.stringify(seen).includes('IDOR'));
    await expect(`/distribution/interactions/${mine.id}/done`, {method: 'POST', ...as(outsiderManager)}, 404);
    assert.equal(sql(`SELECT count(*) FROM "DistPartnerInteractions" WHERE "Id" = ${Number(mine.id)} AND "NextActionDoneAt" IS NULL`), '1');
    await expect(`/distribution/partners/${party}/interactions`, as(storekeeper), 403);
  });

  await test('Administration routes are refused to non-admin roles regardless of the interface', async () => {
    const target = accountant.id;
    const attempts = [['GET', '/integration-clients'], ['POST', '/integration-clients', {name: 'X', system: 'x', serviceUserId: target, scopes: ['payments:read'], rateLimitPerMinute: 10}],
      ['POST', '/integration-clients/1/rotate', {windowHours: 1}], ['POST', '/integration-clients/1/deactivate'], ['GET', '/users'],
      ['PATCH', `/users/${target}`, {active: false}], ['POST', `/users/${target}/password-reset`, {}], ['POST', `/users/${target}/two-factor-reset`, {}],
      ['GET', `/users/${target}/sessions`], ['DELETE', `/users/${target}/sessions`], ['POST', '/access', {userId: outsider.id, cashboxId: box}], ['GET', '/backups']];
    for (const user of [accountant, cashier, manager, outsiderAuditor, storekeeper]) for (const [method, path, body] of attempts) {
      const status = (await request(path, {method, auth: user.token, body})).status;
      assert.equal(status, 403, `${user.login} ${method} ${path}: ${status}`);
    }
    assert.equal(sql(`SELECT count(*) FROM "CashAccess" WHERE "UserId" = '${outsider.id}' AND "CashboxId" = ${Number(box)}`), '0');
  });

  await test('Integration clients: secret is returned once, never listed, and the client cannot reach another scope', async () => {
    const service = await api.employee(['accountant'], [box]);
    const created = await expect('/integration-clients', {method: 'POST', body: {name: 'Учёт IDOR', system: 'idor', serviceUserId: service.id, scopes: ['payments:read'], rateLimitPerMinute: 100}}, 201);
    assert.match(created.secret, /^\S{32,}$/);
    const list = JSON.stringify(await expect('/integration-clients'));
    assert.ok(!list.includes(created.secret) && !/hash/i.test(list), 'list must not contain the secret or its hash');
    const header = {Authorization: `Integration ${created.client.clientId}.${created.secret}`};
    assert.equal((await request('/integration/v1/payments', {auth: null, headers: header})).status, 200);
    assert.equal((await request('/integration/v1/settlements', {method: 'POST', auth: null, headers: header, body: {externalId: 'S-IDOR'}})).status, 403);
    assert.equal((await request('/operations', {auth: null, headers: header})).status, 401, 'integration credentials are valid only on the Integration API');
    const forged = {Authorization: `Integration ${created.client.clientId}.${'A'.repeat(created.secret.length)}`};
    assert.equal((await request('/integration/v1/payments', {auth: null, headers: forged})).status, 401);
    await expect(`/integration-clients/${created.client.id}/deactivate`, {method: 'POST'});
    assert.equal((await request('/integration/v1/payments', {auth: null, headers: header})).status, 401, 'revoked client is refused');
  });
  await test('Rate limit applies only to issuing secrets: listing and revocation stay available (regression)', async () => {
    const service = await api.employee(['accountant'], [box]);
    // Лимит выпуска — 20 в минуту на адрес; запросы, отклонённые авторизацией, тоже учитываются (защита от перебора).
    const created = await expect('/integration-clients', {method: 'POST', body: {name: 'Лимит', system: 'limit', serviceUserId: service.id, scopes: ['contract:read'], rateLimitPerMinute: 10}}, 201);
    const id = created.client.id;
    let limited = false;
    for (let i = 0; i < 25 && !limited; i++) {
      const status = (await request(`/integration-clients/${id}/rotate`, {method: 'POST', body: {windowHours: 1}})).status;
      if (status === 429) limited = true;
      else { assert.equal(status, 200); await expect(`/integration-clients/${id}/finish-rotation`, {method: 'POST'}); }
    }
    assert.ok(limited, 'issuing secrets is rate limited');
    for (let i = 0; i < 15; i++) await expect('/integration-clients');
    await expect(`/integration-clients/${id}/finish-rotation`, {method: 'POST'}, 409);
    await expect(`/integration-clients/${id}/deactivate`, {method: 'POST'});
  });


} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 isolation: ${results.length - failed}/${results.length} passed`);
}
