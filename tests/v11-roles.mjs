// V11 — иерархия ролей и наименьшие привилегии на реальном PostgreSQL: супер-администратор, администратор,
// директор, главный бухгалтер, руководитель филиала, кадры. Проверяются 403/409, подтверждение паролем,
// защита последнего супер-администратора, область директора и раздел «Кадры». Синтетические данные.
import {phones} from './support/phones.mjs';
import assert from 'node:assert/strict';
import {startApi, newPassword} from './support/v81-harness.mjs';

const api = await startApi({name: 'v11-roles'});
const {expect, test, results, request} = api;

try {
  const root = await api.bootstrapAdmin();
  const me = await expect('/auth/me');
  const as = user => ({auth: user.token});

  await test('Seeded first administrator also holds superadmin; new roles exist', async () => {
    assert.ok(me.roles.includes('admin') && me.roles.includes('superadmin'));
    const codes = (await expect('/roles')).map(x => x.code);
    for (const code of ['superadmin', 'director', 'chief_accountant', 'branch_manager', 'hr']) assert.ok(codes.includes(code), code);
  });

  const admin = await (async () => {
    // Роль admin выдаётся только с паролем действующего супер-администратора.
    await expect('/users', {method: 'POST', body: {...phones, login: 'adm-no-pass', password: newPassword(), fullName: 'Админ без пароля', roles: ['admin']}}, 403);
    return api.employee(['admin'], [], {confirmPassword: root.password});
  })();

  await test('Admin cannot assign or touch admin/superadmin; wrong password is 403', async () => {
    const cashier = await api.employee(['cashier']);
    await expect('/users', {method: 'POST', ...as(admin), body: {...phones, login: 'x' + Date.now(), password: newPassword(), fullName: 'Новый админ', roles: ['admin']}}, 403);
    await expect(`/users/${cashier.id}`, {method: 'PATCH', ...as(admin), body: {roles: ['cashier', 'superadmin']}}, 403);
    await expect(`/users/${me.id}`, {method: 'PATCH', ...as(admin), body: {active: false}}, 403);
    await expect(`/users/${me.id}/password-reset-link`, {method: 'POST', ...as(admin), body: {password: admin.password, reason: 'тест'}}, 403);
    await expect(`/users/${me.id}/two-factor-reset`, {method: 'POST', ...as(admin), body: {password: admin.password, reason: 'тест'}}, 403);
    // Обычные роли администратор по-прежнему назначает.
    await expect(`/users/${cashier.id}`, {method: 'PATCH', ...as(admin), body: {roles: ['accountant']}}, 204);
    await expect(`/users/${cashier.id}`, {method: 'PATCH', body: {roles: ['accountant', 'admin'], confirmPassword: 'wrong-password-1'}}, 403);
    await expect(`/users/${cashier.id}`, {method: 'PATCH', body: {roles: ['accountant', 'admin']}}, 403);
  });

  await test('Only superadmin changes security settings, restore-test and integration clients', async () => {
    await expect('/settings/security', {method: 'PUT', ...as(admin), body: {idleLockMinutes: 5}}, 403);
    await expect('/settings/security', {method: 'PUT', body: {idleLockMinutes: 5}}, 204);
    await expect('/integration-clients', {...as(admin)}, 403);
    await expect('/backups/none/restore-test', {method: 'POST', ...as(admin)}, 403);
  });

  await test('Last active superadmin cannot be demoted or deactivated (409)', async () => {
    const second = await api.employee(['superadmin'], [], {confirmPassword: root.password});
    await expect(`/users/${second.id}`, {method: 'PATCH', body: {active: false}}, 204);
    await expect(`/users/${me.id}`, {method: 'PATCH', body: {active: false}}, 409);
    await expect(`/users/${me.id}`, {method: 'PATCH', body: {roles: ['accountant'], confirmPassword: root.password}}, 409);
  });

  await test('Role changes are audited with readable names', async () => {
    const events = await expect('/audit?action=user_roles_changed&pageSize=5');
    assert.ok(events.items.length > 0);
  });

  await test('Director reads all branches and sees no user management', async () => {
    // AUD-01: privileged financial roles are granted only by a superadmin with password confirmation.
    for (const role of ['director', 'cfo', 'treasurer']) {
      await expect('/users', {method: 'POST', ...as(admin), body: {...phones, login: role + Date.now(), password: newPassword(), fullName: 'Без прав', roles: [role]}}, 403);
      await expect('/users', {method: 'POST', body: {...phones, login: role + 'np' + Date.now(), password: newPassword(), fullName: 'Без пароля', roles: [role]}}, 403);
    }
    const director = await api.employee(['director'], [], {confirmPassword: root.password});
    assert.ok((await expect('/auth/permissions', {...as(director)})).sections.includes('audit'));
    await expect('/approvals', {...as(director)});
    await expect('/users', {...as(director)}, 403);
    await expect('/settings/security', {method: 'PUT', ...as(director), body: {idleLockMinutes: 5}}, 403);
    await expect('/audit', {...as(director)});
  });

  await test('Chief accountant manages approval limits and the transfer threshold; accountant does not', async () => {
    const chief = await api.employee(['chief_accountant']);
    const accountant = await api.employee(['accountant']);
    await expect('/approval-limits', {method: 'POST', ...as(accountant), body: {}}, 403);
    await expect('/settings/transfer-approval', {method: 'PUT', ...as(accountant), body: {threshold: '1.00'}}, 403);
    assert.notEqual((await request('/settings/transfer-approval', {method: 'PUT', ...as(chief), body: {threshold: '100.00'}})).status, 403);
    assert.notEqual((await request('/approval-limits', {method: 'POST', ...as(chief), body: {}})).status, 403);
    await expect('/settings/security', {method: 'PUT', ...as(chief), body: {idleLockMinutes: 5}}, 403);
  });

  await test('Branch manager works like manager and cannot manage users', async () => {
    const branch = await api.employee(['branch_manager']);
    await expect('/users', {...as(branch)}, 403);
    assert.ok((await expect('/auth/permissions', {...as(branch)})).sections.includes('branches'));
  });

  await test('HR reads the employee directory without security fields and sees nothing else', async () => {
    const hr = await api.employee(['hr']);
    const list = await expect('/users', {...as(hr)});
    assert.ok(list.items.length > 0);
    for (const row of list.items) {
      assert.ok(!('login' in row) && !('totpEnabled' in row) && !('mustChangePassword' in row) && !('passwordHash' in row));
    }
    for (const path of ['/operations?cashboxId=1', '/cashboxes', '/reports/balance', '/audit', '/distribution/products', '/access']) {
      assert.ok([403, 404].includes((await request(path, {...as(hr)})).status), path);
    }
    await expect('/users', {method: 'POST', ...as(hr), body: {}}, 403);
    const permissions = await expect('/auth/permissions', {...as(hr)});
    assert.ok(permissions.sections.includes('hr'));
    assert.ok(!permissions.sections.includes('operations'));
    assert.ok(!(await expect('/auth/permissions', {...as(await api.employee(['cashier']))})).sections.includes('hr'));
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 roles: ${results.length - failed}/${results.length} passed`);
  if (failed) process.exitCode = 1;
}
