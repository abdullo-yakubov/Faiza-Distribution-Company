// `npm run demo`: очищает демонстрационную базу, наполняет её вымышленными данными и проверяет вход каждой демо-роли.
// Вся работа с базой и запуск API/интерфейса — в demo-stand.mjs; здесь только подготовка, проверка и адреса.
// Пароли не печатаются: выводятся только пути файлов, где они лежат.
import fs from 'node:fs';
import net from 'node:net';
import {spawnSync} from 'node:child_process';

const apiPort = process.env.FAIZA_DEMO_API_PORT || '5095', webPort = process.env.FAIZA_DEMO_WEB_PORT || '5195';
const stateFile = '.runtime/demo-stand.json';
const credentialsFile = process.env.FAIZA_DEMO_CREDENTIALS || '.runtime/demo-credentials.json';
const roles = ['admin', 'accountant', 'cashier', 'manager', 'auditor', 'storekeeper', 'sales_rep', 'logistician', 'marketer'];

const fail = message => { console.error(message); process.exit(1); };
const run = (command, args) => spawnSync(command, args, {stdio: 'inherit'}).status === 0;
const readState = () => fs.existsSync(stateFile) ? JSON.parse(fs.readFileSync(stateFile, 'utf8')) : {};
const busy = port => new Promise(resolve => {
  const socket = net.connect({host: '127.0.0.1', port: Number(port)});
  socket.once('connect', () => { socket.destroy(); resolve(true); });
  socket.once('error', () => resolve(false));
});

if (!fs.existsSync('.runtime/local.json')) fail('Нет .runtime/local.json. Сначала выполните: npm run setup');
if (!fs.existsSync('frontend/node_modules')) fail('Не установлены зависимости интерфейса. Выполните: npm run setup');
// Отказ для любой не демонстрационной базы — до всех остальных действий.
if (!run(process.execPath, ['scripts/demo-stand.mjs', '--check'])) process.exit(1);
// Чужие процессы не трогаем: занятый порт означает остановку с объяснением.
for (const port of [apiPort, webPort])
  if (await busy(port)) fail(`Порт ${port} занят. Если это прежний демо-стенд: node scripts/demo-stand.mjs --stop`);
if (!run(process.execPath, ['scripts/pg-start.mjs'])) fail('PostgreSQL не запущен.');
if (!run('dotnet', ['build', 'backend/FaizaDistribution.sln', '--nologo', '-v', 'quiet']))
  fail('Сборка не прошла. Если файлы заняты, остановите рабочий проект: npm run stop');

// Останавливаем только то, что запустил этот прогон: PID, появившиеся в файле состояния после него.
const before = readState();
const stopStarted = () => {
  const after = readState();
  for (const pid of ['apiPid', 'webPid'].filter(k => after[k] && after[k] !== before[k]).map(k => after[k])) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
    else try { process.kill(-pid); } catch { /* процесс уже завершён */ }
  }
};
const abort = message => { stopStarted(); fail(message); };

if (!run(process.execPath, ['scripts/demo-stand.mjs', '--reset']))
  abort('Демо-стенд не подготовлен, причина выше. Если базы ещё нет, создайте пустую базу с именем <база>_perf_10k (или задайте FAIZA_DEMO_DB).');

const state = readState();
const staff = JSON.parse(fs.readFileSync(credentialsFile, 'utf8'));
// Ограничение входа — 15 попыток в минуту с адреса: при 429 ждём и повторяем один раз.
const signIn = async (login, password) => {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch(state.api + '/api/auth/login', {method: 'POST', headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1'}, body: JSON.stringify({login, password})});
    if (r.status !== 429 || attempt) return r.status;
    console.log('Ограничение частоты входа, жду минуту…');
    await new Promise(done => setTimeout(done, 61_000));
  }
};

const checks = [{role: 'администратор стенда', login: state.login, password: state.password, file: stateFile},
  ...roles.map(role => {
    const [login, account] = Object.entries(staff).find(([, x]) => x.role === role) ?? [];
    return {role, login, password: account?.password, file: credentialsFile};
  })];
let failed = 0;
console.log('\nПроверка входа:');
for (const c of checks) {
  const status = c.login ? await signIn(c.login, c.password).catch(() => 'нет связи') : 'учётная запись не создана';
  if (status !== 200) failed++;
  console.log(`  ${status === 200 ? 'OK  ' : 'FAIL'} ${c.role}: ${c.login ?? '—'}${status === 200 ? '' : ` (${status})`}`);
}
if (failed) abort(`Не прошли вход: ${failed}. Запущенные процессы остановлены.`);

console.log(`
Интерфейс:  ${state.ui}
API:        ${state.api}
Пароль администратора стенда: ${stateFile}
Пароли демо-сотрудников:      ${credentialsFile}
Остановить стенд: node scripts/demo-stand.mjs --stop`);
