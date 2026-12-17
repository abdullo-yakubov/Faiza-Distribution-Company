// V11 — раздел «Кадры» на реальном PostgreSQL: права ролей (hr — полный доступ, директор — только чтение, администратор —
// без чувствительных полей, кассир — только своя карточка /me, руководитель филиала — только свой филиал), аудит,
// шифрование паспорта/ИНН/оклада в базе, резюме PDF и история изменений. Синтетические данные.
import assert from 'node:assert/strict';
import {startApi} from './support/v81-harness.mjs';
import {testBase} from './support/environment.mjs';

const api = await startApi({name: 'v11-hr'});
const {expect, test, results, sql, request} = api;
const PASSPORT = 'A 7654321', TAX_ID = '987654321', SALARY = '4321.50';

try {
  const root = await api.bootstrapAdmin();
  const as = user => ({auth: user.token});
  const currency = (await expect('/currencies'))[0];
  const box1 = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 1 (HR)', currencyId: currency.id, branchId: 1}}, 201)).id;
  const box2 = (await expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 2 (HR)', currencyId: currency.id, branchId: 2}}, 201)).id;
  const hr = await api.employee(['hr']);
  const director = await api.employee(['director'], [], {confirmPassword: root.password});
  const admin = await api.employee(['admin'], [], {confirmPassword: root.password});
  const cashier = await api.employee(['cashier'], [box1]);
  const manager1 = await api.employee(['branch_manager'], [box1]);
  const worker1 = await api.employee(['cashier'], [box1]);
  const worker2 = await api.employee(['cashier'], [box2]);
  const count = action => Number(sql(`SELECT count(*) FROM "AuditEvents" WHERE "Action" = '${action}'`));

  const card = {
    birthDate: '1990-05-01', phone: '+992 93 123-45-67', phone2: '+992 90 555-12-34', personalEmail: 'person@example.com', address: 'г. Душанбе, ул. Рудаки, 1',
    emergencyName: 'Мать (синт.)', emergencyPhone: '+992931112233', emergencyRelation: 'мать', passport: PASSPORT, taxId: TAX_ID, salary: SALARY,
    position: 'Кассир', department: 'Касса', branchId: 1, hireDate: '2024-01-15', contractType: 'permanent', employmentStatus: 'active',
    dismissalDate: null, dismissalReason: null, education: [{institution: 'ТГУ', specialty: 'Экономика', yearFrom: 2008, yearTo: 2013}],
    experience: [{company: 'ООО «Тест»', position: 'Бухгалтер', yearFrom: 2014, yearTo: 2020}], skills: 'Excel, 1С'
  };

  await test('Only hr and superadmin write; director, admin, cashier and branch manager get 403', async () => {
    for (const who of [director, admin, cashier, manager1]) await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(who), body: card}, 403);
    await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(hr), body: card}, 204);
    await expect(`/hr/employees/${worker2.id}`, {method: 'PUT', ...as(hr), body: {...card, branchId: 2, passport: null, taxId: null, salary: null}}, 204);
    assert.equal((await request('/hr/employees', {auth: null})).status, 401);
  });

  await test('Validation messages are Russian: phone, tax id, dates, NUL, salary', async () => {
    const bad = async (patch, text) => {
      const response = await request(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(hr), body: {...card, ...patch}});
      assert.equal(response.status, 400, JSON.stringify(patch));
      assert.match((await response.json()).detail, text);
    };
    await bad({phone: '931234567'}, /\+992/);
    await bad({taxId: '12345'}, /ИНН/);
    await bad({birthDate: '2020-01-01'}, /рождения/);
    await bad({address: 'ул.\u0000Рудаки'}, /символов/);
    await bad({salary: '-5'}, /Оклад/);
    await bad({employmentStatus: 'dismissed', dismissalReason: null}, /причину/);
  });

  await test('Passport, tax id and salary are not stored in plain text', () => {
    const row = sql(`SELECT concat_ws('|', "PassportProtected", "TaxIdProtected", "SalaryProtected") FROM "EmployeeProfiles" WHERE "UserId" = '${worker1.id}'`);
    assert.ok(row.length > 60, 'ciphertext expected');
    for (const plain of ['7654321', TAX_ID, '4321']) assert.ok(!row.includes(plain), plain);
    const everything = sql(`SELECT row_to_json(p)::text FROM "EmployeeProfiles" p WHERE "UserId" = '${worker1.id}'`);
    assert.ok(!everything.includes('7654321') && !everything.includes(TAX_ID));
  });

  await test('Reading without reveal never returns sensitive values; reveal is audited for hr and director only', async () => {
    const hidden = JSON.stringify(await expect(`/hr/employees/${worker1.id}`, as(hr)));
    for (const plain of ['7654321', TAX_ID, '4321.50']) assert.ok(!hidden.includes(plain), plain);
    const before = count('hr_profile_viewed');
    const shown = await expect(`/hr/employees/${worker1.id}?reveal=true`, as(hr));
    assert.equal(shown.sensitive.passport, PASSPORT);
    assert.equal(shown.sensitive.taxId, TAX_ID);
    assert.equal(shown.sensitive.salary, SALARY);
    assert.equal(count('hr_profile_viewed'), before + 1);
    const seen = await expect(`/hr/employees/${worker1.id}?reveal=true`, as(director));
    assert.equal(seen.canWrite, false);
    assert.equal(seen.sensitive.passport, PASSPORT);
    assert.equal(count('hr_profile_viewed'), before + 2);
    await expect(`/hr/employees/${worker1.id}?reveal=true`, as(admin), 200).then(body => assert.equal(body.sensitive ?? null, null));
    assert.equal(count('hr_profile_viewed'), before + 2, 'admin never triggers a sensitive read');
  });

  await test('Admin sees only non-sensitive employment fields', async () => {
    const view = await expect(`/hr/employees/${worker1.id}`, as(admin));
    assert.equal(view.level, 'employment');
    assert.equal(view.personal, undefined);
    assert.equal(view.canWrite, false);
    const text = JSON.stringify(view);
    for (const secret of ['7654321', TAX_ID, '4321.50', 'Рудаки', 'person@example.com', '1990-05-01']) assert.ok(!text.includes(secret), secret);
    assert.equal((await request(`/hr/employees/${worker1.id}/leaves`, as(admin))).status, 403);
    assert.equal((await request(`/hr/employees/${worker1.id}/resume`, as(admin))).status, 403);
  });

  await test('Cashier reaches only own /me; other cards and the list are 403', async () => {
    const me = await expect('/hr/me', as(worker1));
    assert.equal(me.userId, worker1.id);
    assert.equal(me.canWrite, false);
    assert.equal(me.personal, undefined);
    assert.equal((await request('/hr/employees', as(cashier))).status, 403);
    assert.equal((await request(`/hr/employees/${worker1.id}`, as(cashier))).status, 403);
    assert.equal((await request(`/hr/employees/${worker2.id}`, as(worker1))).status, 403);
    await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(worker1), body: card}, 403);
    await expect(`/hr/employees/${worker1.id}`, as(worker1));
  });

  await test('Branch manager sees employment fields of own branch only', async () => {
    const own = await expect(`/hr/employees/${worker1.id}`, as(manager1));
    assert.equal(own.level, 'employment');
    assert.ok(!JSON.stringify(own).includes('4321'));
    assert.equal((await request(`/hr/employees/${worker2.id}`, as(manager1))).status, 403);
    const list = await expect('/hr/employees?pageSize=100', as(manager1));
    assert.ok(list.items.length >= 1 && list.items.every(x => x.branchId === 1));
    assert.ok(!list.items.some(x => x.userId === worker2.id));
  });

  await test('List supports search, branch and status filters and is paged', async () => {
    const all = await expect('/hr/employees?pageSize=2&page=1', as(hr));
    assert.ok(all.total >= 8 && all.items.length === 2);
    const byBranch = await expect('/hr/employees?branch=2', as(director));
    assert.deepEqual(byBranch.items.map(x => x.userId), [worker2.id]);
    const byName = await expect(`/hr/employees?q=${encodeURIComponent(worker1.login)}`, as(admin));
    assert.equal(byName.items.length, 1);
    assert.equal((await request('/hr/employees?status=bogus', as(hr))).status, 400);
  });

  await test('Position and branch changes are written to an append-only history', async () => {
    await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(hr), body: {...card, position: 'Старший кассир', branchId: 2, passport: null, taxId: null, salary: null}}, 204);
    const history = await expect(`/hr/employees/${worker1.id}/history`, as(director));
    assert.ok(history.some(x => x.kind === 'position' && x.oldValue === 'Кассир' && x.newValue === 'Старший кассир'));
    assert.ok(history.some(x => x.kind === 'branch'));
    // Вторая запись без изменений пароля/паспорта не стёрла зашифрованные значения.
    assert.equal((await expect(`/hr/employees/${worker1.id}?reveal=true`, as(hr))).sensitive.passport, PASSPORT);
    const update = sql(`UPDATE "EmployeeHistory" SET "NewValue" = 'x'`, true);
    assert.notEqual(update.status, 0, 'history is append-only');
    assert.equal((await request(`/hr/employees/${worker1.id}/history`, as(cashier))).status, 403);
    assert.ok(count('hr_profile_updated') >= 3);
  });

  await test('Leaves: added by hr, overlap is 409, director reads, others cannot', async () => {
    const leave = {kind: 'vacation', startDate: '2026-07-01', endDate: '2026-07-14', note: 'Ежегодный'};
    const before = count('hr_leave_added');
    await expect(`/hr/employees/${worker1.id}/leaves`, {method: 'POST', ...as(hr), body: leave}, 201);
    await expect(`/hr/employees/${worker1.id}/leaves`, {method: 'POST', ...as(hr), body: {...leave, startDate: '2026-07-10', endDate: '2026-07-20'}}, 409);
    await expect(`/hr/employees/${worker1.id}/leaves`, {method: 'POST', ...as(hr), body: {...leave, endDate: '2026-06-01'}}, 400);
    await expect(`/hr/employees/${worker1.id}/leaves`, {method: 'POST', ...as(director), body: leave}, 403);
    assert.equal(count('hr_leave_added'), before + 1);
    assert.equal((await expect(`/hr/employees/${worker1.id}/leaves`, as(director))).length, 1);
    assert.equal((await expect(`/hr/employees/${worker1.id}/leaves`, as(worker1))).length, 1, 'employee reads own leaves');
    assert.equal((await request(`/hr/employees/${worker1.id}/leaves`, as(manager1))).status, 403);
  });

  await test('Resume: only PDF up to 5 MB, audited upload and download, access by role', async () => {
    const send = (user, body, name = 'cv.pdf') => fetch(`${testBase}/api/hr/employees/${worker1.id}/resume?name=${name}`, {method: 'POST', body,
      headers: {Authorization: 'Bearer ' + user.token, 'X-Faiza-Request': '1', 'Content-Type': 'application/pdf'}});
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< >>\n%%EOF\n');
    const before = count('hr_document_uploaded');
    assert.equal((await send(hr, Buffer.from('MZ not a pdf %%EOF'))).status, 400);
    assert.equal((await send(hr, Buffer.alloc(5 * 1024 * 1024 + 1, 0x20))).status, 413);
    assert.equal((await send(director, pdf)).status, 403);
    assert.equal((await send(hr, pdf)).status, 200);
    assert.equal(count('hr_document_uploaded'), before + 1);
    const download = await request(`/hr/employees/${worker1.id}/resume`, as(director));
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('content-type'), 'application/pdf');
    assert.ok(Buffer.from(await download.arrayBuffer()).subarray(0, 5).toString() === '%PDF-');
    assert.ok(count('hr_document_downloaded') >= 1);
    assert.equal((await request(`/hr/employees/${worker1.id}/resume`, as(admin))).status, 403);
    assert.equal((await request(`/hr/employees/${worker2.id}/resume`, as(hr))).status, 404);
  });

  await test('Dismissal sets the status and is audited; nothing is deleted', async () => {
    const before = count('hr_employee_dismissed');
    const profiles = Number(sql(`SELECT count(*) FROM "EmployeeProfiles"`));
    await expect(`/hr/employees/${worker2.id}`, {method: 'PUT', ...as(hr), body: {...card, branchId: 2, passport: null, taxId: null, salary: null, employmentStatus: 'dismissed', dismissalReason: 'По собственному желанию'}}, 204);
    assert.equal(count('hr_employee_dismissed'), before + 1);
    const view = await expect(`/hr/employees/${worker2.id}`, as(hr));
    assert.equal(view.employment.employmentStatus, 'dismissed');
    assert.ok(view.employment.dismissalDate);
    assert.equal((await expect('/hr/employees?status=dismissed', as(hr))).items.length, 1);
    assert.equal(Number(sql(`SELECT count(*) FROM "EmployeeProfiles"`)), profiles);
    assert.ok((await expect(`/hr/employees/${worker2.id}/history`, as(hr))).some(x => x.kind === 'status' && x.newValue === 'dismissed'));
  });

  const total = table => Number(sql(`SELECT count(*) FROM "${table}"`));
  const newUser = (login, patch = {}) => ({login, password: 'Contact-test-pass-1', fullName: 'Контакты ' + login, roles: ['cashier'], phone: '+992 90 111-22-33', phone2: '+992(91)4445566', position: 'Кассир', addressCity: 'Душанбе', addressStreet: 'Рудаки', addressBuilding: '7', addressApartment: '12', ...patch});

  await test('New employee: both numbers are saved normalized together with the account', async () => {
    const created = await expect('/users', {method: 'POST', body: newUser('contacts-ok')}, 201);
    assert.equal(sql(`SELECT concat_ws('|', "Phone", "Phone2") FROM "EmployeeProfiles" WHERE "UserId" = '${created.id}'`), '+992901112233|+992914445566');
    const view = await expect(`/hr/employees/${created.id}`, as(hr));
    assert.equal(view.personal.phone, '+992901112233');
    assert.equal(view.personal.phone2, '+992914445566');
    assert.equal(view.personal.address, 'г. Душанбе, ул. Рудаки, д. 7, кв. 12');
    assert.equal(view.employment.position, 'Кассир');
    const listed = await expect('/hr/employees?q=contacts-ok', as(hr));
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].contactsMissing, false);
  });

  await test('New employee: position and home address are required by the API', async () => {
    const before = [total('Users'), total('EmployeeProfiles')];
    for (const patch of [{position: undefined}, {position: ' '}, {addressCity: undefined}, {addressStreet: undefined}, {addressBuilding: undefined}, {addressApartment: '1', addressCity: undefined}, {addressStreet: 'bad, street'}]) {
      const response = await request('/users', {method: 'POST', body: newUser('onboarding-invalid', patch)});
      assert.equal(response.status, 400, JSON.stringify(patch));
    }
    assert.deepEqual([total('Users'), total('EmployeeProfiles')], before);
  });

  await test('New employee: missing, invalid or identical numbers are rejected and nothing is created', async () => {
    const before = [total('Users'), total('EmployeeProfiles'), count('user_created')];
    for (const [patch, text] of [
      [{phone: undefined}, /основной телефон/], [{phone: '   '}, /основной телефон/],
      [{phone2: undefined}, /дополнительный телефон/], [{phone2: ''}, /дополнительный телефон/],
      [{phone: '901112233'}, /\+992/], [{phone2: '+79001234567'}, /\+992/],
      [{phone: '+992901112233', phone2: '+992 90 111-22-33'}, /различаться/]]) {
      const response = await request('/users', {method: 'POST', body: newUser('contacts-bad', patch)});
      assert.equal(response.status, 400, JSON.stringify(patch));
      assert.match((await response.json()).detail, text);
    }
    assert.deepEqual([total('Users'), total('EmployeeProfiles'), count('user_created')], before);
  });

  await test('New employee: a database failure on the card rolls back the account and the audit', async () => {
    const before = [total('Users'), total('UserRoles'), total('EmployeeProfiles'), total('AuditEvents')];
    sql(`CREATE FUNCTION test_reject_profile() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
      CREATE TRIGGER test_reject_profile BEFORE INSERT ON "EmployeeProfiles" FOR EACH ROW EXECUTE FUNCTION test_reject_profile();`);
    try {
      const response = await request('/users', {method: 'POST', body: newUser('contacts-rollback')});
      assert.ok(response.status >= 400, 'creation must fail, got ' + response.status);
    } finally {
      sql('DROP TRIGGER test_reject_profile ON "EmployeeProfiles"; DROP FUNCTION test_reject_profile();');
    }
    assert.deepEqual([total('Users'), total('UserRoles'), total('EmployeeProfiles'), total('AuditEvents')], before);
    await expect('/users', {method: 'POST', body: newUser('contacts-rollback')}, 201);
  });

  await test('Contacts: stored numbers can be replaced but not removed or made identical', async () => {
    const body = {...card, passport: null, taxId: null, salary: null};
    for (const patch of [{phone: null}, {phone2: null}, {phone2: ''}, {phone2: card.phone}])
      await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(hr), body: {...body, ...patch}}, 400);
    await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(hr), body: {...body, phone2: '+992935556677'}}, 204);
    assert.equal((await expect('/hr/me', as(worker1))).personal, undefined);
    assert.equal((await expect(`/hr/employees/${worker1.id}`, as(hr))).personal.phone2, '+992935556677');
    await expect(`/hr/employees/${worker1.id}`, {method: 'PUT', ...as(worker1), body}, 403);
  });

  await test('Contacts: legacy employee without numbers is flagged, keeps data and stays editable', async () => {
    sql(`UPDATE "EmployeeProfiles" SET "Phone" = NULL, "Phone2" = NULL, "Position" = 'Ветеран' WHERE "UserId" = '${director.id}'`);
    const find = async () => (await expect(`/hr/employees?q=${encodeURIComponent(director.login)}`, as(hr))).items[0];
    assert.equal((await find()).contactsMissing, true);
    const empty = {...card, phone: null, phone2: null, passport: null, taxId: null, salary: null, position: 'Директор', branchId: null};
    await expect(`/hr/employees/${director.id}`, {method: 'PUT', ...as(hr), body: empty}, 204);
    assert.equal((await find()).contactsMissing, true, 'numbers are never invented');
    await expect(`/hr/employees/${director.id}`, {method: 'PUT', ...as(hr), body: {...empty, phone: '+992900000011', phone2: '+992900000012'}}, 204);
    assert.equal((await find()).contactsMissing, false);
  });

  await test('Contacts: employment-level viewers and audit never receive the numbers', async () => {
    const numbers = /931234567|905551234|935556677|901112233|914445566|900000011|900000012/;
    for (const who of [admin, manager1]) {
      assert.doesNotMatch(JSON.stringify(await expect('/hr/employees?pageSize=100', as(who))), numbers);
    }
    const adminView = await expect(`/hr/employees/${worker1.id}`, as(admin));
    assert.doesNotMatch(JSON.stringify(adminView), numbers);
    assert.doesNotMatch(sql(`SELECT string_agg(coalesce("Details", ''), ' ') FROM "AuditEvents"`), numbers);
  });

  await test('Audit events carry readable Russian names', async () => {
    const options = await expect('/audit/options');
    const names = Object.fromEntries(options.actions.map(x => [x.code, x.name]));
    for (const code of ['hr_profile_viewed', 'hr_profile_updated', 'hr_leave_added', 'hr_document_uploaded', 'hr_employee_dismissed']) assert.match(names[code] || '', /[А-Яа-я]/, code);
    const details = sql(`SELECT string_agg("Details", ' ') FROM "AuditEvents" WHERE "Action" LIKE 'hr_%'`);
    for (const plain of ['7654321', TAX_ID, '4321.50']) assert.ok(!details.includes(plain), 'audit details never hold sensitive values');
  });
} finally {
  await api.stop();
  const failed = results.filter(r => r.status === 'failed').length;
  console.log(`V11 HR: ${results.length - failed}/${results.length} passed`);
}
