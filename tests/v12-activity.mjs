import assert from 'node:assert/strict';
import {startApi} from './support/v81-harness.mjs';

const api = await startApi({name: 'v12-activity'});
const {expect, request, sql, test, results} = api;
try {
  const root = await api.bootstrapAdmin();
  const currency = (await expect('/currencies'))[0];
  const box = (await expect('/cashboxes', {method: 'POST', body: {name: 'Activity test box', currencyId: currency.id, branchId: 1}}, 201)).id;
  const manager = await api.employee(['branch_manager'], [box]);
  const own = await api.employee(['cashier'], [box]);
  const other = await api.employee(['cashier']);
  const director = await api.employee(['director'], [], {confirmPassword: root.password});
  sql(`UPDATE "EmployeeProfiles" SET "BranchId"=1 WHERE "UserId" IN ('${manager.id}','${own.id}'); UPDATE "EmployeeProfiles" SET "BranchId"=2 WHERE "UserId"='${other.id}';`);

  await test('activity pulse counts only spaced foreground interactions', async () => {
    await expect('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'operations'}}, 204);
    sql(`UPDATE "EmployeeActivityCursor" SET "LastPulseAt"=now()-interval '60 seconds' WHERE "UserId"='${own.id}'`);
    await expect('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'operations'}}, 204);
    const summary = await expect('/activity/me', {auth: own.token});
    assert.equal(summary.employee.id, own.id);
    assert.ok(summary.totals.activeSeconds >= 45 && summary.totals.activeSeconds <= 60);
    assert.equal(summary.retention.detailDays, 90);
    sql(`INSERT INTO "AuditEvents" ("UserId","Action","Entity","EntityId","Details","CreatedAt","Result","BranchId") VALUES ('${own.id}','operation_posted','operation',10001,'{}',now(),'success',1)`);
    const completed = await expect('/activity/me', {auth: own.token});
    assert.equal(completed.totals.completed, 1);
    assert.ok(completed.modules.some(x => x.module === 'operations' && x.completed === 1));
    assert.equal((await request('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'operations'}, headers: {'X-Faiza-Background': '1'}})).status, 400);
    assert.equal((await request('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'fake'}})).status, 400);
  });

  await test('manager sees own branch only; employee cannot inspect colleagues', async () => {
    const scoped = await expect(`/activity/employees/${own.id}`, {auth: manager.token});
    assert.equal(scoped.totals.completed, 1);
    assert.equal((await request(`/activity/employees/${other.id}`, {auth: manager.token})).status, 403);
    assert.equal((await request(`/activity/employees/${other.id}`, {auth: own.token})).status, 403);
    assert.equal((await request(`/activity/employees/${other.id}`, {auth: director.token})).status, 200);
    const team = await expect('/activity/team', {auth: manager.token});
    assert.ok(team.some(x => x.id === own.id));
    assert.ok(!team.some(x => x.id === other.id));
  });

  await test('day timeline lists named business events with the same access rules', async () => {
    const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Dushanbe'}).format(new Date());
    sql(`INSERT INTO "AuditEvents" ("UserId","Action","Entity","EntityId","Details","CreatedAt","Result","BranchId") VALUES ('${own.id}','data_update','CashOperation',10001,'{}',now(),'success',1), ('${own.id}','operation_posted','operation',10002,'{}',now(),'failed',1), ('${own.id}','operation_posted','operation',10003,'{}',now(),'success',2)`);
    const day = await expect(`/activity/me/day?date=${date}`, {auth: own.token});
    assert.equal(day.day, date);
    const posted = day.events.filter(x => x.action === 'operation_posted');
    assert.equal(posted.length, 2, 'technical data_* rows and failed attempts are excluded');
    assert.equal(posted[0].actionName, 'Проведён кассовый документ');
    assert.equal(posted[0].module, 'operations');
    assert.ok(posted.every(x => x.completed));
    assert.equal(day.completed, 2);
    assert.ok(day.activeSeconds >= 45);
    assert.ok(day.firstAt && day.lastAt);
    const scoped = await expect(`/activity/employees/${own.id}/day?date=${date}`, {auth: manager.token});
    assert.equal(scoped.events.filter(x => x.action === 'operation_posted').length, 1, 'branch manager sees only events of the own branch');
    assert.equal((await request(`/activity/employees/${other.id}/day?date=${date}`, {auth: manager.token})).status, 403);
    assert.equal((await request(`/activity/employees/${own.id}/day?date=${date}`, {auth: other.token})).status, 403);
    assert.equal((await expect(`/activity/employees/${own.id}/day?date=${date}`, {auth: director.token})).completed, 2);
    assert.equal((await request('/activity/me/day?date=2999-01-01', {auth: own.token})).status, 400);
    assert.equal((await request('/activity/me/day?date=bad', {auth: own.token})).status, 400);
  });

  await test('idle gaps and locked sessions do not add working time', async () => {
    const before = (await expect('/activity/me', {auth: own.token})).totals.activeSeconds;
    sql(`UPDATE "EmployeeActivityCursor" SET "LastPulseAt"=now()-interval '5 minutes' WHERE "UserId"='${own.id}'`);
    await expect('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'operations'}}, 204);
    assert.equal((await expect('/activity/me', {auth: own.token})).totals.activeSeconds, before);
    await expect('/auth/lock', {method: 'POST', auth: own.token}, 204);
    assert.equal((await request('/activity/pulse', {method: 'POST', auth: own.token, body: {module: 'operations'}})).status, 423);
  });
} finally {
  await api.stop();
  console.log(`V12 activity: ${results.filter(x => x.status === 'passed').length}/${results.length} passed`);
}
