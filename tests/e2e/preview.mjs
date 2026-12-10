// Визуальный предпросмотр собранного интерфейса без сервера и базы данных: Playwright подменяет все запросы,
// отдаёт файлы из frontend/dist и отвечает на /api синтетическими данными. Это проверка вёрстки, а не API.
//   npm --prefix frontend run build && node tests/e2e/preview.mjs --out=<папка> [--pages=overview,dashboard]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dist = path.join(root, 'frontend/dist');
const arg = (name, fallback) => process.argv.find(a => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const out = path.resolve(arg('out', path.join(root, '.runtime/preview')));
const pages = arg('pages', 'overview,dashboard').split(',');
const origin = 'http://faiza.preview';

const day = offset => new Date(Date.now() - offset * 86400000).toISOString().slice(0, 10);
const days = Array.from({length: 30}, (_, i) => 29 - i);
const income = i => 8200 + ((i * 37) % 17) * 640;
const expense = i => 5100 + ((i * 53) % 13) * 590;
let running = 184000;
const cashflow = days.map(i => ({date: day(i), income: income(i).toFixed(2), expense: expense(i).toFixed(2), net: (income(i) - expense(i)).toFixed(2)}));
const balanceTrend = cashflow.map(x => ({date: x.date, balance: (running += Number(x.net)).toFixed(2)}));
const boxes = [
  {id: 1, code: 'DSH-1', name: 'Главная касса', branchId: 1, branch: 'Душанбе', currency: 'TJS', balance: '182450.00', active: true, limit: '250000.00'},
  {id: 2, code: 'KHJ-1', name: 'Касса Худжанд', branchId: 2, branch: 'Худжанд', currency: 'TJS', balance: '96300.50', active: true, limit: '90000.00'},
  {id: 3, code: 'BKH-1', name: 'Касса Бохтар', branchId: 3, branch: 'Бохтар', currency: 'TJS', balance: '41275.25', active: true, limit: null}
];
const operations = Array.from({length: 6}, (_, i) => ({
  id: 1042 - i, cashboxId: boxes[i % 3].id, date: day(i), type: i % 3 === 2 ? 'expense' : 'income', status: i === 1 ? 'draft' : 'posted',
  amount: (1850 + i * 735.5).toFixed(2), description: ['Оплата от торговой точки', 'Выручка по накладной', 'Расход на топливо'][i % 3],
  documentNumber: 'КО-' + (1042 - i), transfer: false, category: 'Продажи', counterparty: 'Тестовый клиент', createdByName: 'Демо Кассир', version: 1
}));
const sum = key => cashflow.reduce((total, x) => total + Number(x[key]), 0).toFixed(2);
const dashboard = {
  period: {from: day(29), to: day(0)}, totalBalance: '320025.75', income: sum('income'), expense: sum('expense'), net: sum('net'),
  operationCount: 214, activeCashboxes: 3, transfers: '18500.00', overdue: '12340.00', canViewDebts: true, balances: boxes,
  branches: boxes.map(b => ({id: b.branchId, name: b.branch, balance: b.balance})),
  categories: [['Закупка товара', 91200], ['Заработная плата', 38400], ['Транспорт', 17650], ['Аренда', 12000], ['Прочие расходы', 5400]].map(([name, amount]) => ({name, type: 'expense', amount: amount.toFixed(2)})),
  debts: [{direction: 'receivable', total: '68400.00'}, {direction: 'payable', total: '41250.00'}],
  debtStatuses: [{status: 'open', count: 9, total: '74300.00'}, {status: 'partially_paid', count: 4, total: '35350.00'}],
  periodTotals: {todayIncome: '11400.00', todayExpense: '6280.00', weekIncome: '81250.00', weekExpense: '52610.00', monthIncome: '142800.00', monthExpense: '98230.00'},
  cashflow, balanceTrend, latestOperations: operations, openShifts: [{id: 31, cashboxId: 1, date: day(0), openingBalance: '176000.00', status: 'open'}],
  warnings: [{code: 'cash_limit', cashboxId: 2, message: 'Худжанд · Касса Худжанд: превышение лимита', amount: '6300.50'}, {code: 'overdue_debt', message: 'Просроченная задолженность', amount: '12340.00'}]
};
const page = items => ({items, total: items.length, page: 1, pageSize: 15});
const routes = {
  '/auth/refresh': {accessToken: 'preview', user: {id: 'preview', login: 'demo', fullName: 'Демо Администратор', active: true, mustChangePassword: false, roles: ['admin']}},
  '/cashboxes': boxes, '/categories': [], '/counterparties': [], '/roles': [], '/access': [], '/representatives': [],
  '/settings': {name: 'ООО «Фаиза»', currency: 'TJS'}, '/settings/security': {separateAdminDuties: false},
  '/audit/options': {actions: [], entities: [], users: []},
  '/dashboard': dashboard,
  '/summary': {from: day(29), to: day(0), opening: '152000.00', activationAmount: '0.00', income: sum('income'), expense: sum('expense'), closing: '182450.00'},
  '/analytics': cashflow.flatMap(x => [{date: x.date, type: 'income', amount: x.income}, {date: x.date, type: 'expense', amount: x.expense}]),
  '/category-summary': dashboard.categories,
  '/operations': page(operations),
  '/analytics/finance': {insights: []},
  '/notifications': {items: [], total: 0},
  '/distribution/warehouses': [{id: 1, code: 'WH-1', name: 'Основной склад', branch: 'Душанбе', active: true}],
  '/distribution/stock': page([]), '/distribution/stock-documents': page([]),
  '/distribution/stock/lots': [[1, 'Сок яблочный 1 л', 'L-2026-114', 480], [2, 'Вода питьевая 0,5 л', 'L-2026-120', 1260], [3, 'Печенье овсяное', 'L-2026-098', 75]]
    .map(([id, product, lotNumber, onHand]) => ({balanceId: id, productId: id, lotId: id, locationId: 1, product, lotNumber, onHand, available: onHand, state: 'available', zone: 'A', location: 'A-0' + id, expiryDate: day(-40 * id), expiry: 'ok'})),
  '/distribution/stock/alerts': {warningDays: 30, expiredLots: 1, expiringLots: 4, draftDocuments: 2, inTransitDocuments: 0, activeReservations: 3},
  '/distribution/sales-orders': page([]), '/distribution/shipments': page([]), '/distribution/trips': page([]),
  '/users': page([]),'/approvals': page([]), '/audit': page([]), '/backups/status': {lastSuccessfulAt: new Date().toISOString()}
};
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json'};

if (!fs.existsSync(path.join(dist, 'index.html'))) throw new Error('Сначала соберите фронтенд: npm --prefix frontend run build');
fs.mkdirSync(out, {recursive: true});
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath: process.env.CHROMIUM_PATH} : {channel: 'chrome'});
const problems = [];
for (const [label, width, height, theme] of [['desktop', 1440, 900, 'light'], ['desktop-dark', 1440, 900, 'dark'], ['mobile', 360, 780, 'light']]) {
  const context = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
  await context.addInitScript(value => localStorage.setItem('faiza-theme', value), theme);
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith('/api/')) {
      const found = routes[url.pathname.slice(4)];
      // Списки сервера отдают массив без page и страницу с ним.
      const body = Array.isArray(found) && url.searchParams.has('page') ? page(found) : found;
      return route.fulfill({status: body === undefined ? 404 : 200, contentType: 'application/json', body: JSON.stringify(body ?? {})});
    }
    const file = path.join(dist, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(dist) || !fs.existsSync(file)) return route.fulfill({status: 404, body: ''});
    return route.fulfill({contentType: types[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file)});
  });
  const tab = await context.newPage();
  tab.on('pageerror', error => problems.push(`${label}: ${error.message}`));
  for (const name of pages) {
    await tab.goto(`${origin}/#/${name}`);
    await tab.waitForTimeout(1200);
    const overflow = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) problems.push(`${label}/${name}: горизонтальная прокрутка ${overflow}px`);
    await tab.screenshot({path: path.join(out, `${name}-${label}.png`), fullPage: true});
    // Диалоги склада: лист инвентаризации и этикетка партии.
    if (name === 'stockdocs') {
      await tab.getByRole('button', {name: 'Новая инвентаризация'}).click();
      await tab.getByRole('dialog').getByLabel('Склад').selectOption('1');
      await tab.getByRole('dialog').getByRole('spinbutton').first().fill('468');
      await tab.screenshot({path: path.join(out, `count-${label}.png`)});
      await tab.keyboard.press('Escape');
    }
    if (name === 'stock') {
      await tab.getByRole('tab', {name: 'Партии и сроки годности'}).click();
      await tab.getByRole('button', {name: 'Этикетка'}).first().click();
      await tab.screenshot({path: path.join(out, `label-${label}.png`)});
      await tab.keyboard.press('Escape');
    }
  }
  await context.close();
}
await browser.close();
console.log(problems.length ? problems.join('\n') : 'Ошибок страницы и горизонтальной прокрутки нет.');
console.log(out);
