// V1.0.1: новые модули в настоящем браузере для всех 18 ролей — ширины 360/768/1024/1440, светлая и тёмная темы.
// Проверяет горизонтальное переполнение, ошибки консоли и API, кнопки без подписи. Пустая база <имя>_test, синтетические данные.
// Запуск из корня: node tests/e2e/v101-modules.mjs [--screenshots=<каталог>]
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {chromium} from 'playwright-core';
import {startApi, newPassword} from '../support/v81-harness.mjs';
import {phones} from '../support/phones.mjs';

const web = 'http://127.0.0.1:5183';
const shots = process.argv.find(x => x.startsWith('--screenshots='))?.split('=')[1];
if (shots) fs.mkdirSync(shots, {recursive: true});
const api = await startApi({name: 'v101-browser', extra: {Security__RequireTwoFactor: 'false', Frontend__Origins: web}});
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '5183', '--strictPort', '--configLoader', 'runner'],
  {cwd: 'frontend', env: {...process.env, API_PROXY: 'http://127.0.0.1:5081'}, stdio: 'ignore'});
let browser;

const modules = ['workspace', 'executive', 'fincenter', 'approvalcenter', 'strategy', 'processes', 'orgchart', 'branchcenter', 'accesscenter', 'requests', 'mytrips'];
const codes = ['superadmin', 'admin', 'director', 'cfo', 'chief_accountant', 'accountant', 'cashier', 'branch_manager', 'manager', 'hr',
  'storekeeper', 'sales_rep', 'logistician', 'marketer', 'auditor', 'procurement_specialist', 'treasurer', 'driver'];
const widths = [360, 768, 1024, 1440];

try {
  const root = await api.bootstrapAdmin();
  const currency = (await api.expect('/currencies')).find(x => x.code === 'TJS');
  const box = (await api.expect('/cashboxes', {method: 'POST', body: {name: 'Касса филиала 1', currencyId: currency.id, branchId: 1}}, 201)).id;
  const users = {};
  for (const code of codes) {
    const login = code + '_ui', password = newPassword();
    const user = await api.expect('/users', {method: 'POST', body: {...phones, login, password, fullName: 'Сотрудник ' + code, roles: [code], mustChangePassword: false,
      ...(['superadmin', 'admin'].includes(code) ? {confirmPassword: root.password} : {})}}, 201);
    await api.expect('/access', {method: 'POST', body: {userId: user.id, cashboxId: box}}, 204);
    users[code] = {login, password};
  }
  for (let i = 0; i < 200; i++) {try {if ((await fetch(web)).ok) break;} catch {} await new Promise(r => setTimeout(r, 250));}
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {channel: 'chrome'});

  for (const code of codes) {
    const {login, password} = users[code];
    const session = await api.expect('/auth/login', {method: 'POST', body: {login, password}, auth: null});
    const sections = (await api.expect('/auth/permissions', {auth: session.accessToken})).sections;
    const visible = modules.filter(m => sections.includes(m));
    await api.test(`${code}: ${visible.join(', ')}`, async () => {
      const context = await browser.newContext({viewport: {width: 1440, height: 900}, locale: 'ru-RU', timezoneId: 'Asia/Dushanbe', reducedMotion: 'reduce'});
      const page = await context.newPage();
      page.setDefaultTimeout(20000);
      const problems = [];
      let signedIn = false, where = 'login';
      page.on('pageerror', e => problems.push(`${where}: ${e.message.slice(0, 200)}`));
      page.on('console', m => {if (signedIn && m.type() === 'error') problems.push(`${where}: console ${m.text().slice(0, 200)}`);});
      page.on('response', r => {if (signedIn && r.status() >= 400 && r.status() !== 401 && r.url().includes('/api/')) problems.push(`${where}: ${r.status()} ${new URL(r.url()).pathname}`);});
      try {
        await page.goto(web);
        await page.locator('[name=login]').fill(login);
        await page.locator('[name=password]').fill(password);
        await page.locator('button.primary').click();
        await page.locator('.sidebar').waitFor({state: 'attached'});
        signedIn = true;
        for (const theme of ['light', 'dark']) {
          await page.evaluate(value => {document.documentElement.dataset.theme = value;}, theme);
          for (const name of visible) {
            where = `${name} ${theme}`;
            await page.evaluate(hash => {location.hash = hash;}, '#/' + name);
            // A hash change does not reset "networkidle": wait until the new page has rendered and its loaders are gone.
            await page.waitForTimeout(400);
            await page.waitForFunction(() => !document.querySelector('main .loader, main .v5-skeleton'));
            await page.waitForTimeout(200);
            const failed = await page.locator('main .page-state[role=alert]').allInnerTexts();
            if (failed.length) problems.push(`${where}: error state ${failed[0].slice(0, 120)}`);
            for (const width of widths) {
              await page.setViewportSize({width, height: width < 768 ? 800 : 900});
              await page.waitForTimeout(150);
              const info = await page.evaluate(() => ({
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                widest: [...document.querySelectorAll("body *")].filter(el => el.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !el.closest(".sidebar"))
                  .slice(0, 4).map(el => el.tagName.toLowerCase() + "." + [...el.classList].join(".") + " " + Math.round(el.getBoundingClientRect().right)).join(", "),
                headings: document.querySelectorAll('main h1, main h2').length,
                unlabeled: [...document.querySelectorAll('main button, main a[href]')].filter(el => el.getBoundingClientRect().width
                  && !(el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent.trim())).map(el => el.outerHTML.slice(0, 80)),
              }));
              if (info.overflow > 1) problems.push(`${where} ${width}px: horizontal overflow ${info.overflow}px [${info.widest}]`);
              if (!info.headings) problems.push(`${where} ${width}px: no heading`);
              if (info.unlabeled.length) problems.push(`${where} ${width}px: unlabeled ${info.unlabeled[0]}`);
              if (shots && (width === 360 || width === 1440)) await page.screenshot({path: path.join(shots, `${code}-${name}-${width}-${theme}.png`)});
            }
          }
        }
      } finally {await context.close();}
      if (problems.length) throw new Error('\n  ' + [...new Set(problems)].slice(0, 15).join('\n  '));
    });
  }
} finally {
  await browser?.close();
  vite.kill();
  await api.stop();
}
