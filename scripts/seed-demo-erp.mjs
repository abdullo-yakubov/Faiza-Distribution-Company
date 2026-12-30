// Демонстрационные данные ERP V10.1: каталог (бренды, производители, категории, ~38 товаров, цены), закупки и приёмка,
// перемещения и складские документы, заказы клиентов по всем состояниям, логистика (машины, водители, рейсы, расходы),
// CRM (партнёры, взаимодействия), маркетинг (кампании, расходы), торговое оборудование, финансы (банки, счета, операции,
// выписка, заявки на платёж, лимиты, бюджеты, сценарии, плановые платежи) и закрытый финансовый период.
//
// Только REST API. Запуск (локальная демонстрационная база без обязательной 2FA, после scripts/seed-demo-v81.mjs):
//   FAIZA_DEMO=1 FAIZA_API=http://127.0.0.1:5095 FAIZA_ADMIN_LOGIN=admin FAIZA_ADMIN_PASSWORD=... node scripts/seed-demo-erp.mjs
// Повторный запуск ничего не дублирует: каждый раздел проверяет собственный маркер, финальный маркер — прайс-лист DEMO-PURCHASE.
import fs from 'node:fs';
import crypto from 'node:crypto';

if (process.env.FAIZA_DEMO !== '1') { console.error('Генератор включается явно: FAIZA_DEMO=1. Не запускайте его на рабочей базе.'); process.exit(1); }
const base = new URL(process.env.FAIZA_API || 'http://127.0.0.1:5080');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) { console.error('Генератор работает только с локальным API.'); process.exit(1); }
const adminLogin = process.env.FAIZA_ADMIN_LOGIN || 'admin';
const adminPassword = process.env.FAIZA_ADMIN_PASSWORD;
if (!adminPassword) { console.error('Укажите FAIZA_ADMIN_PASSWORD.'); process.exit(1); }
const credentialsFile = process.env.FAIZA_DEMO_CREDENTIALS || '.runtime/demo-credentials.json';
const creds = fs.existsSync(credentialsFile) ? JSON.parse(fs.readFileSync(credentialsFile, 'utf8')) : {};

const M = '[ERP-демо]';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sessions = new Map();
const key = () => crypto.randomUUID();
const money = n => Number(n).toFixed(2);
const report = {filled: {}, skipped: {}};
const add = (k, n = 1) => { report.filled[k] = (report.filled[k] || 0) + n; };

async function raw(path, {method = 'GET', body, token} = {}) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const r = await fetch(new URL('/api' + path, base), {method, headers: {'Content-Type': 'application/json', 'X-Faiza-Request': '1', 'User-Agent': 'faiza-demo-seeder', ...(token ? {Authorization: 'Bearer ' + token} : {})}, body: body === undefined ? undefined : JSON.stringify(body)});
    if (r.status === 429) { console.log('  … ограничение частоты, пауза 61 с'); await sleep(61000); continue; }
    return r;
  }
  throw new Error('Слишком много повторов: ' + path);
}
async function login(name, password) {
  const r = await raw('/auth/login', {method: 'POST', body: {login: name, password}});
  const data = await r.json().catch(() => ({}));
  if (r.status !== 200) throw new Error(`Вход ${name}: ${r.status} ${data.detail || ''}`);
  if (data.twoFactorSetupRequired) throw new Error('На стенде включена обязательная 2FA; генератор рассчитан на стенд без неё.');
  sessions.set(name, {password, token: data.accessToken, user: data.user});
}
async function as(name, path, options = {}, expected = [200, 201, 204]) {
  if (!sessions.has(name)) {
    const password = name === adminLogin ? adminPassword : creds[name]?.password;
    if (!password) throw new Error('Нет пароля для ' + name);
    await login(name, password);
  }
  let s = sessions.get(name);
  let r = await raw(path, {...options, token: s.token});
  if (r.status === 401) { await login(name, s.password); s = sessions.get(name); r = await raw(path, {...options, token: s.token}); }
  const text = await r.text();
  if (!expected.includes(r.status)) throw new Error(`${name} ${options.method || 'GET'} ${path}: ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const items = x => Array.isArray(x) ? x : (x?.items ?? []);
async function soft(name, fn) {
  try { return await fn(); } catch (e) { console.log(`  ! ${name}: ${e.message.slice(0, 260)}`); report.skipped[name] = e.message.slice(0, 200); return null; }
}
const A = adminLogin;
const today = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Dushanbe'}).format(new Date());
const plus = n => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

await as(A, '/auth/me').catch(() => null);
if (!process.env.FAIZA_ERP_RESUME && (await as(A, '/distribution/price-lists')).some(p => p.code === 'DEMO-PURCHASE')) { console.log('ERP-демо уже создано (найден прайс-лист DEMO-PURCHASE). Ничего не изменено.'); process.exit(0); }

// ---------- Сотрудники нужных ролей ----------
const cashboxes = await as(A, '/cashboxes');
async function ensureRole(loginName, role, fullName) {
  if (creds[loginName]) return;
  const password = crypto.randomBytes(12).toString('hex') + 'Aa1';
  const user = await as(A, '/users', {method: 'POST', body: {phone: '+992000000001', phone2: '+992000000002', login: loginName, email: `${loginName}@faiza-demo.tj`, password, fullName, roles: [role], mustChangePassword: false,
    position: 'Сотрудник (демо)', addressCity: 'Душанбе', addressStreet: 'Демонстрационная', addressBuilding: '1'}}, [201]);
  await as(A, '/access', {method: 'POST', body: {userId: user.id, cashboxId: cashboxes[0].id}});
  creds[loginName] = {password, role, fullName};
  fs.writeFileSync(credentialsFile, JSON.stringify(creds, null, 2), {mode: 0o600});
  console.log('Создан сотрудник', loginName);
}
for (const [l, r, n] of [['demo.storekeeper1', 'storekeeper', 'Кладовщик (демо)'], ['demo.sales_rep1', 'sales_rep', 'Торговый представитель (демо)'], ['demo.logistician1', 'logistician', 'Логист (демо)'], ['demo.marketer1', 'marketer', 'Маркетолог (демо)'],
  ['demo.manager1', 'manager', 'Менеджер 1 (демо)'], ['demo.manager2', 'manager', 'Менеджер 2 (демо)'], ['demo.manager3', 'manager', 'Менеджер 3 (демо)'],
  ['demo.accountant1', 'accountant', 'Бухгалтер 1 (демо)'], ['demo.accountant2', 'accountant', 'Бухгалтер 2 (демо)'], ['demo.accountant3', 'accountant', 'Бухгалтер 3 (демо)']]) await ensureRole(l, r, n);
const salesRepLogin = creds['demo.sales_rep1'] ? 'demo.sales_rep1' : Object.keys(creds).find(k => creds[k].role === 'sales_rep');

// ---------- Контекст филиалов ----------
const branchList = (await as(A, '/branches')).filter(b => ['Душанбе', 'Худжанд', 'Бохтар'].includes(b.city)).sort((a, b) => a.id - b.id);
const whs = await as(A, '/distribution/warehouses');
const ctxs = [];
for (const [i, branch] of branchList.entries()) {
  const wh = whs.find(w => w.branchId === branch.id && w.kind !== 'vehicle'), van = whs.find(w => w.branchId === branch.id && w.kind === 'vehicle');
  const mgr = `demo.manager${i + 1}`, acc = `demo.accountant${i + 1}`;
  const first = i === 0;
  ctxs.push({i, branch, wh: wh.id, van: van.id, mgr, acc, store: first ? 'demo.storekeeper1' : mgr, rep: first ? salesRepLogin : mgr, logi: first ? 'demo.logistician1' : mgr, mkt: first ? 'demo.marketer1' : mgr});
}
async function cells(c) {
  const zones = await as(A, `/distribution/warehouses/${c.wh}/zones`);
  c.dry = zones.find(z => z.storageCondition === 'dry').locations[0].id;
  c.cold = zones.find(z => z.storageCondition === 'chilled').locations[0].id;
  let vz = await as(A, `/distribution/warehouses/${c.van}/zones`);
  if (!vz.length) {
    const z = await soft('зона машины', () => as(c.mgr, `/distribution/warehouses/${c.van}/zones`, {method: 'POST', body: {code: 'VAN', name: 'Кузов', storageCondition: 'dry', kind: 'storage'}}));
    if (z) await as(c.mgr, `/distribution/warehouses/${c.van}/locations`, {method: 'POST', body: {zoneId: z.id, code: 'V-01'}});
    vz = await as(A, `/distribution/warehouses/${c.van}/zones`);
  }
  c.vanCell = vz.find(z => z.locations.length)?.locations[0].id;
}
for (const c of ctxs) await cells(c);

// ---------- Партнёры ----------
let counterparties = await as(A, '/counterparties');
const extraParties = [['Ресторан «Лола»', 'client', 'horeca', 'A'], ['Кафе «Зебо»', 'client', 'horeca', 'B'], ['Гипермаркет «Корвон»', 'client', 'modern', 'A'], ['Супермаркет «Сомон Плаза»', 'client', 'modern', 'A'],
  ['Магазин «Фароговар»', 'client', 'traditional', 'C'], ['Оптовая база «Рохи Абрешим»', 'client', 'wholesale', 'B'], ['Хуросон Фуд (производитель)', 'supplier', null, null], ['Вахш Агро (производитель)', 'supplier', null, null]];
const cities = branchList.map(b => b.city);
for (const [i, [n, kind, channel, segment]] of extraParties.entries()) {
  const name = `${n} (демо)`;
  let party = counterparties.find(p => p.name === name);
  if (!party) { await as(A, '/counterparties', {method: 'POST', body: {name, kind, taxCode: String(610000000 + i * 4111), contact: null}}); counterparties = await as(A, '/counterparties'); party = counterparties.find(p => p.name === name); add('Партнёры'); }
  if (kind === 'client') await soft('профиль партнёра', () => as(A, `/distribution/partners/${party.id}`, {method: 'PUT', body: {isCustomer: true, isSupplier: false, isManufacturer: false, paymentTermsDays: 14, creditLimit: money(800000 + i * 100000), status: 'active', note: M, segment, channel, region: cities[i % 3], address: `пр. Рудаки, ${20 + i}`}}));
  else await soft('профиль производителя', () => as(A, `/distribution/partners/${party.id}`, {method: 'PUT', body: {isCustomer: false, isSupplier: true, isManufacturer: true, paymentTermsDays: 21, creditLimit: null, status: 'active', note: M}}));
}
let partners = await as(A, '/distribution/partners');
// Кредитные лимиты наполнения V8.1 заданы в сотых долях (5 000–7 000): для заказов ERP поднимаем их до реалистичных.
for (const p of partners.filter(p => p.isCustomer && Number(p.creditLimit ?? 0) < 500000)) await soft('кредитный лимит', () => as(A, `/distribution/partners/${p.counterpartyId}`, {method: 'PUT', body: {isCustomer: true, isSupplier: p.isSupplier, isManufacturer: p.isManufacturer, paymentTermsDays: p.paymentTermsDays, creditLimit: '1500000.00', status: p.status ?? 'active', note: p.note, segment: p.segment, channel: p.channel, region: p.region, address: p.address}}));
partners = await as(A, '/distribution/partners');
const customers = partners.filter(p => p.isCustomer && p.counterpartyActive !== false);
const suppliers = partners.filter(p => p.isSupplier);
const custOf = (c, n) => { const own = customers.filter(p => p.region === c.branch.city); const pool = own.length >= 6 ? own : customers; return pool[n % pool.length]; };

// ---------- Каталог ----------
console.log('Каталог…');
const manufacturerSpec = [['ООО «Хуросон Фуд» (демо)', 'Таджикистан'], ['ООО «Вахш Агро» (демо)', 'Таджикистан'], ['ООО «Душанбе Бевридж» (демо)', 'Таджикистан'], ['ООО «Сомон Милк» (демо)', 'Таджикистан'],
  ['ООО «Худжанд Кондитер» (демо)', 'Таджикистан'], ['ООО «Памир Чай» (демо)', 'Таджикистан'], ['ООО «Алтын Дон» (демо)', 'Узбекистан'], ['ООО «Степь Консерв» (демо)', 'Казахстан']];
let manufacturers = await as(A, '/distribution/manufacturers');
for (const [i, [name, country]] of manufacturerSpec.entries()) if (!manufacturers.some(m => m.name === name)) {
  const cp = counterparties.find(c => c.name.startsWith(['Хуросон Фуд', 'Вахш Агро'][i] ?? '#'));
  await as(A, '/distribution/manufacturers', {method: 'POST', body: {name, country, counterpartyId: cp?.id ?? null}}, [200, 201]); add('Производители');
}
manufacturers = await as(A, '/distribution/manufacturers');
const mk = n => manufacturers.find(m => m.name.includes(n)).id;
const brandSpec = [['Памир (демо)', 'Памир Чай'], ['Зарафшон (демо)', 'Хуросон'], ['Вахш Gold (демо)', 'Вахш Агро'], ['Душанбе Милк (демо)', 'Сомон Милк'], ['Нур (демо)', 'Худжанд Кондитер'], ['Сомон Напитки (демо)', 'Душанбе Бевридж'],
  ['Каравон (демо)', 'Алтын Дон'], ['Гулистон (демо)', 'Степь Консерв'], ['Лола (демо)', 'Хуросон'], ['Ориён Чистота (демо)', 'Душанбе Бевридж']];
let brands = await as(A, '/distribution/brands');
for (const [name, m] of brandSpec) if (!brands.some(b => b.name === name)) { await as(A, '/distribution/brands', {method: 'POST', body: {name, manufacturerId: mk(m)}}, [200, 201]); add('Бренды'); }
brands = await as(A, '/distribution/brands');
const br = n => brands.find(b => b.name.startsWith(n)).id;
let cats = await as(A, '/distribution/product-categories');
async function category(name, parent) {
  let c = cats.find(x => x.name === name);
  if (!c) { c = await as(A, '/distribution/product-categories', {method: 'POST', body: {name, parentId: parent ?? null}}, [200, 201]); cats.push(c); add('Категории товаров'); }
  return c.id;
}
const cTea = await category('Чай и кофе (демо)'), cGrocery = await category('Бакалея (демо)'), cDrinks = await category('Напитки (демо)'), cMilk = await category('Молочные продукты (демо)'),
  cSweets = await category('Кондитерские изделия (демо)'), cCans = await category('Консервы (демо)'), cHome = await category('Бытовая химия (демо)');
await category('Чай (демо)', cTea); await category('Крупы (демо)', cGrocery); await category('Соки (демо)', cDrinks);

// [sku, имя, категория, бренд, единица, хранение, срок, вес, мин.запас, цена продажи, закупка, коробка]
const productSpec = [
  ['ERP-TEA-B200', 'Чай чёрный «Памир» 200 г', cTea, 'Памир', 'pcs', 'dry', 720, 0.2, 60, 14.5, 10.2, 24], ['ERP-TEA-G100', 'Чай зелёный «Памир» 100 г', cTea, 'Памир', 'pcs', 'dry', 720, 0.1, 60, 9.9, 6.8, 48],
  ['ERP-TEA-BAG', 'Чай в пакетиках 25 шт.', cTea, 'Памир', 'pcs', 'dry', 540, 0.06, 50, 7.5, 5.1, 36], ['ERP-COF-100', 'Кофе растворимый 100 г', cTea, 'Нур', 'pcs', 'dry', 720, 0.12, 30, 38, 29, 12],
  ['ERP-RICE-1', 'Рис девзира 1 кг', cGrocery, 'Вахш Gold', 'pcs', 'dry', 720, 1, 80, 17, 13.5, 20], ['ERP-RICE-5', 'Рис девзира 5 кг', cGrocery, 'Вахш Gold', 'pcs', 'dry', 720, 5, 30, 78, 64, 4],
  ['ERP-FLOUR-2', 'Мука высший сорт 2 кг', cGrocery, 'Каравон', 'pcs', 'dry', 365, 2, 60, 21, 16.5, 10], ['ERP-SUGAR', 'Сахар-песок', cGrocery, 'Каравон', 'kg', 'dry', 720, 1, 200, 11.5, 9.2, null],
  ['ERP-OIL-1', 'Масло подсолнечное 1 л', cGrocery, 'Вахш Gold', 'pcs', 'dry', 365, 0.92, 80, 25, 20, 12], ['ERP-OIL-5', 'Масло подсолнечное 5 л', cGrocery, 'Вахш Gold', 'pcs', 'dry', 365, 4.6, 20, 118, 99, 4],
  ['ERP-PASTA', 'Макароны 400 г', cGrocery, 'Каравон', 'pcs', 'dry', 540, 0.4, 70, 8.5, 6.3, 20], ['ERP-SALT', 'Соль йодированная 1 кг', cGrocery, 'Каравон', 'pcs', 'dry', 1095, 1, 40, 3.5, 2.4, 20],
  ['ERP-JUICE-A', 'Сок абрикосовый 1 л', cDrinks, 'Сомон Напитки', 'pcs', 'dry', 365, 1.05, 60, 16, 12, 12], ['ERP-JUICE-P', 'Сок гранатовый 1 л', cDrinks, 'Сомон Напитки', 'pcs', 'dry', 365, 1.05, 40, 22, 17, 12],
  ['ERP-WATER-05', 'Вода «Варзоб» 0,5 л', cDrinks, 'Сомон Напитки', 'pcs', 'dry', 365, 0.52, 100, 2.8, 1.9, 24], ['ERP-WATER-15', 'Вода «Варзоб» 1,5 л', cDrinks, 'Сомон Напитки', 'pcs', 'dry', 365, 1.55, 80, 4.9, 3.5, 6],
  ['ERP-COLA', 'Лимонад «Душанбе» 1 л', cDrinks, 'Сомон Напитки', 'pcs', 'dry', 270, 1.05, 50, 7.2, 5.1, 12],
  ['ERP-MILK-1', 'Молоко 2,5 % 1 л', cMilk, 'Душанбе Милк', 'pcs', 'chilled', 10, 1.03, 60, 12.5, 9.8, 12], ['ERP-KEFIR', 'Кефир 1 л', cMilk, 'Душанбе Милк', 'pcs', 'chilled', 14, 1.03, 40, 11, 8.7, 12],
  ['ERP-YOG', 'Йогурт питьевой 0,5 л', cMilk, 'Душанбе Милк', 'pcs', 'chilled', 21, 0.52, 40, 8.9, 6.7, 12], ['ERP-BRYN', 'Брынза 400 г', cMilk, 'Душанбе Милк', 'pcs', 'chilled', 45, 0.4, 30, 31, 24, 10],
  ['ERP-BUTTER', 'Масло сливочное 180 г', cMilk, 'Душанбе Милк', 'pcs', 'chilled', 60, 0.18, 30, 24, 19, 20],
  ['ERP-CAND-1', 'Конфеты «Нур» ассорти 500 г', cSweets, 'Нур', 'pcs', 'dry', 365, 0.5, 40, 42, 33, 12], ['ERP-WAF', 'Вафли «Нур» 200 г', cSweets, 'Нур', 'pcs', 'dry', 270, 0.2, 40, 9.5, 7, 24],
  ['ERP-HALVA', 'Халва подсолнечная 350 г', cSweets, 'Нур', 'pcs', 'dry', 180, 0.35, 30, 19, 14.5, 12], ['ERP-NAVAT', 'Навват кристаллический 500 г', cSweets, 'Нур', 'pcs', 'dry', 365, 0.5, 20, 27, 21, 12],
  ['ERP-TOM', 'Томатная паста 380 г', cCans, 'Гулистон', 'pcs', 'dry', 720, 0.4, 40, 13.5, 10, 24], ['ERP-PEAS', 'Горошек зелёный 400 г', cCans, 'Гулистон', 'pcs', 'dry', 720, 0.42, 40, 12, 9, 24],
  ['ERP-SOAP', 'Мыло хозяйственное 200 г', cHome, 'Ориён Чистота', 'pcs', 'dry', 1095, 0.2, 40, 4.5, 3, 48], ['ERP-POWDER', 'Стиральный порошок 3 кг', cHome, 'Ориён Чистота', 'pcs', 'dry', 1095, 3, 20, 68, 54, 4],
  ['ERP-DISH', 'Средство для посуды 500 мл', cHome, 'Ориён Чистота', 'pcs', 'dry', 1095, 0.55, 30, 15, 11, 12]];
const existingProducts = items(await as(A, '/distribution/products'));
const bySku = Object.fromEntries(existingProducts.map(p => [p.sku, p]));
let n = 0;
for (const [sku, name, category, brand, unit, storage, shelf, weight, minStock, , , box] of productSpec) {
  n++;
  if (bySku[sku]) continue;
  const bid = br(brand), m = brands.find(b => b.id === bid).manufacturerId;
  const p = await as(A, '/distribution/products', {method: 'POST', body: {sku, name: name + ' (демо)', barcode: String(4600000000000 + n * 137), brandId: bid, manufacturerId: m, categoryId: category, baseUnit: unit, storageCondition: storage, shelfLifeDays: shelf, minStock, weightKg: weight, trackLots: true, imageUrl: null, imageSource: null}}, [200, 201]);
  bySku[sku] = p; add('Товары');
  if (box) await soft('упаковка', () => as(A, `/distribution/products/${p.id}/packages`, {method: 'POST', body: {unit: 'box', name: `Коробка ${box} шт.`, factor: box, barcode: null}}));
}
const saleList = (await as(A, '/distribution/price-lists')).find(p => p.code === 'DEMO-SALE').id;
const wholesaleCode = 'DEMO-WHOLESALE';
let lists = await as(A, '/distribution/price-lists');
if (!lists.some(l => l.code === wholesaleCode)) { await as(A, '/distribution/price-lists', {method: 'POST', body: {code: wholesaleCode, name: 'Оптовые цены (демо)', kind: 'sale'}}); lists = await as(A, '/distribution/price-lists'); add('Прайс-листы'); }
const wholesale = lists.find(l => l.code === wholesaleCode).id;
const priced = new Set();
for (const p of items(await as(A, '/distribution/prices/current?priceListId=' + saleList))) priced.add(p.productId);
for (const [i, [sku, , , , , , , , , price]] of productSpec.entries()) {
  const id = bySku[sku].id;
  if (priced.has(id)) continue;
  await as(A, '/distribution/prices', {method: 'POST', body: {priceListId: saleList, productId: id, price: money(price), validFrom: plus(-20)}});
  await as(A, '/distribution/prices', {method: 'POST', body: {priceListId: wholesale, productId: id, price: money(price * 0.93), validFrom: plus(-20)}});
  if (i % 4 === 0) await as(A, '/distribution/prices', {method: 'POST', body: {priceListId: saleList, productId: id, price: money(price * 1.05), validFrom: plus(-2)}});
  add('Цены', 2);
}
// Возвращаем действующую отпускную цену к первой для заказов на дату заказа (заказы создаются датой сегодня: берётся новая цена).
const P = sku => bySku[sku].id;
const dryProducts = productSpec.filter(s => s[5] === 'dry').map(s => s[0]);

// ---------- Закупки и приёмка ----------
console.log('Закупки…');
const pos = items(await as(A, '/distribution/purchase-orders'));
const docs0 = items(await as(A, '/distribution/stock-documents'));
if (!docs0.some(d => d.kind === 'receipt' && (d.reason || '').includes(M))) await soft('Закупки', async () => {
  const lotExpiry = (spec, i, b) => {
    const [, , , , , , shelf] = spec;
    if (shelf <= 21) return plus(4 + (i % 3) * 5 + b);       // скоро истекают: ленты предупреждений FEFO
    if (shelf <= 60) return plus(25 + i + b * 3);
    return plus(Math.min(shelf, 400) - 10 + i * 3);
  };
  for (const c of ctxs) {
    const supplier = suppliers[(c.i * 2) % suppliers.length].counterpartyId, supplier2 = suppliers[(c.i * 2 + 1) % suppliers.length].counterpartyId;
    const set = productSpec.slice(0, c.i === 0 ? 33 : c.i === 1 ? 24 : 18);
    const lines = set.map((s, i) => ({productId: P(s[0]), quantity: (s[11] ? s[11] * (3 + i % 4) : 150) + (c.i === 1 && i % 7 === 3 ? -s[11] * 2 : 0) , unitPrice: money(s[10])}));
    const mkPo = async (supp, ls, note, orderOffset) => (await as(c.mgr, '/distribution/purchase-orders', {method: 'POST', body: {supplierId: supp, warehouseId: c.wh, orderDate: plus(orderOffset), expectedDate: plus(orderOffset + 3), note: `${M} ${note}`, lines: ls, requestKey: key()}}, [200, 201])).id;
    const rcv = async (id, ls, date) => as(c.store, `/distribution/purchase-orders/${id}/receive`, {method: 'POST', body: {requestKey: key(), date, reason: M, lines: ls.map(l => {
      const i = productSpec.findIndex(s => P(s[0]) === l.productId), s = productSpec[i];
      return {productId: l.productId, quantity: l.qty ?? l.quantity, lotNumber: `ERP-${c.i + 1}-${String(i + 1).padStart(2, '0')}`, productionDate: plus(-15), expiryDate: lotExpiry(s, i, c.i), locationId: s[5] === 'chilled' ? c.cold : c.dry};
    })}});
    const full = await mkPo(supplier, lines, 'Основная закупка', -14);
    await as(c.mgr, `/distribution/purchase-orders/${full}/order`, {method: 'POST'});
    // Первые позиции в Худжанде получены с недостачей: остаток ниже минимального (оповещения склада).
    const received = lines.map((l, i) => c.i === 1 && i % 6 === 5 ? {...l, qty: 8} : l);
    await rcv(full, received, plus(-12)); add('Приёмки');
    const partial = await mkPo(supplier2, lines.slice(0, 4).map(l => ({...l, quantity: l.quantity * 2})), 'Дозаказ, получен частично', -6);
    await as(c.mgr, `/distribution/purchase-orders/${partial}/order`, {method: 'POST'});
    await rcv(partial, lines.slice(0, 4).map(l => ({...l, qty: l.quantity})), plus(-4)); add('Приёмки');
    await mkPo(supplier, lines.slice(4, 9), 'Черновик закупки', -1);
    const ordered = await mkPo(supplier2, lines.slice(9, 14), 'Заказан, ожидается поставка', -2);
    await as(c.mgr, `/distribution/purchase-orders/${ordered}/order`, {method: 'POST'});
    const cancelled = await mkPo(supplier, lines.slice(14, 17), 'Отменён поставщиком', -8);
    await as(c.mgr, `/distribution/purchase-orders/${cancelled}/cancel`, {method: 'POST', body: {reason: 'Поставщик снял товар с производства'}}, [200, 204]);
    add('Заказы поставщикам', 5);
  }
});

// ---------- Складские документы ----------
console.log('Склад…');
const docs = items(await as(A, '/distribution/stock-documents'));
if (!docs.some(d => (d.reason || '').includes(M) && d.kind !== 'receipt')) await soft('Складские документы', async () => {
  const lots = async w => await as(A, `/distribution/stock/lots?warehouseId=${w}`);
  const doc = (actor, kind, wh, target, reason, lines) => as(actor, '/distribution/stock-documents', {method: 'POST', body: {kind, warehouseId: wh, targetWarehouseId: target ?? null, date: today, reason: `${M} ${reason}`, lines, requestKey: key()}}, [200, 201]);
  const L = (l, qty, extra = {}) => ({productId: l.productId, unit: null, unitQuantity: qty, lotId: l.lotId, lotNumber: null, productionDate: null, expiryDate: null, locationId: l.locationId, targetLocationId: null, state: l.state, targetState: null, countedQuantity: null, ...extra});
  const [c0, c1, c2] = ctxs;
  const l0 = (await lots(c0.wh)).filter(l => dryProducts.some(s => P(s) === l.productId) && l.state === 'available');
  const l1 = (await lots(c1.wh)).filter(l => dryProducts.some(s => P(s) === l.productId) && l.state === 'available');
  const l2 = (await lots(c2.wh)).filter(l => dryProducts.some(s => P(s) === l.productId) && l.state === 'available');
  // Погрузка машины Душанбе: перемещение со склада в кузов, принято.
  if (c0.vanCell) {
    const t1 = await doc(c0.mgr, 'transfer', c0.wh, c0.van, 'Загрузка машины для продажи с колёс', l0.slice(0, 5).map(l => L(l, 25, {targetLocationId: c0.vanCell})));
    await as(c0.mgr, `/distribution/stock-documents/${t1.id}/post`, {method: 'POST'}); await as(c0.mgr, `/distribution/stock-documents/${t1.id}/receive`, {method: 'POST'}); add('Складские документы');
  }
  if (c1.vanCell) {
    const t2 = await doc(c1.mgr, 'transfer', c1.wh, c1.van, 'Загрузка машины Худжанд', l1.slice(0, 4).map(l => L(l, 15, {targetLocationId: c1.vanCell})));
    await as(c1.mgr, `/distribution/stock-documents/${t2.id}/post`, {method: 'POST'}); await as(c1.mgr, `/distribution/stock-documents/${t2.id}/receive`, {method: 'POST'}); add('Складские документы');
  }
  // Межфилиальное перемещение Худжанд → Душанбе остаётся в пути.
  const t3 = await doc(A, 'transfer', c1.wh, c0.wh, 'Перераспределение остатков между филиалами', l1.slice(6, 9).map(l => L(l, 20, {targetLocationId: c0.dry})));
  await as(A, `/distribution/stock-documents/${t3.id}/post`, {method: 'POST'}); add('Складские документы');
  // Межфилиальное перемещение Бохтар → Душанбе принято.
  const t4 = await doc(A, 'transfer', c2.wh, c1.wh, 'Выравнивание запасов Бохтар → Худжанд', l2.slice(2, 4).map(l => L(l, 10, {targetLocationId: c1.dry})));
  await as(A, `/distribution/stock-documents/${t4.id}/post`, {method: 'POST'}); await as(A, `/distribution/stock-documents/${t4.id}/receive`, {method: 'POST'}); add('Складские документы');
  // Списание, инвентаризация, смена состояния, оприходование, черновик, отмена, сторно.
  const w = await doc(c0.mgr, 'writeoff', c0.wh, null, 'Повреждение упаковки при разгрузке', l0.slice(10, 12).map(l => L(l, 3)));
  await as(c0.mgr, `/distribution/stock-documents/${w.id}/post`, {method: 'POST'}); add('Складские документы');
  const cnt = await doc(c1.mgr, 'count', c1.wh, null, 'Плановая инвентаризация, зона DRY', l1.slice(12, 16).map((l, i) => L(l, 0, {unitQuantity: 0, countedQuantity: Math.max(0, Number(l.onHand) - (i % 2 === 0 ? 2 : 0))})));
  await as(c1.mgr, `/distribution/stock-documents/${cnt.id}/post`, {method: 'POST'}); add('Складские документы');
  const sc = await doc(c2.mgr, 'state_change', c2.wh, null, 'Карантин партии до проверки качества', l2.slice(5, 6).map(l => L(l, 6, {targetState: 'quarantine'})));
  await as(c2.mgr, `/distribution/stock-documents/${sc.id}/post`, {method: 'POST'}); add('Складские документы');
  const rec = await doc(c2.mgr, 'receipt', c2.wh, null, 'Оприходование излишков по инвентаризации', [{productId: P('ERP-SOAP'), unit: null, unitQuantity: 12, lotId: null, lotNumber: 'ERP-SURPLUS-1', productionDate: plus(-60), expiryDate: plus(700), locationId: null, targetLocationId: c2.dry, state: 'available', targetState: null, countedQuantity: null}]);
  await as(c2.mgr, `/distribution/stock-documents/${rec.id}/post`, {method: 'POST'}); add('Складские документы');
  await doc(c0.mgr, 'writeoff', c0.wh, null, 'Черновик списания просроченного товара', l0.slice(14, 15).map(l => L(l, 2)));
  const cx = await doc(c0.mgr, 'writeoff', c0.wh, null, 'Ошибочный документ', l0.slice(15, 16).map(l => L(l, 1)));
  await as(c0.mgr, `/distribution/stock-documents/${cx.id}/cancel`, {method: 'POST', body: {reason: 'Создан по ошибке'}}); add('Складские документы', 2);
  const rv = await doc(c0.mgr, 'writeoff', c0.wh, null, 'Списание, позднее сторнировано', l0.slice(16, 17).map(l => L(l, 2)));
  await as(c0.mgr, `/distribution/stock-documents/${rv.id}/post`, {method: 'POST'});
  await as(c0.mgr, `/distribution/stock-documents/${rv.id}/reverse`, {method: 'POST', body: {reason: 'Товар найден, списание отменено'}}); add('Складские документы');
});

// ---------- Логистика: автопарк ----------
console.log('Логистика…');
const driverNames = [['Шерзод Курбонов', 'Рустам Абдуллоев'], ['Далер Гафуров', 'Фаррух Ахмедов'], ['Сорбон Нематов', 'Умед Бобоев']];
let vehicles = await as(A, '/distribution/vehicles'), drivers = await as(A, '/distribution/drivers');
for (const c of ctxs) {
  if (vehicles.filter(v => v.branchId === c.branch.id).length < 2) { await soft('автомобиль', () => as(c.logi, '/distribution/vehicles', {method: 'POST', body: {branchId: c.branch.id, plateNumber: `${2000 + c.i * 111} TJ 0${c.i + 5}`, model: 'Isuzu NQR 4 т (демо)', capacityKg: '4000', refrigerated: false}})); add('Автомобили'); }
  for (const [j, name] of driverNames[c.i].entries()) if (!drivers.some(d => d.fullName === name + ' (демо)')) {
    await soft('водитель', () => as(c.logi, '/distribution/drivers', {method: 'POST', body: {branchId: c.branch.id, fullName: name + ' (демо)', phone: `+992 90 ${100 + c.i * 10 + j} 00 ${10 + j}`, licenseNumber: `TJ${c.i + 1}${j + 1}${48000 + c.i * 77}`, userId: null}})); add('Водители');
  }
}
vehicles = await as(A, '/distribution/vehicles'); drivers = await as(A, '/distribution/drivers');
for (const c of ctxs) {
  c.vehicles = vehicles.filter(v => v.branchId === c.branch.id).sort((a, b) => a.id - b.id);
  c.drivers = drivers.filter(d => d.branchId === c.branch.id).sort((a, b) => a.id - b.id);
}

// ---------- Заказы клиентов, отгрузки, рейсы ----------
console.log('Продажи…');
const orders = items(await as(A, '/distribution/sales-orders?pageSize=200'));
await soft('Продажи и рейсы', async () => {
  const stock = await as(A, '/distribution/stock');
  const availableAt = (w, sku) => Number(stock.find(s => s.warehouseId === w && s.productId === P(sku))?.available ?? 0);
  for (const c of ctxs) {
    if (orders.some(o => o.warehouseId === c.wh && (o.note || '').includes('Рейс в пути: возврат'))) continue;
    const pool = dryProducts.filter(s => availableAt(c.wh, s) >= 60);
    const line = (k, qty = 6 + k % 5, disc = k % 4 === 0 ? 3 : 0) => [P(pool[k % pool.length]), qty, disc];
    const mkOrder = async (cust, lines, note, extra = {}) => (await as(c.rep, '/distribution/sales-orders', {method: 'POST', body: {customerId: cust.counterpartyId, warehouseId: extra.wh ?? c.wh, priceListId: extra.list ?? saleList, representativeId: null, orderDate: today, deliveryDate: extra.van ? null : plus(1), note: `${M} ${note}`,
      lines: lines.map(([productId, quantity, d]) => ({productId, quantity, unitPrice: null, discountPercent: d})), requestKey: key(), salesMode: extra.van ? 'van_selling' : 'pre_selling'}}, [200, 201])).id;
    const ver = async id => (await as(A, `/distribution/sales-orders/${id}`)).order.version;
    const act = async (id, action, reason = null) => as(c.rep, `/distribution/sales-orders/${id}/${action}`, {method: 'POST', body: {expectedVersion: await ver(id), reason}});
    const ship = async (id, lines = null) => { const r = await as(c.store, `/distribution/sales-orders/${id}/shipments`, {method: 'POST', body: {requestKey: key(), date: today, lines}}, [200, 201]); return r.id ?? r.shipment?.id; };
    const deliver = id => as(c.logi, `/distribution/shipments/${id}/deliver`, {method: 'POST', body: {receivedByName: 'Заведующий магазином (демо)', note: 'Товар принят без замечаний'}});
    const reserved = async (k, note, cust = custOf(c, k)) => { const id = await mkOrder(cust, [line(k), line(k + 3), line(k + 5)], note); await act(id, 'confirm'); await act(id, 'reserve'); return id; };
    let k = c.i * 3;
    await mkOrder(custOf(c, k++), [line(k)], 'Черновик заказа');
    const confirmed = await mkOrder(custOf(c, k++), [line(k), line(k + 1)], 'Подтверждён, без резерва'); await act(confirmed, 'confirm');
    await reserved(k++, 'Зарезервирован, ждёт отгрузки');
    const part = await reserved(k++, 'Частичная отгрузка');
    const pv = (await as(A, `/distribution/sales-orders/${part}`)).order;
    await ship(part, [{salesOrderLineId: pv.lines[0].id, quantity: Number(pv.lines[0].quantity) / 2}]);
    const closed = await reserved(k++, 'Доставлен и закрыт'); const sClosed = await ship(closed); await deliver(sClosed); await act(closed, 'close', 'Расчёты завершены');
    const delivered = await reserved(k++, 'Доставлен, не закрыт'); await deliver(await ship(delivered));
    const returned = await reserved(k++, 'Доставлен, частичный возврат'); const sRet = await ship(returned); await deliver(sRet);
    const shipRet = await as(A, `/distribution/shipments/${sRet}`); const shLines = shipRet.lines ?? shipRet.shipment?.lines;
    await as(c.store, `/distribution/shipments/${sRet}/returns`, {method: 'POST', body: {requestKey: key(), date: today, reason: 'Повреждена упаковка части товара', fromRoute: false, lines: [{shipmentLineId: shLines[0].id, quantity: 1, locationId: c.dry, state: 'quarantine'}]}});
    const cancelled = await mkOrder(custOf(c, k++), [line(k)], 'Отменён клиентом'); await act(cancelled, 'confirm'); await act(cancelled, 'cancel', 'Клиент отказался от заказа');
    const released = await reserved(k++, 'Резерв снят'); await act(released, 'release');
    add('Заказы клиентов', 9);
    // Рейсы.
    const [v1, v2] = c.vehicles, [d1, d2] = c.drivers;
    const trip = (v, d, date, route) => as(c.logi, '/distribution/trips', {method: 'POST', body: {date, vehicleId: v.id, driverId: d.id, route, note: M, requestKey: key()}}, [200, 201]);
    const attach = (t, s) => as(c.logi, `/distribution/trips/${t}/shipments/${s}`, {method: 'POST'});
    const status = (t, st, odo) => as(c.logi, `/distribution/trips/${t}/status`, {method: 'POST', body: {status: st, odometer: odo ?? null, note: null}});
    const tripShip = async (kk, note) => { const id = await reserved(kk, note); return ship(id); };
    // Завершённый рейс: две доставки.
    const tA = (await trip(v2 ?? v1, d2 ?? d1, today, `${c.branch.city}: центр, рынок`)).id;
    const sa1 = await tripShip(k++, 'Рейс: доставка 1'), sa2 = await tripShip(k++, 'Рейс: доставка 2');
    await attach(tA, sa1); await attach(tA, sa2); await status(tA, 'loading'); await status(tA, 'in_progress', 48000 + c.i * 1000); await deliver(sa1); await deliver(sa2); await status(tA, 'completed', 48085 + c.i * 1000);
    // Рейс в пути: одна доставка ожидает, одна возвращена с маршрута.
    const tB = (await trip(v1, d1, today, `${c.branch.city}: пригород`)).id;
    const sb1 = await tripShip(k++, 'Рейс в пути: ожидает доставки'), sb2 = await tripShip(k++, 'Рейс в пути: возврат с маршрута');
    await attach(tB, sb1); await attach(tB, sb2); await status(tB, 'loading'); await status(tB, 'in_progress', 91000 + c.i * 500);
    const sb2v = await as(A, `/distribution/shipments/${sb2}`);
    await as(c.store, `/distribution/shipments/${sb2}/returns`, {method: 'POST', body: {requestKey: key(), date: today, reason: 'Магазин закрыт, товар не принят', fromRoute: true, lines: (sb2v.lines ?? sb2v.shipment.lines).map(l => ({shipmentLineId: l.id, quantity: Number(l.quantity), locationId: c.dry, state: 'available'}))}});
    // Рейсы в планах.
    const tC = (await trip(v1, d1, plus(1), `${c.branch.city}: плановый маршрут`)).id; await status(tC, 'cancelled');
    await trip(v1, d1, plus(2), `${c.branch.city}: плановый маршрут`);
    await trip(v2 ?? v1, d2 ?? d1, plus(3), `${c.branch.city}: дальний район`);
    add('Рейсы', 5);
    // Расходы автопарка.
    for (const [vi, v] of c.vehicles.entries()) {
      await soft('расход автопарка', async () => {
        const ex = body => as(c.mgr, '/distribution/vehicle-expenses', {method: 'POST', body: {tripId: null, liters: null, odometer: null, status: 'done', operationId: null, bankTransactionId: null, requestKey: key(), ...body}}, [200, 201]);
        await ex({vehicleId: v.id, kind: 'fuel', date: plus(-3), amount: money(420 + vi * 80), liters: 60 + vi * 10, odometer: 47900 + vi * 100, description: 'Заправка АЗС, дизельное топливо (демо)'}); add('Расходы автопарка');
        await ex({vehicleId: v.id, kind: 'fuel', date: plus(-1), amount: money(380), liters: 54, odometer: 48050 + vi * 100, description: 'Заправка АЗС (демо)'}); add('Расходы автопарка');
        await ex({vehicleId: v.id, kind: 'repair', date: plus(-6), amount: money(650), description: 'Замена тормозных колодок (демо)'}); add('Расходы автопарка');
        const pl = await ex({vehicleId: v.id, kind: 'maintenance', status: 'planned', date: plus(10 + vi), amount: money(900), description: 'Плановое ТО, замена масла и фильтров (демо)'}); add('Расходы автопарка');
        if (vi === 0 && pl.id) await as(c.mgr, `/distribution/vehicle-expenses/${pl.id}/close`, {method: 'POST', body: {done: true, amount: money(870), operationId: null, bankTransactionId: null, note: 'ТО выполнено'}});
      });
    }
  }
  // Продажа с колёс из машины Душанбе.
  const c0 = ctxs[0];
  if (c0.vanCell && !orders.some(o => (o.note || '').includes('Продажа с колёс'))) await soft('продажа с колёс', async () => {
    const vs = (await as(A, '/distribution/stock')).filter(s => s.warehouseId === c0.van && Number(s.available) >= 10);
    if (!vs.length) throw new Error('в машине нет остатков');
    const id = (await as(c0.rep, '/distribution/sales-orders', {method: 'POST', body: {customerId: custOf(c0, 2).counterpartyId, warehouseId: c0.van, priceListId: saleList, representativeId: null, orderDate: today, deliveryDate: null, note: `${M} Продажа с колёс`, lines: vs.slice(0, 2).map(s => ({productId: s.productId, quantity: 5, unitPrice: null, discountPercent: 0})), requestKey: key(), salesMode: 'van_selling'}}, [200, 201])).id;
    for (const a of ['confirm', 'reserve']) await as(c0.rep, `/distribution/sales-orders/${id}/${a}`, {method: 'POST', body: {expectedVersion: (await as(A, `/distribution/sales-orders/${id}`)).order.version, reason: null}});
    const s = (await as(c0.store, `/distribution/sales-orders/${id}/shipments`, {method: 'POST', body: {requestKey: key(), date: today, lines: null}}, [200, 201]));
    await as(c0.logi, `/distribution/shipments/${s.id ?? s.shipment.id}/deliver`, {method: 'POST', body: {receivedByName: 'Продавец магазина (демо)', note: null}}); add('Заказы клиентов');
  });
});

// ---------- CRM ----------
console.log('CRM…');
const existingNext = await as(A, '/distribution/interactions/next-actions').catch(() => []);
if (!items(existingNext).length) await soft('CRM', async () => {
  const subjects = ['Согласование условий поставки', 'Презентация новинок ассортимента', 'Обсуждение отсрочки платежа', 'Договорённость о размещении оборудования', 'Сверка взаиморасчётов', 'Жалоба на качество упаковки', 'Подготовка к акции'];
  const channels = ['call', 'visit', 'meeting', 'email', 'message'];
  const ids = [];
  for (const [i, p] of partners.slice(0, 26).entries()) {
    const withNext = i % 3 !== 2;
    const r = await as(i % 2 ? 'demo.manager1' : salesRepLogin, `/distribution/partners/${p.counterpartyId}/interactions`, {method: 'POST', body: {date: plus(-(i % 9) - 1), channel: channels[i % 5], subject: `${subjects[i % 7]} (демо)`, result: ['Договорились', 'Нужно подумать', 'Ждём коммерческое предложение'][i % 3],
      nextActionDate: withNext ? plus(i % 5 === 0 ? -1 : 2 + i % 12) : null, nextAction: withNext ? ['Отправить прайс-лист', 'Позвонить для подтверждения', 'Выехать на встречу', 'Выслать акт сверки'][i % 4] : null, requestKey: key()}}, [200, 201]);
    add('Взаимодействия'); if (withNext) ids.push(r.id);
  }
  for (const id of ids.slice(0, 5)) if (id) await as(salesRepLogin, `/distribution/interactions/${id}/done`, {method: 'POST'}, [200, 204]);
});

// ---------- Маркетинг и оборудование ----------
console.log('Маркетинг…');
const campaigns = items(await as(A, '/distribution/campaigns'));
let bankTxForCampaign = null;
if (campaigns.length < 8) await soft('Маркетинг', async () => {
  const sup = suppliers.slice(0, 4);
  const spec = [['Дегустация чая «Памир» в супермаркетах', 'tasting', 'Памир', 0, plus(-14), plus(5), 12000, 'active', 7000],
    ['Мерчандайзинг: выкладка в сети Корвон', 'merchandising', null, 0, plus(-10), plus(20), 9000, 'active', 3500], ['Реклама на радио «Душанбе»', 'advertising', null, null, plus(-30), plus(-5), 25000, 'completed', 24000],
    ['Скидка 10 % на масло Вахш Gold', 'promotion', 'Вахш Gold', 1, plus(-7), plus(7), 15000, 'active', 6000], ['Бренд-неделя «Душанбе Милк»', 'brand_promotion', 'Душанбе Милк', 2, plus(3), plus(17), 18000, 'planned', 0],
    ['Праздничный набор к Навруз', 'promotion', null, 0, plus(40), plus(60), 30000, 'planned', 0], ['Дегустация соков в Бохтаре', 'tasting', 'Сомон Напитки', 2, plus(-20), plus(-12), 6000, 'cancelled', 0],
    ['Листовки и баннеры', 'advertising', null, null, plus(-60), plus(-45), 8000, 'completed', 7800]];
  for (const [i, [name, kind, brand, bi, start, end, budget, st, spent]] of spec.entries()) {
    if (campaigns.some(x => x.campaign.name === name + ' (демо)')) continue;
    const c = bi === null ? null : ctxs[bi];
    const actor = bi === 0 ? 'demo.marketer1' : bi === null ? A : c.mgr;
    const camp = await as(actor, '/distribution/campaigns', {method: 'POST', body: {name: name + ' (демо)', kind, brandId: brand ? br(brand) : null, branchId: c ? c.branch.id : null, counterpartyId: sup[i % 4].counterpartyId, contractReference: `Договор №${300 + i} от ${plus(-70)}`, startDate: start, endDate: end, budget: money(budget), note: M, requestKey: key()}}, [200, 201]);
    add('Кампании');
    if (st !== 'planned') { await as(actor, `/distribution/campaigns/${camp.id}/status`, {method: 'POST', body: {status: 'active', note: null}}); if (st === 'completed') await as(actor, `/distribution/campaigns/${camp.id}/status`, {method: 'POST', body: {status: 'completed', note: 'Кампания завершена'}}); if (st === 'cancelled') await as(actor, `/distribution/campaigns/${camp.id}/status`, {method: 'POST', body: {status: 'cancelled', note: 'Отменена из-за погоды'}}); }
    if (spent > 0) {
      const acc = c ? c.acc : A;
      const d = new Date(start) > new Date(today) ? today : start;
      await as(acc, `/distribution/campaigns/${camp.id}/expenses`, {method: 'POST', body: {date: d, amount: money(spent / 2), description: 'Аванс рекламному агентству (демо)', operationId: null, bankTransactionId: null, payableDueDate: plus(14), requestKey: key()}}, [200, 201]);
      await as(acc, `/distribution/campaigns/${camp.id}/expenses`, {method: 'POST', body: {date: d, amount: money(spent / 2), description: 'Печать и монтаж материалов (демо)', operationId: null, bankTransactionId: null, payableDueDate: plus(30), requestKey: key()}}, [200, 201]);
      add('Расходы кампаний', 2);
    }
  }
});
console.log('Оборудование…');
const eq = items(await as(A, '/distribution/equipment?pageSize=200'));
if (!eq.some(e => e.code.startsWith('EQ-ERP'))) await soft('Оборудование', async () => {
  const kinds = [['rack', 'Стеллаж торговый 5 полок (демо)'], ['display', 'Дисплей для напитков (демо)'], ['fridge', 'Холодильник-витрина 600 л (демо)'], ['showcase', 'Витрина кондитерская (демо)']];
  for (const c of ctxs) for (const [j, [kind, model]] of kinds.entries()) {
    const it = await as(c.i === 0 ? 'demo.marketer1' : c.mgr, '/distribution/equipment', {method: 'POST', body: {code: `EQ-ERP-${c.i + 1}-${j + 1}`, kind, model, serialNumber: `SN-ERP-${c.i + 1}${j}00`, branchId: c.branch.id, note: M}}, [200, 201]); add('Оборудование');
    const actor = c.i === 0 ? 'demo.marketer1' : c.mgr;
    const mv = (body, v) => as(actor, `/distribution/equipment/${it.id}/move`, {method: 'POST', body: {customerId: null, date: null, reason: null, ...body, version: v}});
    if (j === 0) await mv({action: 'install', customerId: custOf(c, j + 4).counterpartyId, date: plus(-4)}, it.version);
    if (j === 1) { const r = await mv({action: 'repair'}, it.version); await soft('возврат из ремонта', () => mv({action: 'return'}, r.version)); }
    if (j === 2) { const r = await mv({action: 'install', customerId: custOf(c, j + 7).counterpartyId, date: plus(-8)}, it.version); if (c.i === 1) await mv({action: 'return', date: plus(-1)}, r.version); }
    if (j === 3 && c.i === 2) await mv({action: 'write_off', reason: 'Разбито стекло, ремонт нецелесообразен'}, it.version);
  }
});

// ---------- Финансы ----------
console.log('Финансы…');
const cat = (await as(A, '/categories')); const catId = n => cat.find(x => x.name === n)?.id;
const expenseCats = ['Расчёты с поставщиками (демо)', 'Хозяйственные расходы (демо)', 'Транспортные расходы (демо)'].map(catId), incomeCat = catId('Поступление от покупателей (демо)');
const currency = (await as(A, '/currencies'))[0];
let banks = await as(A, '/finance/banks'), accounts = await as(A, '/finance/bank-accounts');
if (!accounts.length) await soft('Банки и счета', async () => {
  for (const [name, bic] of [['Демо-Банк Хатлон', 'DEMOTJ01'], ['Тиджорат Демо Банк', 'DEMOTJ02'], ['Сомон Демо Банк', 'DEMOTJ03']]) if (!banks.some(b => b.name === name)) { await as(A, '/finance/banks', {method: 'POST', body: {name, bic}}); add('Банки'); }
  banks = await as(A, '/finance/banks');
  const spec = [[0, 0, 'Расчётный счёт Душанбе (демо)', '20208972100000001', 850000], [0, 1, 'Валютная выручка Душанбе TJS (демо)', '20208972100000002', 120000], [1, 1, 'Расчётный счёт Худжанд (демо)', '20208972100000003', 420000], [2, 2, 'Расчётный счёт Бохтар (демо)', '20208972100000004', 310000]];
  for (const [bi, bankIndex, name, number, opening] of spec) { await as(A, '/finance/bank-accounts', {method: 'POST', body: {bankId: banks[bankIndex].id, name, number, currencyId: currency.id, branchId: ctxs[bi].branch.id, openingBalance: money(opening), openingDate: plus(-40)}}, [200, 201]); add('Банковские счета'); }
  accounts = await as(A, '/finance/bank-accounts');
});
const accOf = c => accounts.filter(a => a.branchId === c.branch.id).sort((a, b) => a.id - b.id);
let txTotal = 0;
for (const a of accounts) txTotal += (await as(A, `/finance/bank-transactions?accountId=${a.id}&pageSize=1`)).total ?? 0;
const txs = {length: txTotal};
console.log('  банковских операций на первом счёте:', txs.length);
if (accounts.length && txs.length < 5) await soft('Банковские операции', async () => {
  const names = ['Оплата за товар', 'Поступление от покупателя', 'Оплата аренды склада', 'Оплата услуг связи', 'Оплата перевозки', 'Оплата поставщику'];
  for (const c of ctxs) {
    const acc = accOf(c)[0];
    for (let i = 0; i < 12; i++) {
      const receipt = true;
      const party = partners[(i * 3 + c.i) % partners.length];
      await as(c.acc, '/finance/bank-transactions', {method: 'POST', body: {bankAccountId: acc.id, date: plus(-30 + i * 2 + c.i), kind: receipt ? 'receipt' : 'payment', amount: money(receipt ? 12000 + i * 3300 + c.i * 1500 : 4000 + i * 1800), description: `${names[i % 6]} №${200 + i} (демо)`, reference: `ПП-${c.i + 1}${100 + i}`, counterpartyId: party.counterpartyId, categoryId: receipt ? incomeCat : expenseCats[i % 3], requestKey: key()}}, [200, 201]); add('Банковские операции');
    }
    await soft('комиссия', () => as(c.acc, '/finance/bank-transactions', {method: 'POST', body: {bankAccountId: acc.id, date: plus(-5), kind: 'fee', amount: money(45 + c.i * 5), description: 'Комиссия банка за обслуживание счёта (демо)', reference: null, counterpartyId: null, categoryId: expenseCats[1], requestKey: key()}}, [200, 201])); add('Банковские операции');
  }
  const a0 = accOf(ctxs[0]);
  if (a0.length > 1) await soft('перевод между счетами', async () => { await as('demo.accountant1', '/finance/bank-transfers', {method: 'POST', body: {sourceAccountId: a0[0].id, targetAccountId: a0[1].id, date: plus(-7), amount: '30000.00', targetAmount: null, rate: null, description: 'Перевод на счёт выручки (демо)', requestKey: key()}}, [200, 201]); add('Переводы между счетами'); });
  if (false) await soft('касса-банк', async () => {
    const box = cashboxes.find(b => b.branchId === ctxs[0].branch.id) ?? cashboxes[0];
    await as('demo.accountant1', '/finance/cash-bank', {method: 'POST', body: {direction: 'deposit', cashboxId: box.id, bankAccountId: a0[0].id, date: plus(-1), amount: '5000.00', description: 'Сдача выручки на счёт (демо)', requestKey: key()}}, [200, 201]); add('Касса-банк');
  });
});
// Выписка: загрузка CSV и сопоставление.
if (accounts.length) await soft('Выписка', async () => {
  const acc = accOf(ctxs[0])[0];
  const existing = items(await as('demo.accountant1', `/finance/statements?accountId=${acc.id}`));
  if (existing.length) return;
  const real = items(await as('demo.accountant1', `/finance/bank-transactions?accountId=${acc.id}&pageSize=50`));
  const rcp = real.find(t => t.type === 'income'), pay = real.find(t => t.type === 'expense' && t.kind !== 'fee');
  const rows = [['Дата', 'Сумма', 'Назначение', 'Номер документа', 'Контрагент']];
  if (rcp) rows.push([rcp.date, rcp.amount, rcp.description, rcp.reference ?? '', '']);
  if (pay) rows.push([pay.date, '-' + pay.amount, pay.description, pay.reference ?? '', '']);
  rows.push([plus(-3), '18400.00', 'Оплата от ООО «Сомон Трейд (демо)» за товар', 'ПП-9001', 'Сомон Трейд']);
  rows.push([plus(-2), '-2100.50', 'Оплата услуг связи за ноябрь (демо)', 'ПП-9002', 'Телеком']);
  rows.push([plus(-1), '-35.00', 'Комиссия за выписку (демо)', 'ПП-9003', 'Банк']);
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  await as('demo.accountant1', '/finance/statements/import', {method: 'POST', body: {bankAccountId: acc.id, fileName: 'statement-demo.csv', contentBase64: Buffer.from(csv, 'utf8').toString('base64'), closingBalance: null, requestKey: key()}}, [200, 201]); add('Выписки');
  const lines = items(await as('demo.accountant1', `/finance/statements/lines?accountId=${acc.id}&pageSize=100`));
  for (const l of lines) {
    if (l.status !== 'unmatched') continue;
    const target = real.find(t => t.id === rcp?.id && l.reference === rcp.reference) ?? null;
    if (l.reference === (rcp?.reference ?? '#') && rcp) await soft('сопоставление', () => as('demo.accountant1', `/finance/statements/lines/${l.id}/match`, {method: 'POST', body: {action: 'link', bankTransactionId: rcp.id}}));
    else if (l.reference === 'ПП-9001') await soft('сопоставление', () => as('demo.accountant1', `/finance/statements/lines/${l.id}/match`, {method: 'POST', body: {action: 'create', categoryId: incomeCat, counterpartyId: null, requestKey: key()}}));
    else if (l.reference === 'ПП-9003') await soft('сопоставление', () => as('demo.accountant1', `/finance/statements/lines/${l.id}/match`, {method: 'POST', body: {action: 'ignore', note: 'Комиссия уже учтена отдельной операцией'}}));
  }
  add('Строки выписки', lines.length);
});
// Лимиты согласования и заявки на платёж.
const limits = items(await as(A, '/approval-limits'));
if (!limits.length) await soft('Лимиты согласования', async () => {
  const mgrs = [['requirement', 'role', {role: 'accountant'}, 5000, 1], ['requirement', 'category', {categoryId: expenseCats[0]}, 20000, 2], ['authority', 'role', {role: 'accountant'}, 25000, 1], ['authority', 'role', {role: 'manager'}, 1000000, 1]];
  for (const [kind, scope, extra, threshold, levels] of mgrs) { await as(A, '/approval-limits', {method: 'POST', body: {kind, scope, role: null, userId: null, branchId: null, categoryId: null, ...extra, threshold: money(threshold), levels}}, [200, 201]); add('Лимиты согласования'); }
});
const requests = items(await as('demo.accountant1', '/finance/payment-requests?pageSize=50').catch(() => ({items: []})));
if (accounts.length && requests.length < 6) await soft('Заявки на платёж', async () => {
  const c = ctxs[0], acc = accOf(c)[0];
  const mk = async (amount, description, i) => requests.find(x => x.request.reference === `ЗП-${100 + i}`)?.request ?? await as(c.acc, '/finance/payment-requests', {method: 'POST', body: {bankAccountId: acc.id, date: today, kind: 'payment', amount: money(amount), description: `${description} (демо)`, reference: `ЗП-${100 + i}`, counterpartyId: suppliers[i % suppliers.length].counterpartyId, categoryId: expenseCats[i % 3], settlementId: null, requestKey: key()}}, [200, 201]);
  const act = (actor, id, action, reason = null) => as(actor, `/finance/payment-requests/${id}/${action}`, {method: 'POST', body: {expectedVersion: 0, reason}});
  const fresh = async id => (await as(c.acc, '/finance/payment-requests?pageSize=200')).items.find(r => r.request.id === id).request.version;
  const step2 = async (actor, id, action, reason) => { const st = (await as(c.acc, '/finance/payment-requests?pageSize=200')).items.find(r => r.request.id === id).request.status; if (st !== 'draft' && action === 'submit') return null; return as(actor, `/finance/payment-requests/${id}/${action}`, {method: 'POST', body: {expectedVersion: await fresh(id), reason: reason ?? null}}); };
  const r0 = await mk(3200, 'Хозяйственные расходы офиса', 0);
  const r1 = await mk(48000, 'Оплата поставщику чая', 1); await step2(c.acc, r1.id, 'submit');
  const r2 = await mk(21000, 'Оплата перевозки', 2); await step2(c.acc, r2.id, 'submit'); await step2('demo.manager1', r2.id, 'approve', 'Согласовано');
  const r3 = await mk(15500, 'Аренда склада за месяц', 3); await step2(c.acc, r3.id, 'submit'); await step2('demo.manager1', r3.id, 'approve', 'Согласовано'); await soft('проведение заявки', () => step2(c.acc, r3.id, 'post'));
  const r4 = await mk(72000, 'Предоплата за партию масла', 4); await step2(c.acc, r4.id, 'submit'); await step2('demo.manager1', r4.id, 'reject', 'Нет договора, уточните условия');
  const r5 = await mk(1800, 'Канцелярия и расходные материалы', 5); await step2(c.acc, r5.id, 'cancel', 'Закуплено за наличные');
  add('Заявки на платёж', 6);
});
// Бюджеты, сценарии, плановые платежи.
const month = d => d.slice(0, 7) + '-01';
const budgetsNow = items(await as(A, `/finance/budgets?month=${month(today)}`).catch(() => []));
if (!budgetsNow.length) await soft('Бюджеты', async () => {
  for (const mo of [month(plus(-30)), month(today), month(plus(31))]) for (const [i, id] of expenseCats.entries()) {
    await as(A, '/finance/budgets', {method: 'PUT', body: {branchId: null, categoryId: id, month: mo, amount: money(60000 - i * 15000)}}); add('Бюджеты');
    for (const c of ctxs) { await as(A, '/finance/budgets', {method: 'PUT', body: {branchId: c.branch.id, categoryId: id, month: mo, amount: money(20000 - i * 4000 + c.i * 1500)}}); add('Бюджеты'); }
  }
  await as(A, '/finance/budgets', {method: 'PUT', body: {branchId: null, categoryId: incomeCat, month: month(today), amount: '900000.00'}}); add('Бюджеты');
});
const scen = items(await as(A, '/finance/scenarios'));
for (const [code, name, inf, out, note] of [['stress-demo', 'Стресс: падение выручки (демо)', 0.7, 1.05, 'Продажи -30 %, расходы +5 %'], ['growth-demo', 'Рост: новые торговые точки (демо)', 1.2, 1.1, 'Выручка +20 %, расходы +10 %'], ['season-demo', 'Сезон Навруз (демо)', 1.35, 1.2, 'Пик спроса на бакалею и сладости']])
  if (!scen.some(s => s.code === code)) await soft('Сценарий ' + code, async () => { await as(A, '/finance/scenarios', {method: 'POST', body: {code, name, inflowFactor: inf, outflowFactor: out, note}}); add('Сценарии бюджета'); });
const planned = items(await as(A, '/finance/planned-payments').catch(() => []));
if (planned.filter(p => (p.payment?.description || '').includes(M)).length < 8) await soft('Плановые платежи', async () => {
  const spec = [['outflow', 3, 15000, 'Аренда офиса'], ['outflow', 5, 42000, 'Оплата поставщику риса'], ['inflow', 7, 60000, 'Ожидаемая оплата гипермаркета'], ['outflow', 10, 9500, 'Налоги и взносы'], ['inflow', 12, 35000, 'Оплата по отсрочке клиента'], ['outflow', 14, 22000, 'Зарплатный фонд, аванс'], ['inflow', 20, 80000, 'Оптовая отгрузка, платёж'], ['outflow', -2, 6000, 'Просроченный платёж за связь']];
  const ids = [];
  for (const [i, [dir, off, amount, text]] of spec.entries()) { const r = await as(i % 2 ? ctxs[i % 3].mgr : ctxs[i % 3].acc, '/finance/planned-payments', {method: 'POST', body: {direction: dir, date: plus(off), amount: money(amount), description: `${M} ${text}`, branchId: ctxs[i % 3].branch.id, categoryId: dir === 'inflow' ? incomeCat : expenseCats[i % 3], counterpartyId: null, settlementId: null, requestKey: key()}}, [200, 201]); ids.push(r.id); add('Плановые платежи'); }
  await soft('исполнение планового платежа', () => as(A, `/finance/planned-payments/${ids[3]}/complete`, {method: 'POST', body: {note: 'Оплачено'}})); await soft('отмена планового платежа', () => as(A, `/finance/planned-payments/${ids[5]}/cancel`, {method: 'POST', body: {note: 'Перенесено на следующий месяц'}}));
});

// ---------- Закупочный прайс-лист: финальный маркер ----------
if (Object.keys(report.skipped).length) console.log('Есть пропущенные разделы: финальный маркер не ставится, повторный запуск продолжит работу.');
else if (!(await as(A, '/distribution/price-lists')).some(p => p.code === 'DEMO-PURCHASE')) {
const purchaseList = (await as(A, '/distribution/price-lists', {method: 'POST', body: {code: 'DEMO-PURCHASE', name: 'Закупочные цены (демо)', kind: 'purchase'}}))?.id ?? (await as(A, '/distribution/price-lists')).find(p => p.code === 'DEMO-PURCHASE').id; add('Прайс-листы');
for (const s of productSpec) { await as(A, '/distribution/prices', {method: 'POST', body: {priceListId: purchaseList, productId: P(s[0]), price: money(s[10]), validFrom: plus(-20)}}); add('Цены'); }
}

// ---------- Закрытый период: прошлый месяц ----------
const periods = items(await as(A, '/financial-periods'));
const prevStart = (() => { const d = new Date(today + 'T00:00:00Z'); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 2); return d.toISOString().slice(0, 10); })();
const prevEnd = (() => { const d = new Date(prevStart + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); })();
if (!periods.some(p => p.startDate === prevStart)) await soft('Финансовый период', async () => { await as(A, '/financial-periods/close', {method: 'POST', body: {branchId: null, kind: 'month', startDate: prevStart, endDate: prevEnd, note: 'Месяц закрыт после сверки (демо)'}}, [200, 201]); add('Закрытые периоды'); });

console.log('\nСоздано:', JSON.stringify(report.filled, null, 1));
if (Object.keys(report.skipped).length) console.log('Пропущено:', JSON.stringify(report.skipped, null, 1));
