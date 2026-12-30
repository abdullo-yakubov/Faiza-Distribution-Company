// Имитация 1С для обмена с FAIZA: те же правила, что в integrations/1c/FaizaExchange.bsl.
// Вместо базы 1С — локальный JSON-файл с атомарной записью. Секрет берётся только из FAIZA_1C_SECRET
// и никогда не выводится.
//
//   node scripts/simulate-1c.mjs pull|retry|report|status [--url U] [--store F] [--client-id ID]
//        [--mapping F] [--system S] [--reversal reverse_document|cancel_original|manual] [--limit N]
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const prefix = '/api/integration/v1';
const defaultMapping = fileURLToPath(new URL('../integrations/1c/mapping.template.json', import.meta.url));
const defaultStore = '.runtime/onec-store.json';

/** Ошибка, после которой обмен останавливается и повторяется позже с того же курсора. */
export class ExchangeError extends Error {
  constructor(message, {status = 0, fatal = false} = {}) {
    super(message);
    this.name = 'ExchangeError';
    this.status = status;
    this.fatal = fatal;
  }
}

export const loadMapping = (file = defaultMapping) => JSON.parse(fs.readFileSync(file, 'utf8'));

const emptyStore = () => ({version: 1, cursor: 0, counters: {pko: 0, rko: 0, transfer: 0}, documents: [], events: {}, transfers: {}});

export const loadStore = file => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : emptyStore();

export function saveStore(file, store) {
  fs.mkdirSync(path.dirname(path.resolve(file)), {recursive: true});
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(store, null, 2));
  fs.renameSync(temporary, file);
}

export function toCents(amount) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) throw new Error(`Некорректная сумма: ${amount}`);
  return BigInt(match[1]) * 100n + BigInt((match[2] || '').padEnd(2, '0'));
}

export const fromCents = cents => `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;

async function call(options, resource, {method = 'GET', body} = {}) {
  let response, text;
  try {
    response = await (options.fetchImpl || fetch)(options.baseUrl.replace(/\/+$/, '') + prefix + resource, {
      method,
      headers: {Authorization: `Integration ${options.clientId}.${options.secret}`, 'Content-Type': 'application/json', 'X-Faiza-Request': '1'},
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
    text = await response.text();
  } catch (error) {
    throw new ExchangeError(`Нет связи с FAIZA: ${error.message}`);
  }
  let data = null;
  try { data = JSON.parse(text); } catch { /* тело не JSON */ }
  if (response.status === 401 || response.status === 403) {
    throw new ExchangeError(`FAIZA отклонила доступ (HTTP ${response.status}${data?.code ? ', ' + data.code : ''}). Проверьте клиента, секрет и области доступа.`,
      {status: response.status, fatal: true});
  }
  return {status: response.status, data};
}

const requireStatus = (answer, status) => {
  if (answer.status !== status || !answer.data) throw new ExchangeError(`Неожиданный ответ FAIZA: HTTP ${answer.status}`, {status: answer.status});
  return answer.data;
};

function cashboxName(mapping, box) {
  const row = mapping.cashboxes?.[box.code];
  if (!row?.cashbox) throw new Error(`Нет соответствия для кассы ${box.code}.`);
  return row.cashbox;
}

function addDocument(store, kind, fields) {
  const label = {pko: 'ПКО', rko: 'РКО', transfer: 'ПМ'}[kind];
  const number = `1C-${label}-${String(++store.counters[kind]).padStart(6, '0')}`;
  store.documents.push({number, kind, cancelled: false, ...fields});
  return number;
}

/** Создаёт (или находит) документ по событию и возвращает его номер; причина отказа — в исключении. */
function createDocument(store, mapping, event) {
  const payment = event.payment;
  const common = {date: payment.date, amount: payment.amount, documentNumber: payment.documentNumber, eventIds: [event.eventId]};

  if (payment.transfer) {
    const {id, from, to} = payment.transfer;
    const existing = store.transfers[id];
    if (existing) {
      store.documents.find(d => d.number === existing).eventIds.push(event.eventId);
      return existing;
    }
    if (!from || !to) throw new Error(`Перевод ${payment.documentNumber}: вторая касса недоступна служебной учётной записи FAIZA. Дайте ей доступ и повторите отклонённые.`);
    const number = addDocument(store, 'transfer', {...common, from: from.code, to: to.code, fromName: cashboxName(mapping, from), toName: cashboxName(mapping, to)});
    store.transfers[id] = number;
    return number;
  }

  let reversal = null, categoryType = payment.type;
  if (event.type === 'payment.reversed') {
    reversal = mapping.reversalAction;
    if (reversal === 'cancel_original') {
      const original = store.documents.find(d => d.documentNumber === payment.reversalOfNumber && !d.reversalOfNumber);
      if (!original) throw new Error(`Сторно: в 1С не найден документ FAIZA ${payment.reversalOfNumber}.`);
      original.cancelled = true;
      original.eventIds.push(event.eventId);
      return original.number;
    }
    if (reversal === 'manual') throw new Error(`Сторно документа ${payment.reversalOfNumber} оформляется вручную (настройка бухгалтера).`);
    if (reversal !== 'reverse_document') throw new Error('Не выбрано действие для сторно (reversalAction).');
    // Категория сторно принадлежит исходному документу с противоположным типом.
    categoryType = payment.type === 'income' ? 'expense' : 'income';
  }

  const cashbox = cashboxName(mapping, payment.cashbox);
  const category = mapping.categories?.[categoryType]?.[payment.category?.name];
  if (!category) throw new Error(`Нет соответствия для категории "${payment.category?.name}" (${categoryType}).`);
  return addDocument(store, payment.type === 'income' ? 'pko' : 'rko', {
    ...common, cashbox: payment.cashbox.code, cashboxName: cashbox, article: category.article ?? null,
    counterparty: payment.counterparty ?? null, reversalOfNumber: reversal ? payment.reversalOfNumber : null,
    comment: `${reversal ? `СТОРНО ${payment.reversalOfNumber}. ` : ''}FAIZA ${payment.documentNumber}. ${payment.description ?? ''}`
  });
}

async function acknowledge(options, eventId, status, externalNumber, error, summary) {
  const lost = options.failure?.failAck; // 'request' — не дошёл запрос, 'response' — потерян ответ.
  if (lost === 'request') throw new ExchangeError('Имитация: подтверждение не отправлено.');
  const answer = await call(options, `/events/${eventId}/acknowledgement`,
    {method: 'POST', body: {system: options.mapping.system, status, externalNumber, error}});
  if (lost === 'response') throw new ExchangeError('Имитация: ответ на подтверждение потерян.');
  if (answer.status === 409 || answer.status === 404) {
    summary.conflicts.push({eventId, status: answer.status});
    options.log?.(`Подтверждение события ${eventId} не принято: HTTP ${answer.status}`);
    return;
  }
  if (requireStatus(answer, 200).replayed) summary.replayed++;
}

async function processEvent(options, event, summary) {
  const {storePath, mapping} = options;
  const known = loadStore(storePath).events[event.eventId];
  summary.processed++;
  if (known?.status === 'accepted') {
    summary.accepted++;
    return acknowledge(options, event.eventId, 'accepted', known.number, null, summary);
  }
  // «Транзакция»: изменения в копии из файла сохраняются только целиком.
  let store = loadStore(storePath), number = null, reason = null;
  const documents = store.documents.length;
  try {
    number = createDocument(store, mapping, event);
    summary.created += store.documents.length - documents;
  } catch (error) {
    reason = String(error.message).slice(0, 1000);
    store = loadStore(storePath);
  }
  store.events[event.eventId] = {status: reason ? 'rejected' : 'accepted', number, error: reason, sequence: event.sequence};
  saveStore(storePath, store);
  if (reason) {
    summary.rejected++;
    options.log?.(`Событие ${event.eventId} отклонено: ${reason}`);
    return acknowledge(options, event.eventId, 'rejected', null, reason, summary);
  }
  summary.accepted++;
  return acknowledge(options, event.eventId, 'accepted', number, null, summary);
}

const newSummary = () => ({processed: 0, created: 0, accepted: 0, rejected: 0, replayed: 0, pages: 0, conflicts: [], cursor: 0});

function prepare(options) {
  for (const key of ['baseUrl', 'clientId', 'secret']) if (!options[key]) throw new Error(`Не задан параметр ${key}.`);
  return {storePath: defaultStore, limit: 100, ...options, mapping: options.mapping || loadMapping()};
}

/** Забирает новые события. Курсор сохраняется только после подтверждения всей страницы. */
export async function pull(input) {
  const options = prepare(input), summary = newSummary();
  for (;;) {
    const cursor = loadStore(options.storePath).cursor;
    const page = requireStatus(await call(options, `/events?after=${cursor}&limit=${options.limit}`), 200);
    summary.pages++;
    for (const event of page.items) await processEvent(options, event, summary);
    if (options.failure?.crashBeforeCursorSave) throw new ExchangeError('Имитация: сбой до сохранения курсора.');
    const store = loadStore(options.storePath);
    store.cursor = summary.cursor = page.cursor;
    saveStore(options.storePath, store);
    if (!page.hasMore) return summary;
  }
}

/** Повторяет отклонённые события по одному (GET /events/{eventId}); курсор не меняется. */
export async function retryRejected(input) {
  const options = prepare(input), summary = newSummary();
  const store = loadStore(options.storePath);
  const rejected = Object.entries(store.events).filter(([, row]) => row.status === 'rejected').sort((a, b) => a[1].sequence - b[1].sequence);
  for (const [eventId] of rejected) {
    const answer = await call(options, `/events/${eventId}`);
    if (answer.status === 404) {
      options.log?.(`Событие ${eventId} недоступно (404), пропущено.`);
      continue;
    }
    const body = requireStatus(answer, 200);
    await processEvent(options, body.item ?? body, summary);
  }
  summary.cursor = store.cursor;
  return summary;
}

/** Сверка по кассе и дню; перевод учитывается у обеих касс. Суммы — BigInt в дирамах. */
export function report(source = defaultStore) {
  const store = typeof source === 'string' ? loadStore(source) : source;
  const rows = new Map();
  for (const document of store.documents) {
    if (document.cancelled) continue;
    for (const cashbox of document.kind === 'transfer' ? [document.from, document.to] : [document.cashbox]) {
      const key = `${cashbox}|${document.date}`;
      const row = rows.get(key) ?? {cashbox, date: document.date, count: 0, cents: 0n};
      row.count++;
      row.cents += toCents(document.amount);
      rows.set(key, row);
    }
  }
  return {
    rows: [...rows.values()].map(row => ({...row, sum: fromCents(row.cents)}))
      .sort((a, b) => a.cashbox.localeCompare(b.cashbox) || a.date.localeCompare(b.date)),
    cancelled: store.documents.filter(d => d.cancelled).map(d => d.number),
    rejected: Object.entries(store.events).filter(([, row]) => row.status === 'rejected').map(([eventId, row]) => ({eventId, error: row.error}))
  };
}

async function main(argv) {
  const [command, ...rest] = argv;
  const args = {};
  for (let i = 0; i < rest.length; i += 2) {
    if (!rest[i].startsWith('--') || rest[i + 1] === undefined) throw new Error(`Неверный аргумент: ${rest[i]}`);
    args[rest[i].slice(2)] = rest[i + 1];
  }
  if ('secret' in args) throw new Error('Секрет передаётся только через переменную окружения FAIZA_1C_SECRET.');
  const storePath = args.store || defaultStore;
  if (command === 'report') {
    const result = report(storePath);
    for (const row of result.rows) console.log(`${row.cashbox}  ${row.date}  документов: ${row.count}  сумма: ${row.sum}`);
    console.log(`Помечено на удаление: ${result.cancelled.length}; отклонено: ${result.rejected.length}`);
    for (const row of result.rejected) console.log(`  ${row.eventId}: ${row.error}`);
    return;
  }
  if (command === 'status') {
    const store = loadStore(storePath);
    console.log(`Курсор: ${store.cursor}; документов: ${store.documents.length}; отклонено: ${report(store).rejected.length}`);
    return;
  }
  if (command !== 'pull' && command !== 'retry') throw new Error('Команды: pull, retry, report, status.');
  const mapping = loadMapping(args.mapping);
  if (args.system) mapping.system = args.system;
  if (args.reversal) mapping.reversalAction = args.reversal;
  const options = {
    baseUrl: args.url || process.env.FAIZA_1C_URL, clientId: args['client-id'] || process.env.FAIZA_1C_CLIENT_ID,
    secret: process.env.FAIZA_1C_SECRET, storePath, mapping, log: message => console.error(message)
  };
  if (args.limit) options.limit = Number(args.limit);
  const summary = await (command === 'pull' ? pull : retryRejected)(options);
  console.log(`Обработано: ${summary.processed}; создано: ${summary.created}; принято: ${summary.accepted}; отклонено: ${summary.rejected}; курсор: ${summary.cursor}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
