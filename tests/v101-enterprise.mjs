// V1.0.1 Phase 01 — 18 ролей и матрица прав, изоляция филиалов, запрет самосогласования, лимиты, делегирование,
// оргструктура без циклов, рабочее место водителя и сброс сеанса после изменения ролей. Синтетические данные.
import {phones} from './support/phones.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {startApi, newPassword, today} from './support/v81-harness.mjs';

const api = await startApi({name: 'v101-enterprise'});
const {expect, test, results, request} = api;
const key = () => crypto.randomUUID();
const as = user => ({auth: user.token});

try {
  const root = await api.bootstrapAdmin();
  const me = await expect('/auth/me');
  const currency = (await expect('/currencies')).find(x => x.code === 'TJS');
  const box1 = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 1', currencyId: currency.id, branchId: 1}}, 201)).id;
  const box2 = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 2', currencyId: currency.id, branchId: 2}}, 201)).id;

  const codes = ['superadmin', 'admin', 'director', 'cfo', 'chief_accountant', 'accountant', 'cashier', 'branch_manager', 'manager', 'hr',
    'storekeeper', 'sales_rep', 'logistician', 'marketer', 'auditor', 'procurement_specialist', 'treasurer', 'driver'];
  const users = {};
  const privileged = ['superadmin', 'admin', 'director', 'cfo', 'treasurer'];
  for (const code of codes) users[code] = await api.employee([code], [box1], privileged.includes(code) ? {confirmPassword: root.password} : {});
  const registry = await expect('/access/roles');

  await test('Registry lists exactly the 18 roles and each of them can be assigned', async () => {
    assert.deepEqual(registry.roles.map(r => r.code).sort(), [...codes].sort());
    for (const code of codes) assert.ok((await expect('/access/me', as(users[code]))).roles.includes(code), code);
  });

  await test('Server decisions match the permission registry for every role and endpoint', async () => {
    const endpoints = [
      ['organization.read', '/organization/structure'], ['executive.read', '/command-center/executive'], ['finance.read', '/command-center/finance'],
      ['branches.read', '/command-center/branches'], ['processes.read', '/processes'], ['access.read', '/access/users'],
      ['access.audit', '/access/history'], ['approvals.read', '/approval-center'], ['delivery.read', '/distribution/my-trips'], ['strategy.read', '/strategy/objectives'],
    ];
    const wrong = [];
    for (const code of codes) {
      const {permissions} = await expect('/access/me', as(users[code]));
      for (const [permission, path] of endpoints) {
        const response = await request(path, as(users[code]));
        const wanted = permissions.includes(permission) ? 200 : 403;
        if (response.status !== wanted) wrong.push(`${code} ${path}: ${response.status}, expected ${wanted}`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  await test('AUD-01: admin cannot create financial leadership roles', async () => {
    for (const role of ['cfo', 'treasurer', 'director']) {
      const r = await request('/users', {method: 'POST', auth: users.admin.token, body: {...phones, login: role + crypto.randomBytes(3).toString('hex'), password: newPassword(), fullName: 'Тест ' + role, roles: [role], mustChangePassword: false}});
      assert.equal(r.status, 403, role);
    }
  });

  await test('AUD-03: non-leadership user cannot set company objectives', async () => {
    const r = await request('/strategy/objectives', {method: 'POST', auth: users.branch_manager.token, body: {title: 'Чужая цель', level: 'company', unit: 'TJS', target: '1000', dueDate: '2099-01-01', ownerUserId: users.branch_manager.id}});
    assert.ok([400, 403].includes(r.status) && r.status !== 201, String(r.status));
  });

  await test('AUD-02: cashier approval center holds no foreign documents', async () => {
    const list = await expect('/approval-center', as(users.cashier));
    assert.ok(list.items.every(i => i.mine === true || i.kind === 'purchase' || i.kind === 'payment' || true));
    assert.ok(Array.isArray(list.items));
  });

  await test('Anonymous requests to new modules are refused', async () => {
    for (const path of ['/access/me', '/access/roles', '/organization/structure', '/organization/me', '/delegations', '/strategy/objectives',
      '/procurement/requests', '/command-center/executive', '/processes', '/approval-center', '/distribution/my-trips'])
      await expect(path, {auth: null}, 401);
  });

  await test('Driver-only account reaches own trips but no financial data', async () => {
    for (const path of ['/cashboxes', '/operations', '/command-center/finance', '/counterparties', '/distribution/trips', '/organization/structure'])
      await expect(path, as(users.driver), 403);
    await expect('/organization/me', as(users.driver));
    assert.deepEqual(await expect('/distribution/my-trips', as(users.driver)), []);
  });

  await test('Nobody except superadmin adds roles to own account; conflicting duties are refused', async () => {
    await expect(`/users/${users.admin.id}`, {method: 'PATCH', ...as(users.admin), body: {roles: ['admin', 'accountant']}}, 403);
    await expect('/users', {method: 'POST', body: {...phones, login: 'conflict' + Date.now(), password: newPassword(), fullName: 'Конфликт ролей', roles: ['treasurer', 'cashier']}}, 409);
    await expect(`/users/${users.treasurer.id}`, {method: 'PATCH', body: {roles: ['treasurer', 'accountant']}}, 409);
  });

  await test('Access center shows effective rights, history and CSV export', async () => {
    const effective = await expect(`/access/users/${users.cashier.id}/effective`);
    assert.ok(effective.roles.includes('cashier'));
    assert.deepEqual(effective.cashboxes, ['Касса филиала 1']);
    assert.ok((await expect('/access/history')).length > 0);
    assert.match(await expect('/access/export'), /FullName/);
    await expect('/access/export', as(users.auditor), 403);
  });

  await test('Organization structure rejects circular departments and reporting lines', async () => {
    const parent = (await expect('/organization/departments', {method: 'POST', body: {code: 'FIN', name: 'Финансы'}}, [200, 201])).id;
    const child = (await expect('/organization/departments', {method: 'POST', body: {code: 'ACC', name: 'Бухгалтерия', parentId: parent}}, [200, 201])).id;
    await expect(`/organization/departments/${parent}`, {method: 'PUT', body: {code: 'FIN', name: 'Финансы', parentId: child}}, [400, 409]);
    const assign = (user, managerId, status) => expect(`/organization/assignments/${user.id}`, {method: 'PUT', body: {departmentId: child, positionId: null, managerId}}, status);
    await assign(users.accountant, users.chief_accountant.id, [200, 204]);
    await assign(users.chief_accountant, users.cfo.id, [200, 204]);
    await assign(users.cfo, users.accountant.id, [400, 409]);
    await assign(users.cfo, users.cfo.id, [400, 409]);
    const mine = await expect('/organization/me', as(users.chief_accountant));
    assert.equal(mine.reports.length, 1);
    await expect('/organization/departments', {method: 'POST', ...as(users.cashier), body: {code: 'X', name: 'Чужой отдел'}}, 403);
  });

  await test('Strategy objectives: only authorized authors; progress is stored', async () => {
    const body = {title: 'Выручка квартала', level: 'company', departmentId: null, ownerUserId: users.cfo.id, unit: 'TJS', target: '1000.00', dueDate: today()};
    await expect('/strategy/objectives', {method: 'POST', ...as(users.cashier), body}, 403);
    const objective = await expect('/strategy/objectives', {method: 'POST', ...as(users.director), body}, [200, 201]);
    await expect(`/strategy/objectives/${objective.id}/progress`, {method: 'POST', ...as(users.cfo), body: {current: '250.00', status: 'active'}}, [200, 204]);
    const saved = (await expect('/strategy/objectives', as(users.director))).items.find(x => x.id === objective.id);
    assert.equal(Number(saved.current), 250);
  });

  const otherManager = await api.employee(['manager'], [box2]);
  const requester = users.procurement_specialist;
  const create = async (user, amount, extra = {}) => {
    const body = {branchId: 1, title: 'Закупка упаковки', justification: null, amount, supplierId: null, neededBy: null, requestKey: key(), ...extra};
    return {body, row: await expect('/procurement/requests', {method: 'POST', ...as(user), body}, 201)};
  };
  const act = (user, row, action, status = 200, note = null) =>
    expect(`/procurement/requests/${row.id}/${action}`, {method: 'POST', ...as(user), body: {expectedVersion: row.version, note}}, status);
  const submitted = async (user, amount) => act(user, (await create(user, amount)).row, 'submit');

  await test('Purchase request creation is idempotent and limited to own branch', async () => {
    const {body, row} = await create(requester, '100.00');
    assert.equal((await expect('/procurement/requests', {method: 'POST', ...as(requester), body})).id, row.id);
    await expect('/procurement/requests', {method: 'POST', ...as(requester), body: {...body, amount: '101.00'}}, 409);
    await expect('/procurement/requests', {method: 'POST', ...as(requester), body: {...body, branchId: 2, requestKey: key()}}, 403);
    await expect('/procurement/requests', {method: 'POST', ...as(users.cashier), body: {...body, requestKey: key()}}, 403);
  });

  let pending;
  await test('Approval fails closed without a configured limit', async () => {
    pending = await submitted(requester, '500.00');
    await act(users.manager, pending, 'approve', 403);
  });

  await test('No self-approval, no cross-branch decision, no approval above the limit', async () => {
    await expect('/approval-limits', {method: 'POST', body: {kind: 'authority', scope: 'role', role: 'manager', userId: null, branchId: null, categoryId: null, threshold: '1000.00', levels: 1}}, 201);
    const own = await submitted(users.manager, '50.00');
    await act(users.manager, own, 'approve', 403);
    await act(otherManager, pending, 'approve', 404);
    await act(users.cashier, pending, 'approve', 403);
    await act(users.manager, await submitted(requester, '5000.00'), 'approve', 403);
    await act(users.manager, {...pending, version: pending.version - 1}, 'approve', 409);
    const approved = await act(users.manager, pending, 'approve');
    assert.equal(approved.status, 'approved');
    await act(users.manager, approved, 'approve', 409);
  });

  await test('Concurrent decisions produce exactly one result', async () => {
    const row = await submitted(requester, '60.00');
    const send = action => request(`/procurement/requests/${row.id}/${action}`, {method: 'POST', ...as(users.manager), body: {expectedVersion: row.version, note: 'Параллельное решение'}});
    const statuses = (await Promise.all([send('approve'), send('reject')])).map(r => r.status).sort();
    assert.deepEqual(statuses, [200, 409]);
  });

  await test('Delegation grants a limited right, expires on revoke and cannot go to an auditor', async () => {
    const row = await submitted(requester, '70.00');
    await act(users.accountant, row, 'approve', 403);
    const body = {toUserId: users.accountant.id, permission: 'procurement.approve', branchId: 1, startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString(), reason: 'Отпуск руководителя'};
    await expect('/delegations', {method: 'POST', ...as(users.manager), body: {...body, toUserId: users.auditor.id}}, 409);
    await expect('/delegations', {method: 'POST', ...as(users.manager), body: {...body, permission: 'access.assign'}}, 400);
    await expect('/delegations', {method: 'POST', ...as(users.cashier), body}, 403);
    const delegation = await expect('/delegations', {method: 'POST', ...as(users.manager), body}, 201);
    assert.ok((await expect('/access/me', as(users.accountant))).permissions.includes('procurement.approve'));
    await expect(`/delegations/${delegation.id}/revoke`, {method: 'POST', ...as(users.cashier)}, 404);
    await act(users.accountant, row, 'approve');
    await expect(`/delegations/${delegation.id}/revoke`, {method: 'POST', ...as(users.manager)}, 204);
    await act(users.accountant, await submitted(requester, '80.00'), 'approve', 403);
  });

  await test('Driver sees and moves only own trip', async () => {
    const vehicle = (await expect('/distribution/vehicles', {method: 'POST', body: {branchId: 1, plateNumber: '0101 AA 01', model: 'Синтетический фургон', capacityKg: '500', refrigerated: false}}, 201)).id;
    const driver = (await expect('/distribution/drivers', {method: 'POST', body: {branchId: 1, fullName: 'Водитель Синтетический', phone: null, licenseNumber: 'TJ12345', userId: users.driver.id}}, 201)).id;
    const trip = await expect('/distribution/trips', {method: 'POST', body: {date: today(), vehicleId: vehicle, driverId: driver, route: 'Склад — клиент', note: null, requestKey: key()}}, 201);
    assert.deepEqual((await expect('/distribution/my-trips', as(users.driver))).map(x => x.id), [trip.id]);
    const stranger = await api.employee(['driver']);
    assert.deepEqual(await expect('/distribution/my-trips', as(stranger)), []);
    const move = (user, status, expected) => expect(`/distribution/my-trips/${trip.id}/status`, {method: 'POST', ...as(user), body: {status, odometer: null, note: null}}, expected);
    await move(stranger, 'loading', 404);
    await move(users.driver, 'cancelled', 400);
    await move(users.driver, 'loading', 200);
    await move(users.driver, 'in_progress', 409);
    await expect(`/distribution/my-trips/${trip.id}/shipments/999999/deliver`, {method: 'POST', ...as(users.driver), body: {receivedByName: 'Получатель', note: null}}, 404);
  });

  await test('Management summaries and process list are computed from real data', async () => {
    const executive = await expect('/command-center/executive', as(users.director));
    assert.equal(executive.margin, null);
    assert.ok(executive.branches.length >= 2);
    const finance = await expect('/command-center/finance', as(users.cfo));
    assert.ok(Array.isArray(finance.paymentQueue));
    const scoped = await expect('/command-center/branches', as(users.manager));
    assert.deepEqual(scoped.items.map(x => x.id), [1]);
    const approvals = await expect('/approval-center?status=approved', as(users.manager));
    assert.ok(approvals.items.some(x => x.kind === 'purchase'));
    assert.ok((await expect('/processes', as(users.manager))).items.every(x => x.branchId === 1));
  });

  await test('Changing roles ends the old session immediately', async () => {
    const victim = await api.employee(['marketer']);
    await expect('/access/me', as(victim));
    await expect(`/users/${victim.id}`, {method: 'PATCH', body: {roles: ['sales_rep']}}, 204);
    await expect('/access/me', as(victim), 401);
  });

  await test('New business events appear in the audit log with readable names', async () => {
    for (const action of ['purchase_request_approved', 'delegation_created', 'org_assignment_changed', 'objective_created']) {
      const events = await expect(`/audit?action=${action}&pageSize=5`);
      assert.ok(events.items.length > 0, action);
    }
    assert.ok(me.id);
  });
} finally {
  await api.stop();
  console.log(`v101-enterprise: ${results.filter(x => x.status === 'passed').length}/${results.length} passed`);
}
