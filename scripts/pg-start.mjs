// Запускает локальный кластер PostgreSQL из .runtime/postgres.json (как scripts/dev.mjs), не поднимая API и UI.
// Нужен API-наборам тестов и проверкам резервного копирования: кластер не стартует автоматически.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const config = path.join('.runtime', 'postgres.json');
if (!fs.existsSync(config)) { console.log('Отдельный кластер не настроен (.runtime/postgres.json отсутствует).'); process.exit(0); }
const pg = JSON.parse(fs.readFileSync(config, 'utf8'));
const ctl = path.join(pg.bin, 'pg_ctl.exe');
// В Git Bash переменная называется COMSPEC: без удаления всех вариантов регистра обёртка не применяется.
const env = pg.comspec ? {...Object.fromEntries(Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'comspec')), ComSpec: pg.comspec} : process.env;
if (spawnSync(ctl, ['-D', pg.data, 'status'], {env}).status === 0) { console.log('PostgreSQL уже работает.'); process.exit(0); }
const started = spawnSync(ctl, ['-D', pg.data, '-l', path.join(path.dirname(pg.data), 'postgres.log'), '-w', 'start'], {env, stdio: 'ignore', timeout: 60000});
if (started.status !== 0) { console.error('PostgreSQL не запустился. Журнал: ' + path.join(path.dirname(pg.data), 'postgres.log')); process.exit(1); }
console.log('PostgreSQL запущен.');
