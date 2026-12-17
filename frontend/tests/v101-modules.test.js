import test from 'node:test';
import assert from 'node:assert/strict';
import {canSee, moduleRoles} from '../src/app/access.js';

const modules = Object.keys(moduleRoles);

test('every management module is closed to a user without roles', () => {
  for (const id of modules.filter(id => id !== 'workspace')) assert.equal(canSee(id, [], null), false, id);
});

test('driver opens only own trips and personal pages', () => {
  assert.equal(canSee('mytrips', ['driver'], null), true);
  for (const id of ['executive', 'fincenter', 'accesscenter', 'approvalcenter', 'requests', 'operations', 'reports'])
    assert.equal(canSee(id, ['driver'], null), false, id);
});

test('server sections take precedence over the local fallback', () => {
  const permissions = {roles: ['cashier'], sections: ['workspace']};
  assert.equal(canSee('workspace', ['cashier'], permissions), true);
  assert.equal(canSee('accesscenter', ['cashier'], permissions), false);
});
