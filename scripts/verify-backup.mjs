import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const bin = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';
const config = JSON.parse(fs.readFileSync('.runtime/local.json','utf8'));
const fields = Object.fromEntries(config.ConnectionStrings__CashDb.split(';').map(pair=>pair.split('=')));
assert.equal(fields.Host,'127.0.0.1');
assert.match(fields.Database,/^faiza_[a-z0-9]+$/);
const source = fields.Database+'_test';
const dir = fs.mkdtempSync(path.resolve('.runtime/restore-'));
const password = crypto.randomBytes(32).toString('hex');
const secret = path.join(dir,'init-password');
const archive = path.join(dir,'source.dump');
const cluster = path.join(dir,'cluster');
let port = String(crypto.randomInt(50000,60000));
const origin = ['-h','127.0.0.1','-p',fields.Port,'-U',fields.Username,'-d',source];
const target = ['-h','127.0.0.1','-p',port,'-U','restore_admin','-d','postgres'];
const portIndex = target.indexOf(port);
function run(tool,args,pw,input) {
  const result=spawnSync(path.join(bin,tool),args,{encoding:'utf8',input,env:{...process.env,PGPASSWORD:pw,PGCLIENTENCODING:'UTF8'},maxBuffer:16*1024*1024});
  if(result.status!==0) throw new Error(tool+': '+(result.error?.message||result.stderr));
  return result.stdout.trim();
}
function signature(connection,pw) {
  const sql=q=>run('psql',[...connection,'-XAt','-v','ON_ERROR_STOP=1'],pw,q);
  const tables=sql("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;").split(/\r?\n/);
  assert.ok(tables.includes('Operations') && tables.includes('__EFMigrationsHistory'));
  const rows=tables.map(name=>{
    const identifier='"'+name.replaceAll('"','""')+'"';
    return [name,sql("SELECT count(*) || ':' || md5(coalesce(string_agg(h,'' ORDER BY h),'')) FROM (SELECT md5(to_jsonb(t)::text) h FROM public."+identifier+" t) rows;")];
  });
  // V10.1.2 (F-04): кроме данных сверяются ограничения, индексы, триггеры неизменяемости и текущие значения последовательностей.
  // CHECK сверяются по имени и таблице: при восстановлении PostgreSQL заново разбирает выражение IN по varchar
  // и печатает эквивалентную, но текстуально другую запись. Остальные ограничения сверяются по полному определению.
  const schema=[
    ['@constraints',sql("SELECT count(*)||':'||md5(string_agg(c,'|' ORDER BY c)) FROM (SELECT conrelid::regclass||':'||conname||':'||CASE WHEN contype='c' THEN 'check' ELSE pg_get_constraintdef(oid) END c FROM pg_constraint WHERE connamespace='public'::regnamespace) x;")],
    ['@indexes',sql("SELECT count(*)||':'||md5(string_agg(indexdef,'|' ORDER BY indexname)) FROM pg_indexes WHERE schemaname='public';")],
    ['@triggers',sql("SELECT count(*)||':'||md5(string_agg(tgrelid::regclass||':'||tgname,'|' ORDER BY tgrelid::regclass::text,tgname)) FROM pg_trigger WHERE NOT tgisinternal;")],
    ['@sequences',sql("SELECT coalesce(md5(string_agg(sequencename||':'||coalesce(last_value::text,'-'),'|' ORDER BY sequencename)),'none') FROM pg_sequences WHERE schemaname='public';")],
  ];
  return [...rows,...schema];
}
let started=false;
try {
  fs.writeFileSync(secret,password);
  run('initdb',['-D',cluster,'-U','restore_admin','--auth=scram-sha-256','--pwfile='+secret,'--encoding=UTF8','--locale=C'],password);
  fs.unlinkSync(secret);
  // На Windows postgres.exe наследует каналы вывода pg_ctl, и spawnSync ждал бы их закрытия до остановки сервера:
  // запуск без каналов, журнал сервера пишется в postgres.log.
  // Случайный порт может попасть в диапазон, зарезервированный Windows (Hyper-V): до пяти попыток.
  for(let attempt=1;;attempt++){
    const start=spawnSync(path.join(bin,'pg_ctl'),['-D',cluster,'-l',path.join(dir,'postgres.log'),'-o','-h 127.0.0.1 -p '+port,'-w','start'],{stdio:'ignore'});
    if(start.status===0)break;
    // pg_ctl -w может вернуть ошибку по таймауту ожидания, хотя сервер уже поднялся (медленный диск, антивирус).
    if(spawnSync(path.join(bin,'pg_ctl'),['-D',cluster,'status'],{stdio:'ignore'}).status===0)break;
    if(attempt===5) throw new Error('pg_ctl start failed; see '+path.join(dir,'postgres.log'));
    port=String(crypto.randomInt(50000,60000));target[portIndex]=port;
  }
  started=true;
  const before=signature(origin,fields.Password);
  run('pg_dump',[...origin,'-Fc','-f',archive],fields.Password);
  run('pg_restore',[...target,'--single-transaction','--no-owner','--no-privileges',archive],password);
  assert.deepEqual(signature(target,password),before);
  assert.throws(()=>run('pg_restore',[...target,'--single-transaction','--no-owner','--no-privileges',archive],password));
  assert.deepEqual(signature(target,password),before);
  // Повреждённый и чужой архивы отклоняются, восстановленная база остаётся прежней.
  const damaged=path.join(dir,'damaged.dump');
  const bytes=fs.readFileSync(archive);
  fs.writeFileSync(damaged,bytes.subarray(0,Math.floor(bytes.length/2)));
  assert.throws(()=>run('pg_restore',[...target,'--single-transaction','--no-owner','--no-privileges',damaged],password));
  const foreign=path.join(dir,'foreign.dump');
  fs.writeFileSync(foreign,'not a pg_dump archive');
  assert.throws(()=>run('pg_restore',['--list',foreign],password));
  assert.throws(()=>run('pg_restore',['--list',path.join(dir,'missing.dump')],password));
  assert.deepEqual(signature(target,password),before);
  const data=before.filter(([name])=>!name.startsWith('@')).length;
  fs.writeFileSync(path.join(dir,'result.json'),JSON.stringify({passed:true,tables:data,schemaChecks:before.length-data,duplicateRestoreRolledBack:true,damagedArchiveRejected:true}));
  console.log('PASS isolated restore: '+data+' tables, constraints, indexes, triggers and sequences matched; repeated restore rolled back; damaged, foreign and missing archives rejected.');
} finally {
  if(fs.existsSync(secret))fs.unlinkSync(secret);
  // Останавливаем и сервер, поднятый попыткой, которую pg_ctl счёл неудачной.
  if(started||fs.existsSync(path.join(cluster,'postmaster.pid')))spawnSync(path.join(bin,'pg_ctl'),['-D',cluster,'-m','fast','-w','stop'],{stdio:'ignore'});
}
