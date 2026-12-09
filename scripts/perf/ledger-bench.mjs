// F-025 / D-V11-010: сравнение прежней выборки журнала при проведении и агрегированного окна (PostingWindowSql).
//
//   node tests/perf/seed-synthetic.mjs "<conn faiza_<name>_perf_<suffix>>" 100000   # сначала синтетика
//   node scripts/perf/ledger-bench.mjs "<conn faiza_<name>_perf_<suffix>>" [--repeat=15] [--dates=5]
//
// Только чтение: каждый замер — EXPLAIN (ANALYZE, BUFFERS) внутри BEGIN READ ONLY ... ROLLBACK. Отказывается работать
// с базой, имя которой не faiza_<name>_perf_<suffix>. Время — серверное (Execution Time из плана), без накладных
// расходов psql/сети, поэтому это нижняя граница; перенос строк в приложение прежним способом здесь не измеряется,
// а оценивается числом строк и байт результата.
//
// Кроме времени скрипт сверяет результат: окно, посчитанное SQL, должно совпасть с окном, посчитанным в JS по полному
// списку строк (то же, что BalanceRules.Window). Любое расхождение — ненулевой код выхода.
// Результат: .runtime/perf/ledger-bench-<время>.json. Числа в отчёт переносятся только из этого файла.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import {spawnSync} from 'node:child_process';
import {pgTool} from '../../tests/support/environment.mjs';

const [connection, ...flags] = process.argv.slice(2);
assert.ok(connection, 'usage: ledger-bench.mjs "<connection string>" [--repeat=15] [--dates=5]');
const flag = (name, fallback) => Number(flags.find(x => x.startsWith(`--${name}=`))?.split('=')[1] ?? fallback);
const repeat = flag('repeat', 15), datesPerBox = flag('dates', 5);
assert.ok(Number.isInteger(repeat) && repeat >= 3 && repeat <= 200, '--repeat: 3..200');
assert.ok(Number.isInteger(datesPerBox) && datesPerBox >= 1 && datesPerBox <= 50, '--dates: 1..50');
const f = Object.fromEntries(connection.split(';').filter(Boolean).map(p => { const i = p.indexOf('='); return [p.slice(0, i).trim().toLowerCase(), p.slice(i + 1)]; }));
assert.match(f.database, /^faiza_[a-z0-9_]+_perf_[a-z0-9]+$/, 'database name must be faiza_<name>_perf_<suffix>');

function psql(sql) {
  const r = spawnSync(pgTool('psql'), ['-h', f.host, '-p', f.port || '5432', '-U', f.username, '-d', f.database, '-w', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'],
    {input: sql, env: {...process.env, PGPASSWORD: f.password ?? ''}, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024});
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
const readOnly = sql => psql(`BEGIN TRANSACTION READ ONLY;\n${sql}\nROLLBACK;`);

// SQL окна берётся из исходника, чтобы бенчмарк не разошёлся с рабочим кодом.
const source = fs.readFileSync('backend/src/FaizaDistribution.Infrastructure/Services/BalanceService.cs', 'utf8');
const windowSql = source.match(/PostingWindowSql = """([\s\S]*?)"""/)?.[1];
assert.ok(windowSql, 'PostingWindowSql not found in BalanceService.cs');
const bind = (sql, box, date) => sql.replaceAll('@cashboxId', String(Number(box))).replaceAll('@date', `DATE '${date}'`);
// Прежний запрос LedgerService (до F-025): все проведённые строки кассы.
const fullSql = box => `SELECT "Date", "PostingSeq", "Type", "Amount" FROM "Operations" WHERE "CashboxId" = ${Number(box)} AND "Status" = 'posted'`;

function explain(sql) {
  const plan = JSON.parse(readOnly(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql};`))[0];
  return {ms: plan['Execution Time'], planning: plan['Planning Time'], rows: plan.Plan['Actual Rows'], node: plan.Plan['Node Type'],
    sharedHit: plan.Plan['Shared Hit Blocks'] ?? 0, sharedRead: plan.Plan['Shared Read Blocks'] ?? 0};
}
const pct = (values, p) => { const s = [...values].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(p / 100 * s.length) - 1)]; };
const stats = values => ({p50: pct(values, 50), p95: pct(values, 95), max: Math.max(...values), n: values.length});

// Эталон в JS по полному списку (как BalanceRules.Window), деньги — в копейках BigInt.
const cents = text => { const [i, d = ''] = String(text).split('.'); const sign = i.startsWith('-') ? -1n : 1n; return sign * (BigInt(i.replace('-', '')) * 100n + BigInt((d + '00').slice(0, 2))); };
function referenceWindow(rows, date) {
  rows.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.seq ?? -Infinity) - (b.seq ?? -Infinity) || a.id - b.id);
  let max = 0n, running = 0n, delta = 0n, before = null, after = null;
  for (const r of rows) {
    const signed = r.type === 'income' ? r.amount : -r.amount;
    running += signed;
    if (r.seq !== null && BigInt(r.seq) > max) max = BigInt(r.seq);
    if (r.date <= date) { delta += signed; before = before === null || running < before ? running : before; }
    else after = after === null || running < after ? running : after;
  }
  return {max, delta, before, after};
}

const boxes = psql(`SELECT "CashboxId", count(*) FROM "Operations" WHERE "Status" = 'posted' GROUP BY 1 ORDER BY 2 DESC LIMIT 8;`)
  .split('\n').filter(Boolean).map(l => l.split('|').map(Number));
assert.ok(boxes.length, 'no posted operations: run tests/perf/seed-synthetic.mjs first');
const total = Number(psql(`SELECT count(*) FROM "Operations" WHERE "Status" = 'posted';`));
const indexes = psql(`SELECT indexname FROM pg_indexes WHERE tablename = 'Operations' ORDER BY 1;`).split('\n');
psql('ANALYZE "Operations";');

const results = [];
let mismatches = 0;
for (const [box, count] of boxes) {
  const rows = readOnly(`COPY (SELECT "Id", "Date", "PostingSeq", "Type", "Amount" FROM "Operations" WHERE "CashboxId" = ${box} AND "Status" = 'posted') TO STDOUT WITH (FORMAT csv);`)
    .split('\n').filter(Boolean).map(l => { const [id, date, seq, type, amount] = l.split(','); return {id: Number(id), date, seq: seq === '' ? null : Number(seq), type, amount: cents(amount)}; });
  const bytes = Buffer.byteLength(rows.map(r => `${r.date},${r.seq},${r.type},${r.amount}`).join('\n'));
  const days = [...new Set(rows.map(r => r.date))].sort();
  const sample = Array.from({length: Math.min(datesPerBox, days.length)}, (_, i) => days[Math.floor(i * (days.length - 1) / Math.max(1, datesPerBox - 1))]);
  for (const date of sample) {
    const [maxSeq, delta, before, after] = readOnly(bind(windowSql, box, date) + ';').split('|');
    const expected = referenceWindow(rows, date);
    const same = BigInt(maxSeq) === expected.max && cents(delta) === expected.delta
      && (before === '' ? expected.before === null : cents(before) === expected.before)
      && (after === '' ? expected.after === null : cents(after) === expected.after);
    if (!same) { mismatches++; console.error(`MISMATCH cashbox ${box} date ${date}`); }
    const full = [], window = [];
    let fullPlan, windowPlan;
    for (let i = 0; i < repeat; i++) {
      fullPlan = explain(fullSql(box)); full.push(fullPlan.ms);
      windowPlan = explain(bind(windowSql, box, date)); window.push(windowPlan.ms);
    }
    results.push({cashboxId: box, postedRows: count, date, equivalent: same,
      full: {...stats(full), rowsReturned: fullPlan.rows, approxBytes: bytes, node: fullPlan.node, sharedHit: fullPlan.sharedHit, sharedRead: fullPlan.sharedRead},
      window: {...stats(window), rowsReturned: windowPlan.rows, node: windowPlan.node, sharedHit: windowPlan.sharedHit, sharedRead: windowPlan.sharedRead}});
    console.log(`cashbox ${box} (${count} rows) ${date}: full p50 ${stats(full).p50.toFixed(2)} ms/${fullPlan.rows} rows, window p50 ${stats(window).p50.toFixed(2)} ms/1 row, equivalent=${same}`);
  }
}

fs.mkdirSync('.runtime/perf', {recursive: true});
const file = `.runtime/perf/ledger-bench-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
fs.writeFileSync(file, JSON.stringify({
  time: new Date().toISOString(), database: f.database, postedOperations: total, repeat, indexes,
  machine: {platform: process.platform, cpus: os.cpus().length, cpu: os.cpus()[0]?.model, memoryGb: +(os.totalmem() / 2 ** 30).toFixed(1), node: process.version},
  postgres: psql('SHOW server_version;'),
  note: 'Server-side Execution Time from EXPLAIN ANALYZE; excludes network and EF materialization of the full ledger.',
  mismatches, results}, null, 2));
console.log(`Ledger bench: ${results.length} samples, ${mismatches} mismatches; ${file}`);
process.exitCode = mismatches ? 1 : 0;
