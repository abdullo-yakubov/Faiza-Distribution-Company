import test from 'node:test';
import assert from 'node:assert/strict';
import {canSee, abilities, homePage, expandRoles, erpOnly, sectionRoles} from '../src/app/access.js';
import {rolesText} from '../src/utils/format.js';

const sections = Object.keys(sectionRoles);
const visible = roles => sections.filter(page => canSee(page, roles));

test('hr sees HR, personal activity, and security', () => {
  assert.deepEqual(visible(['hr']).sort(), ['activity', 'hr', 'security']);
  assert.equal(homePage(['hr']), 'hr');
  assert.equal(erpOnly(['hr']), true);
  for (const role of ['cashier', 'accountant', 'manager', 'auditor', 'storekeeper']) assert.equal(canSee('hr', [role]), false, role);
  assert.equal(canSee('hr', ['admin', 'superadmin']), true);
  assert.equal(canSee('hr', ['director']), true);
  assert.equal(canSee('hr', ['branch_manager']), true);
});

test('superadmin includes administrator sections; plain admin does not grant superadmin abilities', () => {
  assert.deepEqual(expandRoles(['superadmin']).sort(), ['admin', 'superadmin']);
  for (const page of ['users', 'backups', 'settings']) assert.equal(canSee(page, ['superadmin']), true, page);
  assert.equal(abilities(['superadmin']).admin, true);
});

test('director reads like auditor in every section and approves', () => {
  assert.deepEqual(visible(['director']).filter(page => page !== 'hr'), visible(['auditor']));
  for (const page of ['users', 'backups', 'settings']) assert.equal(canSee(page, ['director']), false, page);
  const can = abilities(['director']);
  assert.equal(can.approve, true);
  assert.equal(can.admin, false);
  assert.equal(can.writeDocuments, false);
});

test('chief accountant gets accountant sections, branch manager gets manager sections', () => {
  assert.deepEqual(visible(['chief_accountant']), visible(['accountant']));
  assert.deepEqual(visible(['branch_manager']).filter(page => page !== 'hr'), visible(['manager']));
  assert.equal(abilities(['chief_accountant']).financeManage, true);
  assert.equal(abilities(['branch_manager']).approve, true);
  assert.equal(canSee('users', ['chief_accountant']), false);
});

test('new roles have Russian labels', () => {
  assert.equal(rolesText(['superadmin', 'director', 'chief_accountant', 'branch_manager', 'hr']),
    'Супер-администратор, Директор, Главный бухгалтер, Руководитель филиала, Кадры');
});
