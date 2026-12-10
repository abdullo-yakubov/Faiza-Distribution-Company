// V11 ERP (F-017…F-020, D-V11-012) на реальном PostgreSQL: серверная пагинация, поиск и сортировка ERP-списков
// с обратной совместимостью (без page — прежний массив), статусные переходы заказ → отгрузка → доставка → возврат
// с русскими текстами ошибок, права ERP-ролей на шагах процесса, журнал резервов FEFO и сигналы склада.
// Синтетические данные; пересоздаёт схему public базы <имя>_test.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startApi, today} from './support/v81-harness.mjs';

const api = await startApi({name: 'v11erp'});
const {expect, test, results, request} = api;
const date = today();
const key = () => crypto.randomUUID();
const as = user => ({auth: user.token});
const D = '/distribution';
const shift = days => { const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };

try {
  await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const box = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса V11 ERP', currencyId: currency.id, branchId: 1}}, 201)).id;
  const manager = await api.employee(['manager'], [box]);
  const keeper = await api.employee(['storekeeper'], [box]);
  const rep = await api.employee(['sales_rep'], [box]);
  const otherRep = await api.employee(['sales_rep'], [box]);
  const logistician = await api.employee(['logistician'], [box]);
  const marketer = await api.employee(['marketer'], [box]);
  const auditor = await api.employee(['auditor'], [box]);

  for (const [name, kind] of [['ООО «Поставщик V11»', 'supplier'], ['ИП «Клиент V11»', 'client'], ['ИП «Второй клиент V11»', 'client']])
    await expect('/counterparties', {method: 'POST', body: {name, kind}}, 204);
  const parties = await expect('/counterparties');
  const id = name => parties.find(p => p.name === name).id;
  const supplier = id('ООО «Поставщик V11»'), client = id('ИП «Клиент V11»'), client2 = id('ИП «Второй клиент V11»');
  await expect(`${D}/partners/${supplier}`, {method: 'PUT', ...as(manager), body: {isCustomer: false, isSupplier: true, isManufacturer: false, paymentTermsDays: 14, creditLimit: null, status: 'active', note: null}});
  for (const customer of [client, client2])
    await expect(`${D}/partners/${customer}`, {method: 'PUT', ...as(manager), body: {isCustomer: true, isSupplier: false, isManufacturer: false, paymentTermsDays: 7, creditLimit: null, status: 'active', note: null}});

  const warehouse = (await expect(`${D}/warehouses`, {method: 'POST', ...as(manager), body: {branchId: 1, code: 'V11', name: 'Склад V11'}}, 201)).id;
  const zone = (await expect(`${D}/warehouses/${warehouse}/zones`, {method: 'POST', ...as(keeper), body: {code: 'DRY', name: 'Сухой', storageCondition: 'dry', kind: 'storage'}}, 201)).id;
  const cell = (await expect(`${D}/warehouses/${warehouse}/locations`, {method: 'POST', ...as(keeper), body: {zoneId: zone, code: 'A-01'}}, 201)).id;
  const product = async (sku, name, minStock = 0) => (await expect(`${D}/products`, {method: 'POST', ...as(manager), body: {sku, name, barcode: null, brandId: null, manufacturerId: null, categoryId: null,
    baseUnit: 'pcs', storageCondition: 'dry', shelfLifeDays: 365, minStock, weightKg: 0.1, trackLots: true, imageUrl: null, imageSource: null}}, 201)).id;
  const tea = await product('V11-TEA', 'Чай V11');
  for (let i = 1; i <= 7; i++) await product(`V11-P${i}`, `Товар пагинации ${i}`, 5);

  // Приход двумя партиями: L-LATE со сроком позже, L-SOON — раньше (FEFO должен взять L-SOON первой).
  const po = (await expect(`${D}/purchase-orders`, {method: 'POST', ...as(manager), body: {supplierId: supplier, warehouseId: warehouse, orderDate: date, expectedDate: null, note: null,
    lines: [{productId: tea, quantity: 20, unitPrice: '5.00'}], requestKey: key()}}, 201)).id;
  await expect(`${D}/purchase-orders/${po}/order`, {method: 'POST', ...as(manager)});
  for (const [lot, expiry] of [['L-LATE', shift(300)], ['L-SOON', shift(20)]])
    await expect(`${D}/purchase-orders/${po}/receive`, {method: 'POST', ...as(keeper), body: {requestKey: key(), date, reason: null,
      lines: [{productId: tea, quantity: 10, lotNumber: lot, productionDate: null, expiryDate: expiry, locationId: cell}]}});

  const priceList = (await expect(`${D}/price-lists`, {method: 'POST', ...as(manager), body: {code: 'SALE-V11', name: 'Отпускные V11', kind: 'sale'}}, 201)).id;
  await expect(`${D}/prices`, {method: 'POST', ...as(manager), body: {priceListId: priceList, productId: tea, price: '12.00', validFrom: date}}, 201);
  const newOrder = (user, quantity = 4, customerId = client) => expect(`${D}/sales-orders`, {method: 'POST', ...as(user), body: {customerId, warehouseId: warehouse, priceListId: priceList,
    representativeId: null, orderDate: date, deliveryDate: null, note: null, lines: [{productId: tea, quantity, unitPrice: null, discountPercent: 0}], requestKey: key()}}, 201);
  const act = (user, order, action, status = 200, body = {}) => expect(`${D}/sales-orders/${order.id}/${action}`, {method: 'POST', ...as(user), body: {expectedVersion: order.version, reason: null, ...body}}, status);

  // ---------- F-020: пагинация, поиск, сортировка, совместимость ----------
  await test('Pagination: without page the legacy array is returned; with page — {page, pageSize, total, items}', async () => {
    for (const path of ['/products', '/partners', '/stock', '/stock-documents', '/purchase-orders', '/trips', `/stock/lots?warehouseId=${warehouse}`]) {
      const legacy = await expect(D + path, as(manager));
      assert.ok(Array.isArray(legacy), `${path} keeps the array contract`);
      const page = await expect(D + path + (path.includes('?') ? '&' : '?') + 'page=1&pageSize=2', as(manager));
      assert.deepEqual(Object.keys(page).sort(), ['items', 'page', 'pageSize', 'total'], path);
      assert.equal(page.page, 1);
      assert.equal(page.pageSize, 2);
      assert.ok(page.items.length <= 2);
      assert.equal(page.total, legacy.length, `${path}: total matches the unpaged list`);
    }
  });

  await test('Pagination: pages do not overlap, size is clamped to 100 and page below 1 becomes 1', async () => {
    const first = await expect(`${D}/products?page=1&pageSize=3&sort=sku_asc`, as(keeper));
    const second = await expect(`${D}/products?page=2&pageSize=3&sort=sku_asc`, as(keeper));
    assert.equal(first.total, 8);
    assert.deepEqual(first.items.map(p => p.sku), ['V11-P1', 'V11-P2', 'V11-P3']);
    assert.deepEqual(second.items.map(p => p.sku), ['V11-P4', 'V11-P5', 'V11-P6']);
    assert.equal((await expect(`${D}/products?page=1&pageSize=1000`, as(keeper))).pageSize, 100);
    assert.equal((await expect(`${D}/products?page=-5&pageSize=1`, as(keeper))).page, 1);
    const beyond = await expect(`${D}/products?page=99&pageSize=50`, as(keeper));
    assert.deepEqual(beyond.items, []);
    assert.equal(beyond.total, 8);
  });

  await test('Search and sort: case-insensitive q, unknown sort and oversized q are 400 with Russian text', async () => {
    const found = await expect(`${D}/products?q=${encodeURIComponent('пагинации 7')}&page=1`, as(manager));
    assert.deepEqual(found.items.map(p => p.sku), ['V11-P7']);
    const desc = await expect(`${D}/products?sort=name_desc&page=1&pageSize=1`, as(manager));
    assert.equal(desc.items[0].name, 'Чай V11');
    const partners = await expect(`${D}/partners?q=${encodeURIComponent('второй')}&page=1`, as(manager));
    assert.deepEqual(partners.items.map(p => p.counterpartyId), [client2]);
    const below = await expect(`${D}/stock?belowMinimum=true&page=1&pageSize=1`, as(keeper));
    assert.equal(below.total, 0, 'products without stock rows are not listed as balances');
    const badSort = await expect(`${D}/products?sort=${encodeURIComponent('name; DROP')}`, as(manager), 400);
    assert.equal(badSort.detail, 'Неизвестный порядок сортировки.');
    assert.equal((await expect(`${D}/sales-orders?sort=bogus`, as(manager), 400)).detail, 'Неизвестный порядок сортировки.');
    assert.equal((await expect(`${D}/products?q=${'x'.repeat(101)}`, as(manager), 400)).detail, 'Слишком длинный запрос.');
    await expect(`${D}/stock/lots?warehouseId=${warehouse}&expiringDays=5000`, as(keeper), 400);
  });

  // ---------- F-018: переходы состояний ----------
  let order, shipment;
  await test('Workflow: forbidden transitions answer 409 with Russian state names; nextStates drive the UI', async () => {
    order = await newOrder(rep);
    assert.deepEqual([...order.nextStates].sort(), ['cancelled', 'confirmed']);
    const early = await act(rep, order, 'reserve', 409);
    assert.equal(early.detail, 'Переход документа из состояния «черновик» в «зарезервирован» запрещён.');
    await expect(`${D}/sales-orders/${order.id}/shipments`, {method: 'POST', ...as(keeper), body: {requestKey: key(), date, lines: null}}, 409);
    order = await act(rep, order, 'confirm');
    assert.equal(order.status, 'confirmed');
    order = await act(rep, order, 'reserve');
    assert.equal(order.status, 'reserved');
    assert.ok(order.nextStates.includes('shipped'));
    await act(rep, order, 'confirm', 409);
  });

  await test('Reservations: journal lists FEFO lots of the order; sales rep sees only own orders', async () => {
    const journal = await expect(`${D}/stock/reservations?q=${encodeURIComponent(order.number)}`, as(keeper));
    const own = journal.items.filter(r => r.salesOrderId === order.id);
    assert.deepEqual(own.map(r => r.lot), ['L-SOON'], 'nearest expiry is reserved first');
    assert.equal(Number(own[0].remaining), 4);
    const foreign = await act(manager, await newOrder(manager, 1, client2), 'confirm');
    await act(manager, foreign, 'reserve');
    const repView = await expect(`${D}/stock/reservations`, as(rep));
    assert.ok(repView.items.every(r => r.salesOrderId !== foreign.id), 'foreign reservations are hidden from the sales rep');
    assert.ok(repView.items.some(r => r.salesOrderId === order.id));
    await expect(`${D}/stock/reservations`, as(marketer), 403);
    const alerts = await expect(`${D}/stock/alerts`, as(keeper));
    assert.equal(alerts.expiredLots, 0);
    assert.equal(alerts.expiringLots, 1, 'L-SOON expires within the warning window');
    assert.ok(alerts.activeReservations >= 2);
  });

  await test('Roles: only storekeeper ships, only logistician delivers, only storekeeper returns', async () => {
    const body = {requestKey: key(), date, lines: null};
    await expect(`${D}/sales-orders/${order.id}/shipments`, {method: 'POST', ...as(rep), body}, 403);
    await expect(`${D}/sales-orders/${order.id}/shipments`, {method: 'POST', ...as(logistician), body}, 403);
    shipment = await expect(`${D}/sales-orders/${order.id}/shipments`, {method: 'POST', ...as(keeper), body}, 201);
    assert.equal(shipment.status, 'posted');
    assert.deepEqual([...shipment.nextStates].sort(), ['delivered', 'returned']);
    const delivery = {receivedByName: 'Принял клиент', note: null};
    await expect(`${D}/shipments/${shipment.id}/deliver`, {method: 'POST', ...as(keeper), body: delivery}, 403);
    await expect(`${D}/shipments/${shipment.id}/deliver`, {method: 'POST', ...as(rep), body: delivery}, 403);
    const delivered = await expect(`${D}/shipments/${shipment.id}/deliver`, {method: 'POST', ...as(logistician), body: delivery});
    assert.equal(delivered.status, 'delivered');
    const again = await expect(`${D}/shipments/${shipment.id}/deliver`, {method: 'POST', ...as(logistician), body: delivery}, 409);
    assert.match(again.detail, /^Подтвердить можно только/);
    const line = shipment.lines[0];
    const ret = {requestKey: key(), date, reason: 'Повреждена упаковка', fromRoute: true, lines: [{shipmentLineId: line.id, quantity: 1, locationId: cell, state: 'quarantine'}]};
    assert.equal((await expect(`${D}/shipments/${shipment.id}/returns`, {method: 'POST', ...as(keeper), body: ret}, 409)).detail, 'Возврат с маршрута возможен только до подтверждения доставки.');
    await expect(`${D}/shipments/${shipment.id}/returns`, {method: 'POST', ...as(rep), body: {...ret, requestKey: key(), fromRoute: false}}, 403);
    await expect(`${D}/shipments/${shipment.id}/returns`, {method: 'POST', ...as(keeper), body: {...ret, requestKey: key(), fromRoute: false}}, 201);
    await expect(`${D}/shipments/${shipment.id}/returns`, {method: 'POST', ...as(auditor), body: {...ret, requestKey: key(), fromRoute: false}}, 403);
  });

  await test('Journals: shipments and customer returns are paged, searchable and scoped to own orders for sales reps', async () => {
    const shipments = await expect(`${D}/shipments?q=${encodeURIComponent(order.number)}&page=1&pageSize=10`, as(keeper));
    assert.deepEqual(shipments.items.map(s => s.id), [shipment.id]);
    assert.ok(shipments.orders.some(o => o.id === order.id && o.customer === 'ИП «Клиент V11»'));
    const returns = await expect(`${D}/customer-returns?page=1&pageSize=10`, as(keeper));
    assert.equal(returns.total, 1);
    assert.equal(returns.items[0].shipmentId, shipment.id);
    assert.equal(returns.items[0].fromRoute, false);
    assert.equal((await expect(`${D}/customer-returns`, as(otherRep))).total, 0, 'another representative sees no foreign returns');
    assert.equal((await expect(`${D}/shipments`, as(otherRep))).total, 0);
    await expect(`${D}/shipments/${shipment.id}`, as(otherRep), 404);
    await expect(`${D}/shipments/${shipment.id}`, as(rep));
    await expect(`${D}/customer-returns`, as(marketer), 403);
    // После доставки последней отгрузки заказ переходит в «delivered» (SalesService.Deliver).
    const orders = await expect(`${D}/sales-orders?status=delivered&page=1&pageSize=5&sort=amount_desc`, as(manager));
    assert.ok(orders.items.length > 0 && orders.items.every(o => o.status === 'delivered'));
    assert.ok(orders.customers.some(c => c.id === client));
  });

  // ---------- F-018: деньги — оплата отгрузки и возврат денег за возвращённый товар ----------
  await test('Payment leg: cash receipt closes the shipment receivable, cash refund closes the return payable', async () => {
    await expect('/categories', {method: 'POST', body: {name: 'Оплата V11', type: 'income'}}, 204);
    await expect('/categories', {method: 'POST', body: {name: 'Возврат V11', type: 'expense'}}, 204);
    const categories = await expect('/categories');
    // Администратор не выполняет денежные операции (разделение обязанностей) — их проводит бухгалтер.
    await expect('/shifts/open', {method: 'POST', body: {cashboxId: box, date, openingBalance: '0.00'}}, 403);
    const accountant = await api.employee(['accountant'], [box]);
    const ok = async (path, body) => {
      const response = await request(path, {method: 'POST', body, ...as(accountant)});
      assert.ok(response.ok, `${path}: ${response.status}`);
      return response.json();
    };
    await ok('/shifts/open', {cashboxId: box, date, openingBalance: '0.00'});
    const pay = async (type, category, amount) => {
      const draft = await ok('/operations', {cashboxId: box, date, type, amount, description: 'Расчёт V11', categoryId: categories.find(c => c.name === category).id,
        counterpartyId: client, documentTypeId: null, requestKey: key()});
      await ok(`/operations/${draft.id}/post`, {expectedVersion: draft.version});
      return draft.id;
    };
    const debt = async debtId => (await expect('/settlements')).find(s => s.id === debtId);
    const returned = (await expect(`${D}/shipments/${shipment.id}`, as(keeper))).returns[0];
    // 4 шт. по 12.00 отгружено, 1 шт. возвращена.
    const receivable = await debt(shipment.settlementId);
    assert.deepEqual([receivable.direction, receivable.remaining], ['receivable', '48.00']);
    const payable = await debt(returned.settlementId);
    assert.deepEqual([payable.direction, payable.remaining], ['payable', '12.00']);

    const receipt = await pay('income', 'Оплата V11', '48.00');
    await ok(`/settlements/${receivable.id}/allocate`, {operationId: receipt, amount: '48.00'});
    const refund = await pay('expense', 'Возврат V11', '12.00');
    await ok(`/settlements/${payable.id}/allocate`, {operationId: refund, amount: '12.00'});
    assert.equal((await debt(receivable.id)).status, 'paid');
    assert.equal((await debt(payable.id)).status, 'paid');
    assert.equal((await expect(`/cashboxes/${box}/balance`)).balance, '36.00');
  });

  await test('Trips: shipments are added only before departure; the trip list is paged and searchable', async () => {
    const extra = await act(manager, await act(manager, await newOrder(manager, 1), 'confirm'), 'reserve');
    const second = await expect(`${D}/sales-orders/${extra.id}/shipments`, {method: 'POST', ...as(keeper), body: {requestKey: key(), date, lines: null}}, 201);
    const vehicle = (await expect(`${D}/vehicles`, {method: 'POST', ...as(logistician), body: {branchId: 1, plateNumber: '1111 V11 01', model: 'Фургон V11', capacityKg: '100', refrigerated: false}}, 201)).id;
    const driver = (await expect(`${D}/drivers`, {method: 'POST', ...as(logistician), body: {branchId: 1, fullName: 'Водитель V11', phone: null, licenseNumber: 'TJV11', userId: null}}, 201)).id;
    const trip = await expect(`${D}/trips`, {method: 'POST', ...as(logistician), body: {date, vehicleId: vehicle, driverId: driver, route: 'Душанбе — Вахдат V11', note: null, requestKey: key()}}, 201);
    const free = await expect(`${D}/shipments?status=posted&unassigned=true`, as(logistician));
    assert.ok(free.items.some(s => s.id === second.id));
    await expect(`${D}/trips/${trip.id}/shipments/${second.id}`, {method: 'POST', ...as(rep)}, 403);
    await expect(`${D}/trips/${trip.id}/shipments/${second.id}`, {method: 'POST', ...as(logistician)});
    await expect(`${D}/trips/${trip.id}/status`, {method: 'POST', ...as(logistician), body: {status: 'completed', odometer: null, note: null}}, 409);
    await expect(`${D}/trips/${trip.id}/status`, {method: 'POST', ...as(logistician), body: {status: 'loading', odometer: null, note: null}});
    await expect(`${D}/trips/${trip.id}/status`, {method: 'POST', ...as(logistician), body: {status: 'in_progress', odometer: 100, note: null}});
    const late = await expect(`${D}/trips/${trip.id}/shipments/${second.id}`, {method: 'DELETE', ...as(logistician)}, 409);
    assert.equal(late.detail, 'Состав рейса меняется только до выезда.');
    const list = await expect(`${D}/trips?q=${encodeURIComponent('вахдат')}&page=1&pageSize=5`, as(logistician));
    assert.equal(list.total, 1);
    assert.equal(list.items[0].trip.id, trip.id);
    assert.equal(list.items[0].shipments, 1);
    await expect(`${D}/shipments/${second.id}/deliver`, {method: 'POST', ...as(logistician), body: {receivedByName: 'Клиент', note: null}});
    const done = await expect(`${D}/trips/${trip.id}/status`, {method: 'POST', ...as(logistician), body: {status: 'completed', odometer: 120, note: null}});
    assert.equal(done.status, 'completed');
    const inProgress = await request(`${D}/trips?status=in_progress&page=1&pageSize=1`, {auth: logistician.token});
    assert.equal((await inProgress.json()).total, 0);
  });

  await test('Cancellation releases the reservation; closed and cancelled orders accept no further moves', async () => {
    let cancel = await act(rep, await act(rep, await newOrder(rep, 2), 'confirm'), 'reserve');
    cancel = await act(rep, cancel, 'cancel', 200, {reason: 'Клиент отказался'});
    assert.equal(cancel.status, 'cancelled');
    assert.deepEqual(cancel.nextStates, []);
    const journal = await expect(`${D}/stock/reservations?q=${encodeURIComponent(cancel.number)}`, as(keeper));
    assert.equal(journal.items.filter(r => r.salesOrderId === cancel.id).length, 0);
    assert.equal((await act(rep, cancel, 'confirm', 409)).detail, 'Переход документа из состояния «отменён» в «подтверждён» запрещён.');
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 ERP: ${results.length - failed}/${results.length} passed`);
}
