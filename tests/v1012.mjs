// V10.1.2 (F-06) — складские документы WMS на реальном PostgreSQL: оприходование, списание, перемещение между складами,
// инвентаризация, сторно, отмена; идемпотентность, повторное проведение, конкурентные списания (5/10/20 запросов),
// неотрицательный остаток, сверка остатков с журналом, неизменяемость журнала и межфилиальная изоляция.
// Синтетические данные; пересоздаёт схему public базы <имя>_test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {startApi} from './support/v81-harness.mjs';
import {testBase} from './support/environment.mjs';

// Корректный PNG (RGBA, сплошная заливка) с правильными CRC: сервер проверяет сигнатуру и декодирует изображение.
function pngImage(width, height) {
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, "ascii"); data.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const header = Buffer.alloc(13); header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 0x80)]);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(Buffer.concat(Array(height).fill(row)))), chunk("IEND", Buffer.alloc(0))]);
}

const api = await startApi({name: 'v1012', extra: {RateLimits__backup: '1000'}});
const {expect, test, results, sql, request} = api;

try {
  await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const box = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса V10.1.2', currencyId: currency.id, branchId: 1}}, 201)).id;
  const otherBox = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 2 V10.1.2', currencyId: currency.id, branchId: 2}}, 201)).id;
  const manager = await api.employee(['manager'], [box]);
  const keeper = await api.employee(['storekeeper'], [box]);
  const foreignKeeper = await api.employee(['storekeeper'], [otherBox]);
  const auditor = await api.employee(['auditor'], [box]);
  const salesRep = await api.employee(['sales_rep'], [box]);
  const cashier = await api.employee(['cashier'], [box]);
  const as = user => ({auth: user.token});
  const key = () => crypto.randomUUID();
  const date = new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Dushanbe'}).format(new Date());
  const D = '/distribution';

  // Склады: два в филиале 1, один в филиале 2; у каждого зона хранения и ячейки.
  const warehouse = async (code, branchId, user) => (await expect(D + '/warehouses', {method: 'POST', ...as(user), body: {branchId, code, name: 'Склад ' + code}}, 201)).id;
  const whA = await warehouse('WH-A1012', 1, manager);
  const whB = await warehouse('WH-B1012', 1, manager);
  const foreignManager = await api.employee(['manager'], [otherBox]);
  const whC = await warehouse('WH-C1012', 2, foreignManager);
  const cell = async (wh, user, code) => {
    const zones = await expect(`${D}/warehouses/${wh}/zones`, as(user));
    const zone = zones[0]?.id ?? (await expect(`${D}/warehouses/${wh}/zones`, {method: 'POST', ...as(user), body: {code: 'Z1', name: 'Хранение', storageCondition: 'dry', kind: 'storage'}}, 201)).id;
    return (await expect(`${D}/warehouses/${wh}/locations`, {method: 'POST', ...as(user), body: {zoneId: zone, code}}, 201)).id;
  };
  const a1 = await cell(whA, keeper, 'A-01'), a2 = await cell(whA, keeper, 'A-02'), b1 = await cell(whB, keeper, 'B-01'), c1 = await cell(whC, foreignKeeper, 'C-01');
  const product = (await expect(D + '/products', {method: 'POST', ...as(manager), body: {sku: 'V1012-RICE', name: 'Рис (синт.)', barcode: null, brandId: null, manufacturerId: null, categoryId: null,
    baseUnit: 'pcs', storageCondition: 'dry', shelfLifeDays: null, minStock: 0, weightKg: 1, trackLots: false, imageUrl: null, imageSource: null}}, 201)).id;

  const line = extra => ({productId: product, unit: null, unitQuantity: 0, lotId: null, lotNumber: null, productionDate: null, expiryDate: null, locationId: null, targetLocationId: null, state: null, targetState: null, countedQuantity: null, ...extra});
  const doc = (kind, warehouseId, lines, extra = {}) => ({kind, warehouseId, targetWarehouseId: null, date, reason: null, lines, requestKey: key(), ...extra});
  const create = (body, user = keeper, status = 201) => expect(D + '/stock-documents', {method: 'POST', ...as(user), body}, status);
  const post = (id, user = keeper, status = 200) => expect(`${D}/stock-documents/${id}/post`, {method: 'POST', ...as(user)}, status);
  const onHand = async (wh, user = keeper) => (await expect(`${D}/stock?warehouseId=${wh}&productId=${product}`, as(user)))[0] ?? {onHand: 0, inTransit: 0};
  const qty = v => Number(v);
  let lot;

  await test('WMS: receipt posts stock; identical replay returns the draft, another payload with the key is 409', async () => {
    const body = doc('receipt', whA, [line({unitQuantity: 100, targetLocationId: a1})]);
    const draft = await create(body);
    assert.equal(draft.status, 'draft');
    assert.match(draft.number, /^ОПР-\d{4}-\d{6}$/);
    const replay = await create(body, keeper, 200);
    assert.equal(replay.id, draft.id, 'identical request returns the saved document');
    await create({...body, warehouseId: whB, lines: [line({unitQuantity: 100, targetLocationId: b1})]}, keeper, 409);
    assert.equal(qty((await onHand(whA)).onHand), 0, 'a draft does not move stock');
    const posted = await post(draft.id);
    assert.equal(posted.status, 'posted');
    lot = posted.lines[0].lotId;
    assert.equal(qty((await onHand(whA)).onHand), 100);
    await post(draft.id, keeper, 409);
    assert.equal(qty((await onHand(whA)).onHand), 100, 'second posting changes nothing');
  });

  await test('WMS: write-off needs a reason, cannot exceed the balance and keeps the journal consistent', async () => {
    await create(doc('writeoff', whA, [line({unitQuantity: 5, lotId: lot, locationId: a1})]), keeper, 400);
    const tooMuch = await create(doc('writeoff', whA, [line({unitQuantity: 101, lotId: lot, locationId: a1})], {reason: 'Порча (синт.)'}));
    const refused = await request(`/distribution/stock-documents/${tooMuch.id}/post`, {method: 'POST', auth: keeper.token});
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).detail, /Недостаточно товара/);
    assert.equal((await expect(`${D}/stock-documents/${tooMuch.id}`, as(keeper))).status, 'draft', 'failed posting leaves the draft untouched');
    await expect(`${D}/stock-documents/${tooMuch.id}/cancel`, {method: 'POST', ...as(keeper), body: {reason: 'Ошибка ввода'}}, 204);
    await expect(`${D}/stock-documents/${tooMuch.id}/cancel`, {method: 'POST', ...as(keeper), body: {reason: 'Повтор'}}, 409);
    const writeoff = await create(doc('writeoff', whA, [line({unitQuantity: 30, lotId: lot, locationId: a1})], {reason: 'Порча (синт.)'}));
    await post(writeoff.id);
    assert.equal(qty((await onHand(whA)).onHand), 70);
    const check = await expect(D + '/stock/reconciliation', as(keeper));
    assert.equal(check.consistent, true, JSON.stringify(check.differences));
  });

  for (const parallel of [5, 10, 20]) {
    await test(`WMS: ${parallel} concurrent write-offs never drive stock below zero`, async () => {
      // Остаток пополняется до 70, каждое списание — 10: проходят не больше семи.
      const before = qty((await onHand(whA)).onHand);
      if (before < 70) await post((await create(doc('receipt', whA, [line({unitQuantity: 70 - before, targetLocationId: a1})]))).id);
      const drafts = [];
      for (let i = 0; i < parallel; i++) drafts.push(await create(doc('writeoff', whA, [line({unitQuantity: 10, lotId: lot, locationId: a1})], {reason: 'Параллельное списание'})));
      const statuses = await Promise.all(drafts.map(d => request(`/distribution/stock-documents/${d.id}/post`, {method: 'POST', auth: keeper.token}).then(r => r.status)));
      const okCount = statuses.filter(s => s === 200).length;
      assert.ok(statuses.every(s => s === 200 || s === 409), 'only success or conflict: ' + statuses.join(','));
      assert.equal(okCount, Math.min(parallel, 7));
      assert.equal(qty((await onHand(whA)).onHand), 70 - 10 * okCount);
      assert.equal(sql(`SELECT count(*) FROM "DistStockBalances" WHERE "OnHand" < 0 OR "Reserved" < 0 OR "Reserved" > "OnHand"`), '0');
      const moved = sql(`SELECT count(*) FROM "DistStockMovements" WHERE "DocumentType" = 'stock_document' AND "DocumentId" IN (${drafts.map(d => d.id).join(',')})`);
      assert.equal(Number(moved), okCount, 'one journal movement per successful posting');
      // Пополнение для следующей серии.
      await post((await create(doc('receipt', whA, [line({unitQuantity: 10 * okCount, targetLocationId: a1})]))).id);
    });
  }

  await test('WMS: one draft posted by 10 parallel requests is posted exactly once', async () => {
    const before = qty((await onHand(whA)).onHand);
    const d = await create(doc('receipt', whA, [line({unitQuantity: 3, targetLocationId: a1})]));
    const statuses = await Promise.all(Array.from({length: 10}, () => request(`/distribution/stock-documents/${d.id}/post`, {method: 'POST', auth: keeper.token}).then(r => r.status)));
    assert.equal(statuses.filter(s => s === 200).length, 1, statuses.join(','));
    assert.ok(statuses.every(s => s === 200 || s === 409));
    assert.equal(qty((await onHand(whA)).onHand), before + 3);
  });

  await test('WMS: transfer between warehouses goes through in-transit and is received once', async () => {
    const startA = qty((await onHand(whA)).onHand);
    const transfer = await create(doc('transfer', whA, [line({unitQuantity: 20, lotId: lot, locationId: a1, targetLocationId: b1})], {targetWarehouseId: whB}));
    await create(doc('transfer', whA, [line({unitQuantity: 1, lotId: lot, locationId: a1, targetLocationId: a2})], {targetWarehouseId: whB}), keeper, 400);
    const posted = await post(transfer.id);
    assert.equal(posted.status, 'in_transit');
    assert.equal(qty((await onHand(whA)).onHand), startA - 20);
    const target = await onHand(whB);
    assert.equal(qty(target.onHand), 0);
    assert.equal(qty(target.inTransit), 20);
    const received = await expect(`${D}/stock-documents/${transfer.id}/receive`, {method: 'POST', ...as(keeper)});
    assert.equal(received.status, 'received');
    await expect(`${D}/stock-documents/${transfer.id}/receive`, {method: 'POST', ...as(keeper)}, 409);
    const after = await onHand(whB);
    assert.equal(qty(after.onHand), 20);
    assert.equal(qty(after.inTransit), 0);
    // Перемещение внутри склада между ячейками проводится сразу.
    const inside = await create(doc('transfer', whA, [line({unitQuantity: 5, lotId: lot, locationId: a1, targetLocationId: a2})], {targetWarehouseId: whA}));
    assert.equal((await post(inside.id)).status, 'posted');
    assert.equal(qty((await onHand(whA)).onHand), startA - 20, 'cell-to-cell move keeps the warehouse total');
  });

  await test('WMS: stock count records the expected quantity and posts only the difference', async () => {
    const lots = await expect(`${D}/stock/lots?warehouseId=${whB}&productId=${product}`, as(keeper));
    assert.equal(qty(lots[0].onHand), 20);
    const count = await create(doc('count', whB, [line({lotId: lot, locationId: b1, countedQuantity: 18})]));
    const posted = await post(count.id);
    assert.equal(qty(posted.lines[0].expectedQuantity), 20);
    assert.equal(qty(posted.lines[0].quantity), 2, 'shortage of 2 is the adjustment');
    assert.equal(qty((await onHand(whB)).onHand), 18);
    const same = await create(doc('count', whB, [line({lotId: lot, locationId: b1, countedQuantity: 18})]));
    await post(same.id);
    assert.equal(sql(`SELECT count(*) FROM "DistStockMovements" WHERE "DocumentId" = ${same.id} AND "DocumentType" = 'stock_document'`), '0', 'no difference — no movement');
  });

  await test('WMS: reversal restores stock once; reversing consumed goods is refused', async () => {
    const before = qty((await onHand(whB)).onHand);
    const writeoff = await create(doc('writeoff', whB, [line({unitQuantity: 4, lotId: lot, locationId: b1})], {reason: 'Бой (синт.)'}));
    await post(writeoff.id);
    assert.equal(qty((await onHand(whB)).onHand), before - 4);
    await expect(`${D}/stock-documents/${writeoff.id}/reverse`, {method: 'POST', ...as(keeper), body: {reason: 'x'}}, 400);
    const reversal = await expect(`${D}/stock-documents/${writeoff.id}/reverse`, {method: 'POST', ...as(keeper), body: {reason: 'Ошибочное списание'}});
    assert.equal(reversal.correctsDocumentId, writeoff.id);
    assert.equal(qty((await onHand(whB)).onHand), before);
    await expect(`${D}/stock-documents/${writeoff.id}/reverse`, {method: 'POST', ...as(keeper), body: {reason: 'Повторное сторно'}}, 409);
    // Оприходование, товар которого уже списан, сторнировать нельзя: остаток ушёл бы в минус.
    const receipt = await create(doc('receipt', whB, [line({unitQuantity: 6, targetLocationId: b1})]));
    await post(receipt.id);
    const all = qty((await onHand(whB)).onHand);
    await post((await create(doc('writeoff', whB, [line({unitQuantity: all, lotId: lot, locationId: b1})], {reason: 'Полное списание'}))).id);
    await expect(`${D}/stock-documents/${receipt.id}/reverse`, {method: 'POST', ...as(keeper), body: {reason: 'Попытка сторно'}}, 409);
    assert.equal(sql(`SELECT count(*) FROM "DistStockBalances" WHERE "OnHand" < 0`), '0');
  });

  await test('WMS: posted documents and the movement journal are immutable in the database', async () => {
    const posted = sql(`SELECT "Id" FROM "DistStockDocuments" WHERE "Status" = 'posted' ORDER BY "Id" LIMIT 1`);
    assert.notEqual(sql(`UPDATE "DistStockDocuments" SET "Reason" = 'подмена' WHERE "Id" = ${posted}`, true).status, 0);
    assert.notEqual(sql(`DELETE FROM "DistStockMovements" WHERE "Id" = (SELECT min("Id") FROM "DistStockMovements")`, true).status, 0);
    assert.notEqual(sql(`UPDATE "DistStockMovements" SET "Quantity" = 0 WHERE "Id" = (SELECT min("Id") FROM "DistStockMovements")`, true).status, 0);
    const check = await expect(D + '/stock/reconciliation', as(manager));
    assert.equal(check.consistent, true, JSON.stringify(check.differences));
    const actions = sql(`SELECT string_agg(DISTINCT "Action", ',' ORDER BY "Action") FROM "AuditEvents" WHERE "Entity" = 'stock_document'`);
    for (const action of ['stock_document_cancelled', 'stock_document_created', 'stock_document_posted', 'stock_document_reversed', 'stock_transfer_received'])
      assert.ok(actions.split(',').includes(action), 'audit lacks ' + action);
  });

  await test('WMS: another branch cannot create, read, post or reverse documents of a foreign warehouse', async () => {
    const own = await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]));
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]), foreignKeeper, 403);
    await expect(`${D}/stock-documents/${own.id}`, as(foreignKeeper), 404);
    await post(own.id, foreignKeeper, 404);
    await expect(`${D}/stock-documents/${own.id}/cancel`, {method: 'POST', ...as(foreignKeeper), body: {reason: 'Чужой документ'}}, 404);
    await post(own.id);
    await expect(`${D}/stock-documents/${own.id}/reverse`, {method: 'POST', ...as(foreignKeeper), body: {reason: 'Чужой документ'}}, 404);
    const foreignList = await expect(D + '/stock-documents', as(foreignKeeper));
    assert.ok(foreignList.every(d => d.warehouseId === whC || d.targetWarehouseId === whC), 'foreign storekeeper sees only own branch documents');
    assert.ok((await expect(D + '/stock', as(foreignKeeper))).every(r => r.warehouseId === whC));
    // Ячейка чужого склада не подходит даже для своего документа.
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: c1})]), keeper, 400);
    await expect(`${D}/stock/lots?warehouseId=${whA}`, as(foreignKeeper), 404);
  });

  await test('WMS RBAC: auditor reads only; sales rep and cashier cannot create documents; anonymous is 401', async () => {
    assert.ok((await expect(D + '/stock-documents', as(auditor))).length > 0);
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]), auditor, 403);
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]), salesRep, 403);
    await expect(D + '/stock-documents', as(salesRep), 403);
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]), cashier, 403);
    await expect(D + '/stock', as(cashier), 403);
    assert.equal((await request('/distribution/stock-documents', {auth: null})).status, 401);
    const draft = await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})]));
    await post(draft.id, auditor, 403);
  });

  await test('WMS: invalid input is rejected — zero and negative quantity, future date, unknown kind, empty lines', async () => {
    await create(doc('receipt', whA, [line({unitQuantity: 0, targetLocationId: a1})]), keeper, [400, 409]);
    const negative = await create(doc('receipt', whA, [line({unitQuantity: -5, targetLocationId: a1})]), keeper, [400, 201]);
    if (negative?.id) await post(negative.id, keeper, 400);
    const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    await create(doc('receipt', whA, [line({unitQuantity: 1, targetLocationId: a1})], {date: tomorrow}), keeper, 400);
    await create(doc('teleport', whA, [line({unitQuantity: 1, targetLocationId: a1})]), keeper, 400);
    await create(doc('receipt', whA, []), keeper, 400);
    await create(doc('writeoff', whA, [line({unitQuantity: 1, locationId: a1})], {reason: 'Без партии'}), keeper, 400);
    assert.equal(sql(`SELECT count(*) FROM "DistStockBalances" WHERE "OnHand" < 0`), '0');
  });
  await test('Profiles: ERP-only employees edit their own profile and see colleague photos, but not the user directory', async () => {
    for (const user of [keeper, salesRep]) {
      const profile = await expect('/profile', as(user));
      assert.equal(profile.login, user.login);
      await expect('/profile', {method: 'PUT', ...as(user), body: {position: 'Сотрудник склада (синт.)', phone: '+992 00 000-00-00'}}, 204);
      const png = pngImage(64, 64);
      const upload = await fetch(testBase + '/api/profile/avatar', {method: 'PUT', body: png, headers: {'Content-Type': 'image/png', 'X-Faiza-Request': '1', Authorization: 'Bearer ' + user.token}});
      assert.ok([200, 204].includes(upload.status), 'avatar upload: ' + upload.status + ' ' + await upload.text());
      // Коллега с другой ERP-ролью получает загруженное фото как изображение.
      const colleague = user === keeper ? salesRep : keeper;
      const photo = await fetch(`${testBase}/api/users/${user.id}/avatar`, {headers: {'X-Faiza-Request': '1', Authorization: 'Bearer ' + colleague.token}});
      assert.equal(photo.status, 200, 'colleague photo');
      assert.match(photo.headers.get('content-type') || '', /^image\//);
      assert.ok((await photo.arrayBuffer()).byteLength > 0);
      assert.equal((await request('/users', {auth: user.token})).status, 403, 'user directory stays closed');
      assert.equal((await request(`/users/${manager.id}`, {method: 'PATCH', auth: user.token, body: {active: false}})).status, 403);
      assert.equal((await request(`/users/${manager.id}/sessions`, {auth: user.token})).status, 403);
    }
    for (const user of [keeper, salesRep]) {
      await expect('/profile/avatar', {method: 'DELETE', ...as(user)}, 204);
      assert.equal((await request(`/users/${user.id}/avatar`, {auth: manager.token})).status, 404, 'photo removed');
    }
  });

  await test('RBAC (F-05): every route in OpenAPI rejects anonymous requests except the documented public ones', async () => {
    const doc = await (await fetch(testBase + '/openapi/v1.json')).json();
    // Публичные маршруты: проверка работоспособности и времени, заглушка отключённой регистрации (404), восстановление пароля по одноразовому токену, вход Apple.
    const allowed = new Set(['GET /health', 'GET /health/live', 'GET /health/ready', 'GET /api/time', 'POST /api/auth/login', 'POST /api/auth/refresh', 'POST /api/auth/register',
      'POST /api/auth/forgot-password', 'POST /api/auth/reset-password/check', 'POST /api/auth/reset-password', 'GET /api/auth/apple/status', 'GET /api/auth/apple/start', 'POST /api/apple/callback']);
    const value = (op, name) => {
      const schema = (op.parameters || []).find(p => p.name === name)?.schema || {};
      if (schema.format === 'uuid') return '00000000-0000-0000-0000-000000000001';
      if (schema.type === 'integer' || /int/.test(schema.format || '')) return '1';
      const choice = /^\^\(([a-z_]+)/.exec(schema.pattern || '');
      return choice ? choice[1] : 'x';
    };
    const exposed = [];
    let checked = 0;
    for (const [route, methods] of Object.entries(doc.paths)) for (const [method, op] of Object.entries(methods)) {
      const key = method.toUpperCase() + ' ' + route;
      if (allowed.has(key)) continue;
      const url = testBase + route.replace(/\{([^}]+)\}/g, (_, name) => value(op, name));
      const response = await fetch(url, {method: method.toUpperCase(), headers: {'X-Faiza-Request': '1', 'Content-Type': 'application/json'}, body: method === 'get' ? undefined : '{}'});
      checked++;
      if (response.status !== 401) exposed.push(`${key} → ${response.status}`);
    }
    console.log(`  OpenAPI: ${checked} closed operations checked anonymously, ${allowed.size} public`);
    assert.ok(checked > 250, 'OpenAPI lists the API routes: ' + checked);
    assert.deepEqual(exposed, [], 'routes reachable without a session');
  });

  await test('Backups (F-04): only the administrator manages copies; traversal identifiers never reach the file system', async () => {
    for (const user of [manager, keeper, auditor, cashier]) {
      assert.equal((await request('/backups', {auth: user.token})).status, 403);
      assert.equal((await request('/backups', {method: 'POST', auth: user.token})).status, 403);
      assert.equal((await request('/backups/cash-x/restore-test', {method: 'POST', auth: user.token})).status, 403);
    }
    assert.equal((await request('/backups', {auth: null})).status, 401);
    for (const id of ['..%2F..%2Fappsettings', '..%5C..%5Cweb.config', 'cash-..', 'cash-a%2F..%2F..%2Fsecret', '%2E%2E', 'cash-%00x']) {
      const status = (await request(`/backups/${id}/verify`, {method: 'POST'})).status;
      assert.ok([400, 404].includes(status), `${id}: ${status}`);
    }
    assert.equal(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" IN ('backup_verified','backup_restore_tested')`), '0', 'rejected identifiers are not processed');
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V10.1.2: ${results.length - failed}/${results.length} passed`);
}
