// V1.2: понятные отказы проведения (B3) и сверка кассового ордера по QR-коду.
// Свой экземпляр API на <имя>_test; схема public пересоздаётся.
import {startApi, today} from './support/v81-harness.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

const api = await startApi({name: 'v12-ledger-messages'});
const {expect, request, test, results} = api;
const date = today();
const as = user => ({auth: user.token});
const CLOSED = 'Смена за дату документа закрыта. Укажите в черновике дату с открытой сменой и повторите проведение.';
const LIMIT = 'Превышен лимит остатка кассы. Сдайте излишек в банк или переведите в другую кассу, затем повторите проведение.';
const FUNDS = 'В кассе недостаточно средств. Уменьшите сумму или пополните кассу, затем повторите проведение.';

try {
  await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const box = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса сверки', currencyId: currency.id, branchId: 1, balanceLimit: '100.00'}}, 201)).id;
  const otherBox = (await expect('/cashboxes', {method: 'POST', body: {name: 'Чужая касса', currencyId: currency.id, branchId: 2}}, 201)).id;
  const accountant = await api.employee(['accountant'], [box]);
  const outsider = await api.employee(['accountant'], [otherBox]);
  const category = async (name, type) => {
    await expect('/categories', {method: 'POST', body: {name, type, parentId: null}}, 204);
    return (await expect('/categories?type=' + type)).find(x => x.name === name).id;
  };
  const categories = {income: await category('Приход V1.2', 'income'), expense: await category('Расход V1.2', 'expense')};
  const shift = await expect('/shifts/open', {method: 'POST', ...as(accountant), body: {cashboxId: box, date, openingBalance: '0.00'}}, 201);
  const draft = (type, amount) => expect('/operations', {method: 'POST', ...as(accountant),
    body: {cashboxId: box, date, type, amount, description: 'Сверка ' + amount, categoryId: categories[type], requestKey: crypto.randomUUID()}}, 201);
  const post = (doc, status = 200) => expect(`/operations/${doc.id}/post`, {method: 'POST', ...as(accountant), body: {expectedVersion: doc.version}}, status);
  const verification = (id, user = accountant, status = 200) => expect(`/operations/${id}/verification`, as(user), status);

  const posted = await draft('income', '50.00');
  await post(posted);
  const unposted = await draft('income', '1.00');

  await test('B3: превышение лимита кассы — 409 со своим текстом', async () => {
    assert.equal((await post(await draft('income', '60.00'), 409)).detail, LIMIT);
  });

  await test('B3: отрицательный остаток — 409 со своим текстом', async () => {
    assert.equal((await post(await draft('expense', '70.00'), 409)).detail, FUNDS);
  });

  await test('Сверка: свой проведённый документ и черновик', async () => {
    const view = await verification(posted.id);
    assert.deepEqual(Object.keys(view).sort(), ['amount', 'cashbox', 'date', 'documentNumber', 'id', 'isReversal', 'postedAt', 'reversedByNumber', 'status', 'type']);
    assert.equal(view.status, 'posted');
    assert.equal(view.amount, '50.00');
    assert.equal(view.date, date);
    assert.equal(view.reversedByNumber, null);
    assert.match(view.documentNumber, /^ПКО-/);
    assert.equal(view.cashbox.name, 'Касса сверки');
    const draftView = await verification(unposted.id);
    assert.equal(draftView.status, 'draft');
    assert.equal(draftView.documentNumber, null);
  });

  await test('Сверка: чужой и отсутствующий документ отвечают так же, как карточка операции', async () => {
    for (const id of [posted.id, 999999999]) {
      const card = await request(`/operations/${id}`, {auth: outsider.token});
      const check = await request(`/operations/${id}/verification`, {auth: outsider.token});
      assert.equal(check.status, card.status);
      assert.ok([403, 404].includes(check.status));
      assert.ok(!(await check.text()).includes('ПКО-'));
    }
    assert.equal((await request(`/operations/${posted.id}/verification`, {auth: null})).status, 401);
  });

  await test('Сверка: сторнированный документ показывает номер сторно', async () => {
    const reversal = await expect(`/operations/${posted.id}/reversals`, {method: 'POST', ...as(accountant), body: {reason: 'Ошибка суммы', date}}, 201);
    await post(reversal);
    const original = await verification(posted.id), mirror = await verification(reversal.id);
    assert.equal(original.reversedByNumber, mirror.documentNumber);
    assert.equal(mirror.isReversal, true);
  });

  await test('B3: проведение в закрытую смену — 409 со своим текстом', async () => {
    await expect(`/shifts/${shift.id}/close`, {method: 'POST', ...as(accountant), body: {closingBalance: '0.00'}});
    assert.equal((await post(unposted, 409)).detail, CLOSED);
  });

  await test('Расхождения: старое нерассмотренное видно и после 30 новых смен', async () => {
    const dayAfter = n => new Date(Date.parse(date + 'T00:00:00Z') - n * 86400000).toISOString().slice(0, 10);
    const old = await api.employee(['accountant'], [otherBox]);
    const all = {method: 'POST', ...as(old)};
    let first;
    for (let n = 32; n >= 1; n--) {
      const row = await expect('/shifts/open', {...all, body: {cashboxId: otherBox, date: dayAfter(n), openingBalance: '0.00'}}, 201);
      first ??= row.id;
      await expect(`/shifts/${row.id}/close`, {...all, body: {closingBalance: row.id === first ? '5.00' : '0.00', note: row.id === first ? 'Излишек' : ''}});
    }
    const list = query => expect(`/shifts?cashboxId=${otherBox}${query}`, as(old));
    assert.ok(!(await list('')).some(x => x.id === first));
    assert.deepEqual((await list('&differenceStatus=pending')).map(x => x.id), [first]);
    await expect(`/shifts?cashboxId=${otherBox}&differenceStatus=other`, as(old), 400);
  });
} finally {
  await api.stop();
  fs.writeFileSync('.runtime/v12-ledger-messages-results.json', JSON.stringify(results, null, 2));
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V1.2 ledger messages: ${results.length - failed}/${results.length} passed`);
}
