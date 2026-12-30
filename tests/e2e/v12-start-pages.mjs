// Стартовые страницы ролей без доступа к кассе (ошибка B1): вход, перезагрузка и прямые ссылки в настоящем браузере.
// Запуск: (cd tests/e2e && npm ci), затем node tests/e2e/v12-start-pages.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {chromium} from 'playwright-core';
import {loadConfig, pgBin, pgTool} from '../support/environment.mjs';
import {homePage} from '../../frontend/src/app/access.js';

const cfg = loadConfig();
cfg.ConnectionStrings__CashDb = cfg.ConnectionStrings__CashDb.replace(/Database=([^;]+)/, 'Database=$1_test');
const fields = Object.fromEntries(cfg.ConnectionStrings__CashDb.split(';').filter(Boolean).map(x => x.split('=')));
assert.match(fields.Database, /^faiza_[a-z0-9]+_test$/);
const password = crypto.randomBytes(12).toString('hex') + 'Aa1', web = 'http://127.0.0.1:5183';
Object.assign(cfg, {ASPNETCORE_URLS: 'http://127.0.0.1:5081', ASPNETCORE_ENVIRONMENT: 'Test', Seed__AdminLogin: 'admin', Seed__AdminPassword: crypto.randomBytes(12).toString('hex') + 'Aa1',
  Jwt__Issuer: 'FaizaCash', Jwt__Audience: 'FaizaCash', Frontend__Origins: web, Logs__Directory: '.runtime/test-logs',
  ConnectionStrings__RestoreTest: cfg.ConnectionStrings__CashDb.replace(/Database=([^;]+)_test/, 'Database=$1_restore'), Backups__Directory: path.resolve('.runtime/e2e-backups'),
  Backups__EncryptionKey: crypto.randomBytes(32).toString('base64'), ...(pgBin ? {Backups__PostgresBin: pgBin} : {})});
fs.mkdirSync('.runtime', {recursive: true});
const lock = '.runtime/database-tests.lock';
fs.closeSync(fs.openSync(lock, 'wx'));
const children = [];
process.on('exit', () => {fs.rmSync(lock, {force: true}); children.forEach(x => x.kill());});
const reset = spawnSync(pgTool('psql'), ['-h', '127.0.0.1', '-U', fields.Username, '-d', fields.Database, '-w', '-v', 'ON_ERROR_STOP=1'],
  {env: {...process.env, PGPASSWORD: fields.Password}, input: 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;', encoding: 'utf8'});
assert.equal(reset.status, 0, reset.stderr);
const log = fs.openSync('.runtime/e2e-server.log', 'w');
const run = (command, args, options) => children.push(spawn(command, args, {stdio: ['ignore', log, log], ...options}));
run('dotnet', [(process.env.FAIZA_API_DLL||'backend/src/FaizaDistribution.Api/bin/Debug/net10.0/FaizaDistribution.Api.dll')], {env: {...process.env, ...cfg}});
run(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5183', '--strictPort', '--configLoader', 'runner'], {cwd: 'frontend', env: {...process.env, API_PROXY: 'http://127.0.0.1:5081'}});
async function ready(url) {
  for (let i = 0; i < 400; i++) {
    try {if ((await fetch(url)).ok) return;} catch {}
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(url + ' не отвечает, см. .runtime/e2e-server.log');
}

const browser = await (async () => {
  await Promise.all([ready('http://127.0.0.1:5081/health'), ready(web)]);
  return chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {channel: 'chrome'});
})();
const problems = [];
let page, current = '';
const newPage = async () => {
  page = await (await browser.newContext({viewport: {width: 1440, height: 900}, locale: 'ru-RU', timezoneId: 'Asia/Dushanbe'})).newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => {if (response.status() >= 500) problems.push(response.status() + ' ' + response.url());});
};
const step = async (name, action) => {current = name; await action(); console.log('PASS ' + name);};

// Первый вход с обязательной сменой временного пароля.
const signIn = async (login, temporary) => {
  await page.locator('[name=login]').fill(login);
  await page.locator('[name=password]').fill(temporary);
  await page.locator('button.primary').click();
  const inputs = page.locator('form input');
  await inputs.nth(1).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('form input').length >= 2 && !document.querySelector('[name=login]'));
  await inputs.nth(0).fill(temporary);
  for (let i = 1; i < await inputs.count(); i++) await inputs.nth(i).fill(password);
  await page.locator('form button.primary').click();
  await page.locator('.sidebar').waitFor();
};
// Страница открыта, адрес совпадает, отказа в доступе нет.
const landedOn = async (id, where) => {
  await page.locator('.sidebar').waitFor();
  await page.waitForFunction(hash => location.hash.split('?')[0] === hash && !document.querySelector('.v5-skeleton'), '#/' + id);
  assert.equal(await page.locator('.fc-status-page').count(), 0, where);
};

const employees = ['storekeeper', 'sales_rep', 'logistician', 'marketer'].map((role, index) => ({
  role, login: 'start' + index, temporary: 'Temporary-pass-' + index, fullName: 'Сотрудник ' + (index + 1),
  phone: '+99290000010' + index, phone2: '+99290000020' + index
}));

try {
  await step('Администратор заводит сотрудников четырёх ролей', async () => {
    await newPage();
    await page.goto(web);
    await signIn('admin', cfg.Seed__AdminPassword);
    await page.locator('.sidebar a[href="#/users"]').click();
    const dialog = page.getByRole('dialog');
    for (const employee of employees) {
      await page.getByRole('button', {name: 'Добавить сотрудника', exact: true}).click();
      const values = {fullName: employee.fullName, login: employee.login, password: employee.temporary, phone: employee.phone, phone2: employee.phone2,
        position: 'Сотрудник', addressCity: 'Душанбе', addressStreet: 'Рудаки', addressBuilding: '1'};
      for (const [name, value] of Object.entries(values)) await dialog.locator(`[name=${name}]`).fill(value);
      for (const box of await dialog.locator('[name=roles]').all()) await box.setChecked(await box.getAttribute('value') === employee.role);
      await dialog.getByRole('button', {name: 'Сохранить', exact: true}).click();
      await dialog.waitFor({state: 'detached'});
    }
  });
  for (const employee of employees) {
    const home = homePage([employee.role]);
    await step(employee.role + ': после первого входа открыта своя страница', async () => {
      await newPage();
      await page.goto(web);
      await signIn(employee.login, employee.temporary);
      await landedOn(home, 'first login');
    });
    await step(employee.role + ': перезагрузка, пустой адрес и #/overview', async () => {
      await page.reload();
      await landedOn(home, 'reload');
      for (const address of [web + '/', web + '/#/overview']) {
        // Смена только якоря не перезагружает приложение, поэтому перезагрузка явная.
        await page.goto(address);
        await page.reload();
        await landedOn(home, address);
      }
    });
    await step(employee.role + ': разрешённая прямая ссылка открывается, запрещённая даёт 403', async () => {
      await page.goto(web + '/#/security');
      await page.reload();
      await landedOn('security', 'deep link');
      await page.evaluate(() => {location.hash = '#/users';});
      await page.locator('.fc-status-page').getByText('403', {exact: true}).waitFor();
    });
  }
  assert.deepEqual(problems, []);
  console.log('Стартовые страницы ролей проверены в браузере.');
} catch (error) {
  console.error('FAIL ' + current + ': ' + error.message + ' URL=' + page?.url());
  await page?.screenshot({path: '.runtime/e2e-failure.png'}).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  children.forEach(x => x.kill());
  fs.closeSync(log);
}
process.exit(process.exitCode || 0);
