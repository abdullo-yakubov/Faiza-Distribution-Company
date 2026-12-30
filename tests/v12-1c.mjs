// V12 — обмен с 1С (пакет 2): имитатор 1С против Integration API 1.2, подтверждения и сверка по кассам и дням.
// Синтетические данные; пересоздаёт схему public базы <имя>_test (как остальные API-наборы — запускать по одному).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {startApi, today} from './support/v81-harness.mjs';
import {testBase} from './support/environment.mjs';
import {pull, retryRejected, report, loadStore, saveStore, toCents, fromCents} from '../scripts/simulate-1c.mjs';

const api = await startApi({name: 'v121c', extra: {RateLimits__integration: '1000', RateLimits__session: '1000'}});
const {expect, test, results, sql, request} = api;
const as = user => ({auth: user.token});
const key = () => crypto.randomUUID();
const date = today();

try {
  await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const cashbox = (name, branchId = 1) => expect('/cashboxes', {method: 'POST', body: {name, currencyId: currency.id, branchId}}, 201);
  const main = await cashbox('Касса 1С основная');
  const second = await cashbox('Касса 1С вторая');
  const unmapped = await cashbox('Касса 1С без соответствия');
  const hidden = await cashbox('Касса 1С скрытая');
  const foreign = await cashbox('Касса 1С другого филиала', 2);
  const visible = [main, second, unmapped];
  const service = await api.employee(['accountant'], visible.map(b => b.id));
  const accountant = await api.employee(['accountant'], visible.map(b => b.id));
  const wide = await api.employee(['accountant'], [main.id, hidden.id]);
  const outsider = await api.employee(['accountant'], [foreign.id]);
  const cashier = await api.employee(['cashier'], [main.id]);

  async function category(name, type) {
    await expect('/categories', {method: 'POST', body: {name, type, parentId: null}}, 204);
    return (await expect(`/categories?type=${type}`)).find(c => c.name === name).id;
  }
  const incomeName = 'Выручка 1С-теста', expenseName = 'Аренда 1С-теста';
  const incomeCategory = await category(incomeName, 'income');
  const expenseCategory = await category(expenseName, 'expense');

  const createClient = (system, scopes = ['contract:read', 'counterparties:write', 'events:read', 'acknowledgements:write']) =>
    expect('/integration-clients', {method: 'POST', body: {name: `1С ${system}`, system, serviceUserId: service.id, scopes, rateLimitPerMinute: 1000}}, 201);
  const oneC = await createClient('onec');
  const header = created => ({auth: null, headers: {Authorization: `Integration ${created.client.clientId}.${created.secret}`}});

  const mapping = {
    system: 'onec',
    cashboxes: {[main.code]: {cashbox: 'Основная касса'}, [second.code]: {cashbox: 'Касса склада'}},
    categories: {income: {[incomeName]: {article: 'Выручка'}}, expense: {[expenseName]: {article: 'Аренда'}}},
    reversalAction: 'reverse_document'
  };
  const storePath = '.runtime/v121c-onec-store.json';
  fs.rmSync(storePath, {force: true});
  const options = (extra = {}) => ({baseUrl: testBase, clientId: oneC.client.clientId, secret: oneC.secret, storePath, mapping, ...extra});
  const acknowledge = (eventId, body, credentials = oneC) =>
    request(`/integration/v1/events/${eventId}/acknowledgement`, {method: 'POST', ...header(credentials), body});
  const eventsOf = boxId => sql(`SELECT "EventId" FROM "IntegrationEvents" WHERE "CashboxId"=${boxId} ORDER BY "Id"`).split(/\r?\n/).filter(Boolean);

  const partyBody = {system: 'onec', externalId: 'K-001', name: 'ООО «Покупатель 1С»', kind: 'client', taxCode: '010101010'};
  const partyId = (await expect('/integration/v1/counterparties', {method: 'POST', ...header(oneC), body: partyBody}, 201)).entityId;

  for (const box of [main, second, unmapped]) await expect('/shifts/open', {method: 'POST', ...as(accountant), body: {cashboxId: box.id, date, openingBalance: '0.00'}}, 201);
  await expect('/shifts/open', {method: 'POST', ...as(wide), body: {cashboxId: hidden.id, date, openingBalance: '0.00'}}, 201);
  await expect('/shifts/open', {method: 'POST', ...as(outsider), body: {cashboxId: foreign.id, date, openingBalance: '0.00'}}, 201);

  const draft = (box, type, amount, user = accountant, counterpartyId = null) => expect('/operations', {method: 'POST', ...as(user), body:
    {cashboxId: box.id, date, type, amount, description: 'Синтетическая операция 1С', categoryId: type === 'income' ? incomeCategory : expenseCategory, counterpartyId, requestKey: key()}}, 201);
  const post = (doc, user = accountant) => expect(`/operations/${doc.id}/post`, {method: 'POST', ...as(user), body: {expectedVersion: doc.version}});
  const posted = async (...args) => { const doc = await draft(...args); await post(doc, args[3] ?? accountant); return doc; };

  const income = await posted(main, 'income', '1000.10', accountant, partyId);
  const late = await draft(main, 'income', '7.77');
  await posted(main, 'expense', '100.20');
  await posted(foreign, 'income', '5.00', outsider);

  await test('Lost acknowledgement: the document exists once and the repeat acknowledges the same number', async () => {
    await assert.rejects(pull(options({failure: {failAck: 'response'}})), /потерян/);
    const before = loadStore(storePath);
    assert.equal(before.cursor, 0);
    assert.equal(before.documents.length, 1);
    const summary = await pull(options());
    assert.equal(summary.replayed, 1);
    const after = loadStore(storePath);
    assert.equal(after.documents.length, 2);
    assert.equal(after.documents[0].number, before.documents[0].number);
    assert.equal(after.documents[0].kind, 'pko');
    assert.equal(after.documents[1].kind, 'rko');
  });

  await test('Repeated pull and a full re-read from cursor 0 create nothing new', async () => {
    assert.equal((await pull(options())).processed, 0);
    const store = loadStore(storePath), count = store.documents.length;
    store.cursor = 0;
    saveStore(storePath, store);
    const summary = await pull(options());
    assert.equal(summary.created, 0);
    assert.equal(summary.replayed, 2);
    assert.equal(loadStore(storePath).documents.length, count);
  });

  await test('A late-posted draft arrives; a crash before saving the cursor does not duplicate it', async () => {
    await post(late);
    const cursor = loadStore(storePath).cursor;
    await assert.rejects(pull(options({failure: {crashBeforeCursorSave: true}})), /до сохранения курсора/);
    assert.equal(loadStore(storePath).cursor, cursor);
    assert.equal(loadStore(storePath).documents.length, 3);
    const summary = await pull(options());
    assert.equal(summary.created, 0);
    assert.equal(summary.replayed, 1);
    assert.ok(loadStore(storePath).cursor > cursor);
  });

  await test('Network failure keeps the cursor', async () => {
    const cursor = loadStore(storePath).cursor;
    await assert.rejects(pull(options({fetchImpl: async () => { throw new Error('offline'); }})), e => e.fatal === false);
    assert.equal(loadStore(storePath).cursor, cursor);
  });

  await test('Reversal creates the opposite order with a reference to the original', async () => {
    // Сторно забирает 1000.10, а в кассе 907.67: без пополнения верно сработает запрет отрицательного остатка.
    await posted(main, 'income', '200.00');
    await pull(options());
    const reversal = await expect(`/operations/${income.id}/reversals`, {method: 'POST', ...as(accountant), body: {reason: 'Ошибка суммы', date}}, 201);
    await post(reversal);
    assert.equal((await pull(options())).created, 1);
    const document = loadStore(storePath).documents.at(-1);
    assert.equal(document.kind, 'rko');
    assert.equal(document.amount, '1000.10');
    assert.ok(document.reversalOfNumber);
    assert.equal(loadStore(storePath).documents[0].documentNumber, document.reversalOfNumber);
  });

  await test('Both sides of a transfer in different pages make one movement with one number', async () => {
    await posted(main, 'income', '500.00');
    await pull(options());
    const count = loadStore(storePath).documents.length;
    await expect('/transfers', {method: 'POST', ...as(accountant), body: {sourceCashboxId: main.id, targetCashboxId: second.id, date, amount: '40.05', description: 'Перевод 1С', requestKey: key()}}, 201);
    const summary = await pull(options({limit: 1}));
    assert.equal(summary.processed, 2);
    assert.equal(summary.created, 1);
    const store = loadStore(storePath);
    assert.equal(store.documents.length, count + 1);
    const movement = store.documents.at(-1);
    assert.equal(movement.kind, 'transfer');
    assert.deepEqual([movement.from, movement.to], [main.code, second.code]);
    assert.equal(movement.eventIds.length, 2);
    for (const eventId of movement.eventIds) assert.equal(store.events[eventId].number, movement.number);
    assert.equal(sql(`SELECT count(*) FROM "IntegrationAcknowledgements" WHERE "System"='onec' AND "ExternalNumber"='${movement.number}'`), '2');
  });

  await test('Missing mapping is rejected with a reason, other documents go through, retry accepts', async () => {
    await posted(unmapped, 'income', '12.00');
    await posted(main, 'income', '13.00');
    const summary = await pull(options());
    assert.deepEqual([summary.rejected, summary.created], [1, 1]);
    const [rejected] = report(storePath).rejected;
    assert.match(rejected.error, new RegExp(unmapped.code));
    const documents = await expect('/exchange/documents?system=onec&status=rejected', as(accountant));
    assert.equal(documents.total, 1);
    assert.equal(documents.items[0].error, rejected.error);
    assert.equal((await expect('/exchange/summary?system=onec', as(accountant))).state, 'errors');
    mapping.cashboxes[unmapped.code] = {cashbox: 'Касса офиса'};
    const retried = await retryRejected(options());
    assert.deepEqual([retried.created, retried.rejected], [1, 0]);
    assert.equal(report(storePath).rejected.length, 0);
    assert.equal((await expect('/exchange/documents?system=onec&status=rejected', as(accountant))).total, 0);
  });

  await test('Acknowledgement: the same data replays, an accepted event cannot become something else', async () => {
    const [eventId, row] = Object.entries(loadStore(storePath).events).find(([, r]) => r.status === 'accepted');
    const same = {system: 'onec', status: 'accepted', externalNumber: row.number, error: null};
    const again = await acknowledge(eventId, same);
    assert.equal(again.status, 200);
    assert.equal((await again.json()).replayed, true);
    for (const body of [{...same, externalNumber: 'OTHER-1'}, {system: 'onec', status: 'rejected', externalNumber: null, error: 'Поздний отказ'}]) {
      const response = await acknowledge(eventId, body);
      assert.equal(response.status, 409);
      assert.equal((await response.json()).code, 'acknowledgement_conflict');
    }
  });

  await test('Foreign branch, foreign system and wrong scope are refused', async () => {
    const [foreignEvent] = eventsOf(foreign.id), [ownEvent] = eventsOf(main.id);
    assert.ok(foreignEvent && ownEvent);
    assert.equal((await request(`/integration/v1/events/${foreignEvent}`, header(oneC))).status, 404);
    assert.equal((await acknowledge(foreignEvent, {system: 'onec', status: 'accepted', externalNumber: 'X-1', error: null})).status, 404);
    const otherSystem = await acknowledge(ownEvent, {system: 'other', status: 'accepted', externalNumber: 'X-1', error: null});
    assert.equal(otherSystem.status, 403);
    assert.equal((await otherSystem.json()).code, 'integration_system');
    const reader = await createClient('onec', ['events:read']);
    const noScope = await acknowledge(ownEvent, {system: 'onec', status: 'accepted', externalNumber: 'X-1', error: null}, reader);
    assert.equal(noScope.status, 403);
    assert.equal((await noScope.json()).code, 'integration_scope');
    const blind = await createClient('onec', ['contract:read']);
    await assert.rejects(pull(options({clientId: blind.client.clientId, secret: blind.secret})), e => e.fatal && e.status === 403);
  });

  await test('A counterparty renamed with PUT stays linked; old data afterwards conflicts', async () => {
    const renamed = {...partyBody, name: 'ООО «Покупатель 1С» (новое имя)'};
    const {externalId, ...body} = renamed;
    const updated = await expect(`/integration/v1/counterparties/${externalId}`, {method: 'PUT', ...header(oneC), body});
    assert.equal(updated.entityId, partyId);
    assert.equal(updated.updated, true);
    assert.equal(sql(`SELECT "Name" FROM "Counterparties" WHERE "Id"=${partyId}`), renamed.name);
    assert.equal((await expect('/integration/v1/counterparties', {method: 'POST', ...header(oneC), body: renamed})).replayed, true);
    await expect('/integration/v1/counterparties', {method: 'POST', ...header(oneC), body: partyBody}, 409);
    const missing = await expect('/integration/v1/counterparties/NO-SUCH', {method: 'PUT', ...header(oneC), body}, 404);
    assert.equal(missing.code, 'integration_unknown_counterparty');
  });

  await test('Contract 1.1 / apiVersion 1.2 and every v1.1 event field are present', async () => {
    const contract = await expect('/integration/v1/contract', header(oneC));
    assert.deepEqual([contract.version, contract.apiVersion], ['1.1', '1.2']);
    const page = await expect('/integration/v1/events?after=0', header(oneC));
    for (const item of page.items) {
      for (const field of ['eventId', 'sequence', 'version', 'type', 'createdAt', 'publishedAt', 'payment']) assert.ok(field in item, field);
      for (const field of ['id', 'documentNumber', 'date', 'type', 'amount', 'cashboxId', 'counterpartyId', 'categoryId', 'isReversal', 'reversalOfId', 'transferId', 'postedAt'])
        assert.ok(field in item.payment, field);
    }
    const linked = page.items.find(x => x.payment.counterpartyId === partyId);
    assert.equal(linked.payment.counterparty.externalId, 'K-001');
    assert.equal(linked.payment.cashbox.code, main.code);
    const single = await expect(`/integration/v1/events/${linked.eventId}`, header(oneC));
    assert.equal((single.item ?? single).eventId, linked.eventId);
    assert.ok(!page.items.some(x => x.payment.cashboxId === foreign.id));
  });

  await test('Exchange screen data: accountant reads, cashier gets 403', async () => {
    const summary = await expect('/exchange/summary?system=onec', as(accountant));
    assert.equal(summary.rejected, 0);
    assert.equal(summary.waiting, 0);
    assert.ok(summary.accepted > 0);
    const documents = await expect('/exchange/documents?system=onec&status=accepted&pageSize=100', as(accountant));
    assert.equal(documents.total, summary.accepted);
    await expect('/exchange/summary?system=onec', as(cashier), 403);
    await expect('/exchange/documents?system=onec', as(cashier), 403);
  });

  await test('Acceptance: per cashbox and day the 1C count and sum equal the posted documents in FAIZA', async () => {
    await pull(options());
    const ids = visible.map(b => b.id).join(',');
    const expected = sql(`SELECT c."Code", o."Date", count(*), sum(o."Amount") FROM "Operations" o JOIN "Cashboxes" c ON c."Id"=o."CashboxId"
      WHERE o."Status"='posted' AND c."Id" IN (${ids}) GROUP BY 1,2 ORDER BY 1,2`).split(/\r?\n/).filter(Boolean)
      .map(line => { const [code, day, count, sum] = line.split('|'); return [code, day, Number(count), fromCents(toCents(sum))]; });
    const actual = report(storePath).rows.map(r => [r.cashbox, r.date, r.count, r.sum]);
    const order = (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]);
    assert.ok(expected.length >= 3);
    assert.deepEqual(actual.sort(order), expected.sort(order));
  });

  await test('cancel_original marks the original and acknowledges with its number', async () => {
    const client = await createClient('onecb');
    const store = '.runtime/v121c-onecb-store.json';
    fs.rmSync(store, {force: true});
    await pull(options({clientId: client.client.clientId, secret: client.secret, storePath: store,
      mapping: {...mapping, system: 'onecb', reversalAction: 'cancel_original'}}));
    const data = loadStore(store), cancelled = data.documents.filter(d => d.cancelled);
    assert.equal(cancelled.length, 1);
    assert.equal(cancelled[0].eventIds.length, 2);
    for (const eventId of cancelled[0].eventIds) assert.equal(data.events[eventId].number, cancelled[0].number);
    assert.equal(report(store).rejected.length, 0);
  });

  await test('A transfer with an inaccessible side is rejected with a reason', async () => {
    await expect('/transfers', {method: 'POST', ...as(wide), body: {sourceCashboxId: main.id, targetCashboxId: hidden.id, date, amount: '1.00', description: 'Перевод в скрытую кассу', requestKey: key()}}, 201);
    const count = loadStore(storePath).documents.length;
    const summary = await pull(options());
    assert.deepEqual([summary.rejected, summary.created], [1, 0]);
    assert.equal(loadStore(storePath).documents.length, count);
    assert.match(report(storePath).rejected[0].error, /вторая касса недоступна/);
  });

  await test('A revoked secret stops the exchange and keeps the cursor', async () => {
    const cursor = loadStore(storePath).cursor;
    await expect(`/integration-clients/${oneC.client.id}/deactivate`, {method: 'POST'});
    await assert.rejects(pull(options()), e => e.fatal && e.status === 401 && !e.message.includes(oneC.secret));
    assert.equal(loadStore(storePath).cursor, cursor);
  });
} finally {
  await api.stop();
  fs.writeFileSync('.runtime/v12-1c-results.json', JSON.stringify(results, null, 2));
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V12 1C: ${results.length - failed}/${results.length} passed`);
}
