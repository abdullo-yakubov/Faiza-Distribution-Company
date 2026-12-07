// V10.1.2 (F-01): регрессия CSP и фото профиля на Docker/Nginx, а не на Vite. Nginx отдаёт строгую CSP; фото
// показываются через object URL (blob:), поэтому img-src обязан разрешать blob:. Раньше браузер блокировал фото,
// компонент Avatar молча показывал инициалы. Проверяется: заголовок CSP (blob: только в img-src), загрузка фото
// через интерфейс, отрисовка в шапке и карточке профиля в светлой и тёмной теме, отсутствие ошибок CSP в консоли,
// удаление фото и освобождение object URL после выхода.
//   docker compose up -d --build   (или: docker compose -p <имя> up -d)
//   node tests/e2e/avatar-csp.mjs --web=http://127.0.0.1:8085 [--screenshots=docs/v10.1.2/screenshots]
// Первый вход на новой базе: пароль администратора берётся из переменной окружения или локального .env (SEED__ADMINPASSWORD) и сразу
// заменяется случайным; новый пароль сохраняется только в игнорируемом .runtime/docker-e2e-credentials.json.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright-core';

const arg = name => process.argv.find(x => x.startsWith('--' + name + '='))?.split('=').slice(1).join('=');
const web = (arg('web') || 'http://127.0.0.1:8085').replace(/\/$/, '');
const shots = arg('screenshots');
const credentialsFile = arg('credentials') || '.runtime/docker-e2e-credentials.json';
if (shots) fs.mkdirSync(shots, {recursive: true});
const results = [];
const step = async (name, run) => {
  try { await run(); results.push({name, ok: true}); console.log('PASS ' + name); }
  catch (error) { results.push({name, ok: false, error: error.message}); console.error('FAIL ' + name + ': ' + error.message); process.exitCode = 1; throw error; }
};

// ---------- Учётная запись администратора тестового стенда (секреты не печатаются) ----------
const envValue = key => process.env[key] || (fs.existsSync('.env') ? fs.readFileSync('.env', 'utf8').split(/\r?\n/).find(l => l.startsWith(key + '='))?.slice(key.length + 1).trim() : undefined);
const call = async (url, {method = 'GET', body, token} = {}) => {
  const response = await fetch(web + '/api' + url, {method, headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: body === undefined ? undefined : JSON.stringify(body)});
  const text = await response.text();
  return {status: response.status, json: text ? JSON.parse(text) : null};
};
async function credentials() {
  const login = envValue('SEED__ADMINLOGIN') || 'admin';
  if (fs.existsSync(credentialsFile)) {
    const saved = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
    if (saved.web === web && (await call('/auth/login', {method: 'POST', body: {login: saved.login, password: saved.password}})).status === 200) return saved;
  }
  const initial = envValue('SEED__ADMINPASSWORD');
  assert.ok(initial, 'SEED__ADMINPASSWORD is not set in .env and no saved credentials match');
  const first = await call('/auth/login', {method: 'POST', body: {login, password: initial}});
  assert.equal(first.status, 200, 'first admin login failed (the stand is not fresh? remove ' + credentialsFile + ' or use a new Compose project)');
  const password = crypto.randomBytes(14).toString('hex') + 'Aa1';
  const changed = await call('/auth/change-password', {method: 'POST', token: first.json.accessToken, body: {oldPassword: initial, newPassword: password}});
  assert.equal(changed.status, 200, 'password change failed');
  const saved = {web, login, password};
  fs.mkdirSync(path.dirname(credentialsFile), {recursive: true});
  fs.writeFileSync(credentialsFile, JSON.stringify(saved, null, 2), {mode: 0o600});
  return saved;
}

const executable = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium']
  .filter(Boolean).find(file => fs.existsSync(file));
const browser = await chromium.launch({executablePath: executable, headless: true});
const cspErrors = [], pageErrors = [];
try {
  await step('Nginx CSP allows blob: only for images and keeps the other directives strict', async () => {
    const response = await fetch(web + '/');
    const csp = response.headers.get('content-security-policy') || '';
    const directives = Object.fromEntries(csp.split(';').map(x => x.trim()).filter(Boolean).map(x => { const [name, ...values] = x.split(/\s+/); return [name, values]; }));
    assert.deepEqual(directives['img-src'], ["'self'", 'data:', 'blob:']);
    assert.deepEqual(directives['script-src'], ["'self'"]);
    assert.deepEqual(directives['default-src'], ["'self'"]);
    assert.deepEqual(directives['object-src'], ["'none'"]);
    assert.deepEqual(directives['frame-ancestors'], ["'none'"]);
    for (const [name, values] of Object.entries(directives)) if (name !== 'img-src') assert.ok(!values.includes('blob:'), name + ' must not allow blob:');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(response.headers.get('x-frame-options'), 'DENY');
  });

  const account = await credentials();
  const context = await browser.newContext({viewport: {width: 1366, height: 768}});
  const page = await context.newPage();
  page.on('console', m => { if (/Content Security Policy|Refused to load/i.test(m.text())) cspErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(e.message));
  // Фото: квадратный PNG, нарисованный в браузере (клиент перекодирует его в WebP 256×256 без метаданных).
  const photo = path.resolve('.runtime/e2e-avatar.png');
  let blobUrl;

  await step('Login through Nginx and upload a profile photo in the interface', async () => {
    await page.goto(web);
    await page.locator('[name=login]').fill(account.login);
    await page.locator('[name=password]').fill(account.password);
    await page.locator('button.primary').click();
    await page.locator('.sidebar').waitFor({timeout: 30000});
    const png = await page.evaluate(async () => {
      const c = document.createElement('canvas'); c.width = c.height = 320; const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 320, 320); grad.addColorStop(0, '#0b1f4d'); grad.addColorStop(1, '#2563eb');
      g.fillStyle = grad; g.fillRect(0, 0, 320, 320); g.fillStyle = '#fff'; g.font = 'bold 120px sans-serif'; g.fillText('F', 120, 205);
      return c.toDataURL('image/png').split(',')[1];
    });
    fs.writeFileSync(photo, Buffer.from(png, 'base64'));
    await page.locator('.fc-profile').first().click();
    await page.getByRole('menuitem', {name: /Мой профиль/}).click();
    const input = page.locator('.fz-profile input[type=file]');
    await input.setInputFiles(photo);
    await page.locator('.fz-profile button', {hasText: /Заменить фото/}).waitFor({timeout: 20000});
  });

  // Живость object URL проверяется загрузкой картинки: fetch(blob:) запрещён connect-src 'self', и так должно оставаться.
  const loads = url => page.evaluate(u => new Promise(resolve => { const i = new Image(); i.onload = () => resolve(true); i.onerror = () => resolve(false); i.src = u; }), url);
  const rendered = selector => page.waitForFunction(s => {
    const img = document.querySelector(s);
    return img && img.src.startsWith('blob:') && img.complete && img.naturalWidth > 0;
  }, selector, {timeout: 15000});

  for (const theme of ['light', 'dark']) {
    await step(`Photo renders from a blob: URL in the header (${theme} theme)`, async () => {
      await page.evaluate(value => { localStorage.setItem('faiza-theme', value); }, theme);
      await page.reload();
      await page.locator('.sidebar').waitFor();
      await rendered('.fc-profile img');
      blobUrl = await page.locator('.fc-profile img').first().getAttribute('src');
      await page.locator('.fc-profile').first().click();
      await rendered('.fc-profile-card img');
      if (shots) await page.screenshot({path: path.join(shots, `avatar-header-${theme}.png`)});
      await page.keyboard.press('Escape');
    });
  }

  await step('Profile dialog shows the photo; removal falls back to initials', async () => {
    await page.locator('.fc-profile').first().click();
    await page.getByRole('menuitem', {name: /Мой профиль/}).click();
    await rendered('.fz-profile img');
    if (shots) await page.screenshot({path: path.join(shots, 'avatar-profile-dialog.png')});
    await page.locator('.fz-profile button', {hasText: /Удалить фото/}).click();
    await page.locator('.fz-profile button', {hasText: /Загрузить фото/}).waitFor();
    await page.waitForFunction(() => !document.querySelector('.fc-profile img'));
    // Возвращаем фото, чтобы проверить освобождение URL при выходе.
    await page.locator('.fz-profile input[type=file]').setInputFiles(photo);
    await page.locator('.fz-profile button', {hasText: /Заменить фото/}).waitFor({timeout: 20000});
    await page.getByRole('button', {name: 'Закрыть', exact: true}).click();
    await page.locator('.fz-profile').waitFor({state: 'detached'});
    await rendered('.fc-profile img');
    blobUrl = await page.locator('.fc-profile img').first().getAttribute('src');
  });

  await step('Logout revokes the object URL so the photo does not survive into the next session', async () => {
    assert.equal(await loads(blobUrl), true, 'object URL is alive before logout');
    await page.locator('.fc-profile').first().click();
    await page.getByRole('menuitem', {name: /Выйти из системы/}).click();
    await page.locator('[name=login]').waitFor();
    assert.equal(await loads(blobUrl), false, 'object URL must be revoked after logout');
  });

  await step('No CSP violations or uncaught page errors were reported by the browser', async () => {
    assert.deepEqual(cspErrors, []);
    assert.deepEqual(pageErrors, []);
  });
  await context.close();
} finally {
  await browser.close();
  fs.mkdirSync('.runtime', {recursive: true});
  fs.writeFileSync('.runtime/avatar-csp-results.json', JSON.stringify({web, results, cspErrors, pageErrors}, null, 2));
  console.log(`Avatar/CSP: ${results.filter(r => r.ok).length}/${results.length} passed`);
}
