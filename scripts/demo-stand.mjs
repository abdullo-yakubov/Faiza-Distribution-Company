// Отдельный ДЕМО-стенд с вымышленными данными: свой API (5095) и интерфейс (5195) на одноразовой базе.
// Рабочая база и её администратор не затрагиваются. Администратор стенда создаётся штатным первым запуском
// (Seed__AdminPassword → обязательная смена пароля через API), данные наполняются сид-скриптами через REST API,
// то есть с той же проверкой, нумерацией и аудитом, что в работе.
//
//   node scripts/pg-start.mjs && dotnet build backend/FaizaDistribution.sln
//   node scripts/demo-stand.mjs --reset        # пересоздать стенд с нуля и наполнить
//   node scripts/demo-stand.mjs                # запустить уже наполненный стенд
//   остановка: node scripts/demo-stand.mjs --stop (npm run stop стенд не трогает)
//   всё одной командой с проверкой входа: npm run demo (scripts/demo.mjs)
//
// Вход: логин и пароль администратора стенда — в .runtime/demo-stand.json, пароли демо-сотрудников —
// в .runtime/demo-credentials.json (обе папки вне Git).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {pgTool} from '../tests/support/environment.mjs';

const reset = process.argv.includes('--reset');
const apiPort = process.env.FAIZA_DEMO_API_PORT || '5095', webPort = process.env.FAIZA_DEMO_WEB_PORT || '5195';

// --stop: остановить API и интерфейс стенда (процессы, слушающие его порты), не трогая рабочий проект.
if (process.argv.includes('--stop')) {
  const listing = process.platform === 'win32' ? spawnSync('netstat', ['-ano'], {encoding: 'utf8'}).stdout : '';
  for (const port of [apiPort, webPort]) {
    const pid = listing.split(/\r?\n/).map(l => l.trim().split(/\s+/)).find(c => c[1]?.endsWith(':' + port) && c[3] === 'LISTENING')?.[4];
    if (!pid) { console.log(`Порт ${port}: не занят`); continue; }
    const r = spawnSync('taskkill', ['/PID', pid, '/T', '/F'], {encoding: 'utf8'});
    console.log(`Порт ${port}: ${r.status === 0 ? 'остановлен' : 'не удалось остановить'}`);
  }
  process.exit(0);
}
const api = `http://127.0.0.1:${apiPort}`, web = `http://127.0.0.1:${webPort}`;
const local = JSON.parse(fs.readFileSync('.runtime/local.json', 'utf8'));
const fields = Object.fromEntries(local.ConnectionStrings__CashDb.split(';').filter(Boolean).map(p => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));
const database = process.env.FAIZA_DEMO_DB || `${fields.Database}_perf_10k`;
const demoName = '^faiza_[a-z0-9_]+_(perf|demo)_[a-z0-9]+$';
const refuse = message => { console.error(message); process.exit(1); };
if (!new RegExp(demoName).test(database)) refuse('Демо-стенд работает только с одноразовой базой faiza_<имя>_perf_* или _demo_*.');
// Строка подключения должна однозначно указывать на локальный сервер: Npgsql не различает регистр ключей и знает синонимы,
// поэтому второй Host/Server или Database/DB увёл бы API на другую базу, чем та, что проверена здесь.
const keys = Object.keys(fields).map(k => k.trim().toLowerCase());
if (!['127.0.0.1', 'localhost', '::1'].includes(fields.Host) || !fields.Database
  || keys.filter(k => k === 'host' || k === 'server').length !== 1 || keys.filter(k => k === 'database' || k === 'db').length !== 1)
  refuse('Демо-стенд работает только с локальным сервером: в ConnectionStrings__CashDb нужны ровно один Host (127.0.0.1, localhost или ::1) и один Database.');
if (process.argv.includes('--check')) process.exit(0);
const stateFile = '.runtime/demo-stand.json';
const state = fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
const up = async url => { try { return (await fetch(url)).ok; } catch { return false; } };
const wait = async (url, what) => { for (let i = 0; i < 240; i++) { if (await up(url)) return; await new Promise(r => setTimeout(r, 500)); } throw new Error(what + ' не запустился'); };

if (reset) {
  // Работающий API держит прежнюю схему и не накатит миграции заново.
  if (await up(api + '/health')) refuse('API стенда уже запущен. Сначала остановите стенд: node scripts/demo-stand.mjs --stop');
  // Имя базы проверяется ещё раз на самом соединении, в одном блоке с удалением схемы.
  const sql = `DO $$ BEGIN IF current_database() <> '${database}' OR current_database() !~ '${demoName}' THEN RAISE EXCEPTION 'not a demo database'; END IF; DROP SCHEMA public CASCADE; CREATE SCHEMA public; END $$;`;
  const {PGHOSTADDR, PGSERVICE, ...pgEnv} = process.env; // не дают переменным окружения подменить адрес сервера
  const r = spawnSync(pgTool('psql'), ['-h', fields.Host, '-p', fields.Port || '5432', '-U', fields.Username, '-d', database, '-w', '-qtA', '-v', 'ON_ERROR_STOP=1', '-c', sql],
    {env: {...pgEnv, PGPASSWORD: fields.Password}, encoding: 'utf8'});
  if (r.status !== 0) { console.error(r.stderr || r.error?.message); process.exit(1); }
  fs.rmSync('.runtime/demo-keys', {recursive: true, force: true});
  delete state.password;
  console.log(`База ${database} очищена.`);
}

const initial = crypto.randomBytes(12).toString('hex') + 'Aa1';
if (!(await up(api + '/health'))) {
  const env = {...process.env, ...local, ConnectionStrings__CashDb: local.ConnectionStrings__CashDb.replace(/Database=[^;]+/, 'Database=' + database),
    ASPNETCORE_URLS: api, ASPNETCORE_ENVIRONMENT: 'Development', Logs__Directory: '.runtime/demo-logs', DataProtection__KeysDirectory: '.runtime/demo-keys',
    Seed__AdminLogin: 'admin', Seed__AdminPassword: initial, Recovery__Origin: web, Backups__IntervalHours: '0', Backups__Directory: '.runtime/demo-backups'};
  const log = fs.openSync('.runtime/demo-api.log', 'a');
  const child = spawn('dotnet', ['run', '--no-build', '--project', 'backend/src/FaizaDistribution.Api'], {env, stdio: ['ignore', log, log], detached: true, windowsHide: true});
  child.unref(); state.apiPid = child.pid;
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2)); // PID нужен demo.mjs, даже если запуск дальше не удастся
  await wait(api + '/health', 'API стенда');
}
const call = async (p, {method = 'GET', body, token} = {}) => {
  const r = await fetch(api + '/api' + p, {method, headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body && JSON.stringify(body)});
  const text = await r.text(); return {status: r.status, data: text ? JSON.parse(text) : null};
};
if (!state.password) {
  // Первый вход: начальный пароль (только в памяти этого процесса) сразу меняется на постоянный пароль стенда.
  const first = await call('/auth/login', {method: 'POST', body: {login: 'admin', password: initial}});
  if (first.status !== 200) throw new Error('Первый вход администратора стенда: ' + first.status + ' ' + JSON.stringify(first.data));
  const password = crypto.randomBytes(12).toString('hex') + 'Aa1';
  const changed = await call('/auth/change-password', {method: 'POST', token: first.data.accessToken, body: {oldPassword: initial, newPassword: password}});
  if (changed.status !== 200) throw new Error('Смена пароля администратора стенда: ' + changed.status);
  state.password = password;
}
Object.assign(state, {ui: web, api, database, login: 'admin'});
fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));

if (reset) {
  const seedEnv = {...process.env, FAIZA_DEMO: '1', FAIZA_API: api, FAIZA_ADMIN_LOGIN: 'admin', FAIZA_ADMIN_PASSWORD: state.password};
  for (const script of ['scripts/seed-demo-v81.mjs', 'tests/e2e/agent01-seed-distribution.mjs', 'scripts/seed-demo-erp.mjs'].filter(f => fs.existsSync(f))) {
    console.log('Наполнение: ' + script);
    const r = spawnSync(process.execPath, [script], {env: seedEnv, stdio: 'inherit'});
    if (r.status !== 0) { console.error('Ошибка наполнения: ' + script); process.exit(1); }
  }
}

if (!(await up(web))) {
  const log = fs.openSync('.runtime/demo-web.log', 'a');
  const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', webPort, '--strictPort', '--configLoader', 'runner'],
    {cwd: 'frontend', env: {...process.env, API_PROXY: api}, stdio: ['ignore', log, log], detached: true, windowsHide: true});
  vite.unref(); state.webPid = vite.pid;
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
  await wait(web, 'Интерфейс стенда');
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
}
console.log(`Демо-стенд: ${web} (API ${api}). Вход администратора стенда — ${stateFile}, демо-сотрудники — .runtime/demo-credentials.json`);
