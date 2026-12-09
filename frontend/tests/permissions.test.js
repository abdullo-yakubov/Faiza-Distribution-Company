import test from 'node:test';
import assert from 'node:assert/strict';
import {canSee, abilities, homePage} from '../src/app/access.js';

// F-016: интерфейс скрывает разделы и действия по ответу GET /api/auth/permissions; локальная матрица — только до ответа.
const server = {roles: ['cashier'], sections: ['security', 'operations'], abilities: {writeDocuments: true, admin: false}, separateAdminDuties: false};

test('server permissions override the local role matrix', () => {
  assert.equal(canSee('shifts', ['cashier']), true);
  assert.equal(canSee('shifts', ['cashier'], server), false);
  assert.equal(canSee('operations', ['cashier'], server), true);
  assert.equal(homePage(['cashier'], server), 'operations');
  const can = abilities(['cashier'], false, server);
  assert.equal(can.writeDocuments, true);
  assert.equal(can.collect, false);
  assert.equal(can.admin, false);
});

test('a stale answer for other roles is ignored and the local matrix is used', () => {
  const stale = {...server, roles: ['admin']};
  assert.equal(canSee('shifts', ['cashier'], stale), true);
  assert.equal(canSee('users', ['admin'], {...server, roles: ['admin'], sections: []}), false);
  assert.equal(canSee('users', ['admin'], null), true);
});

test('separation of duties comes from the server answer', () => {
  const admin = {roles: ['admin'], sections: ['users'], abilities: {admin: true, accountant: true, financeManage: false, writeDocuments: false}, separateAdminDuties: true};
  const can = abilities(['admin'], false, admin);
  assert.equal(can.admin, true);
  assert.equal(can.financeManage, false);
  assert.equal(can.writeDocuments, false);
});
