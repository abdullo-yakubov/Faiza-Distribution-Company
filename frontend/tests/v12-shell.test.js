import test from 'node:test';
import assert from 'node:assert/strict';
import {canSee, homePage, roles} from '../src/app/access.js';
import {landingPage, startView} from '../src/app/landing.js';
import {DAILY_LIMIT, dailyMenu} from '../src/app/menu.js';
import {auditFilterCount, operationFilterCount, periodFilterCount} from '../src/app/filters.js';
import {saveAndPost} from '../src/app/requests.js';
import {pages, readRoute} from '../src/utils/route.js';

// B1: после входа и перезагрузки каждая роль попадает на свою стартовую страницу, а не на 403.
test('every role lands on its home page after login, including the default overview address', () => {
  for (const role of roles) {
    const own = [role], home = homePage(own);
    assert.equal(canSee(home, own), true, role);
    const landed = landingPage({page: readRoute('').page, roles: own}) || 'overview';
    assert.equal(landed, canSee('overview', own) ? 'overview' : home, role);
    assert.equal(landingPage({page: 'users', roles: own, userChanged: true}), home, role + ': another employee signs in');
  }
});

test('the four ERP roles of bug B1 leave the forbidden cash overview', () => {
  for (const [role, home] of [['storekeeper', 'sales'], ['sales_rep', 'sales'], ['logistician', 'sales'], ['marketer', 'marketing']]) {
    assert.equal(landingPage({page: 'overview', roles: [role]}), home, role);
  }
});

test('deep links stay: a permitted page opens and a forbidden one keeps its 403', () => {
  for (const role of roles) assert.equal(landingPage({page: 'activity', roles: [role]}), null, role);
  assert.equal(landingPage({page: 'users', roles: ['storekeeper']}), null);
  assert.equal(landingPage({page: 'notfound', roles: ['cashier']}), null);
});

test('server permissions decide where to land', () => {
  const permissions = {roles: ['cashier'], sections: ['operations', 'security']};
  assert.equal(landingPage({page: 'overview', roles: ['cashier'], permissions}), 'operations');
});

test('a QR verification link survives signing in', () => {
  assert.equal(landingPage({page: 'verify', roles: ['cashier']}), null);
  assert.equal(landingPage({page: 'verify', roles: ['cashier'], userChanged: true}), null);
});

test('the overview start screen depends on the role', () => {
  assert.equal(startView(['cashier']), 'cashier');
  assert.equal(startView(['accountant']), 'accountant');
  assert.equal(startView(['chief_accountant']), 'accountant');
  assert.equal(startView(['admin', 'accountant']), 'analytics');
  assert.equal(startView(['manager']), 'analytics');
});

test('at most seven daily sections per role, all permitted, with the home page among them', () => {
  for (const role of roles) {
    const menu = dailyMenu([role]);
    assert.ok(menu.length > 0 && menu.length <= DAILY_LIMIT, role);
    assert.deepEqual(menu.filter(page => !canSee(page, [role])), [], role);
    assert.ok(menu.includes(homePage([role])), role);
  }
  assert.ok(dailyMenu(['admin', 'superadmin']).length <= DAILY_LIMIT);
  assert.ok(dailyMenu(['cashier', 'storekeeper']).includes('stock'), 'a second role keeps its sections');
});

test('exchange and verify have routes; their access follows other rights', () => {
  for (const page of ['exchange', 'verify']) assert.ok(pages.includes(page), page);
  for (const role of ['admin', 'accountant']) assert.equal(canSee('exchange', [role]), true, role);
  for (const role of ['cashier', 'manager', 'auditor', 'storekeeper']) assert.equal(canSee('exchange', [role]), false, role);
  assert.equal(canSee('verify', ['cashier']), true);
  assert.equal(canSee('verify', ['storekeeper']), false);
});

test('collapsed filters count only what differs from the defaults', () => {
  assert.equal(periodFilterCount(readRoute('#/reports')), 0);
  assert.equal(operationFilterCount(readRoute('#/operations')), 0);
  assert.equal(auditFilterCount(readRoute('#/audit')), 0);
  assert.equal(operationFilterCount({...readRoute('#/operations'), q: 'x', status: 'draft'}), 2);
  assert.equal(periodFilterCount({...readRoute('#/reports'), from: '2020-01-01'}), 1);
});

// «Сохранить и провести»: сервер заменён функцией, которая записывает вызовы.
function server({approval = false, createFails = false, postFails = false, postedAnyway = false} = {}) {
  const calls = [];
  const draft = {id: 'd1', version: 3, status: 'draft', requiresApproval: approval};
  const send = async (path, options = {}) => {
    calls.push([options.method || 'GET', path, options.body]);
    if (path === '/operations') {
      if (createFails) throw new Error('create');
      return draft;
    }
    if (path.endsWith('/post')) {
      if (postFails) throw new Error('post');
      return {...draft, status: 'posted'};
    }
    return {...draft, status: postedAnyway || !postFails ? 'posted' : 'draft'};
  };
  return {send, calls, created: () => calls.filter(([method, path]) => method === 'POST' && path === '/operations').length};
}
const request = {path: '/operations', method: 'POST', body: {requestKey: 'k'}};

test('save and post creates one draft and posts it with its version', async () => {
  const api = server();
  assert.equal((await saveAndPost(api.send, request)).posted, true);
  assert.equal(api.created(), 1);
  assert.deepEqual(api.calls[1], ['POST', '/operations/d1/post', {expectedVersion: 3}]);
});

test('a document that needs approval is not posted', async () => {
  const api = server({approval: true});
  assert.equal((await saveAndPost(api.send, request)).posted, false);
  assert.equal(api.calls.length, 1);
});

test('a failed posting keeps the single draft and returns the error', async () => {
  const api = server({postFails: true});
  const result = await saveAndPost(api.send, request);
  assert.equal(result.posted, false);
  assert.equal(result.error.message, 'post');
  assert.equal(result.operation.id, 'd1');
  assert.equal(api.created(), 1);
});

test('a lost posting response is resolved by rereading the document', async () => {
  const api = server({postFails: true, postedAnyway: true});
  assert.equal((await saveAndPost(api.send, request)).posted, true);
});

test('a failed creation is thrown, so the form stays for a retry with the same key', async () => {
  const api = server({createFails: true});
  await assert.rejects(saveAndPost(api.send, request), /create/);
  assert.equal(api.calls.length, 1);
});
