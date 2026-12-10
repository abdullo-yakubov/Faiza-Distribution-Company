// Restore drill for the 3-2-1 backups (F-031): checksum → (decrypt) → restore into an ISOLATED database → sanity checks,
// with measured RTO (time to a verified restored database) and RPO (age of the backup at the moment of the drill).
//
// Target (never the production database):
//   default                      — a throw-away PostgreSQL cluster (initdb on a random local port, removed afterwards);
//   FAIZA_RESTORE_DB=<Npgsql cs> — an existing EMPTY database whose name ends with "_restore" (e.g. faiza_demo_restore).
//
// Usage:
//   node scripts/backup/restore-verify.mjs                       # newest backup in the primary directory
//   node scripts/backup/restore-verify.mjs --file=<backup>       # specific file; its .manifest.json must lie next to it
//   options: --dir=<backup directory>  --keep (keep the temporary cluster for inspection)
// Encrypted backups (.enc) need FAIZA_BACKUP_KEY_FILE. Requires PostgreSQL client/server tools (PG_BIN or FAIZA_PG_BIN).
// On this Windows machine initdb/postgres need the ComSpec wrapper described in CLAUDE.md.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {
  args, parseConnection, runPg, pgTool, sha256File, readKey, decryptFile, isEncrypted, readManifests, rpoHours,
  appendLog, redact, RPO_TARGET_HOURS, RTO_TARGET_HOURS,
} from './lib.mjs';

const options = args();
const directory = path.resolve(options.dir || process.env.FAIZA_BACKUP_PRIMARY_DIR || '.runtime/backups/321/primary');
const logFile = path.join(path.dirname(directory), 'restore-log.jsonl');
const started = Date.now();
const report = {startedUtc: new Date(started).toISOString(), checks: {}};
fs.mkdirSync(path.dirname(directory), {recursive: true});
const work = fs.mkdtempSync(path.join(path.dirname(directory), 'restore-'));
let cluster = null;

function pickBackup() {
  if (options.file) {
    const file = path.resolve(options.file);
    const manifestFile = file + '.manifest.json';
    if (!fs.existsSync(manifestFile)) throw new Error('Manifest not found next to the backup: ' + path.basename(manifestFile));
    return {file, manifest: JSON.parse(fs.readFileSync(manifestFile, 'utf8'))};
  }
  const manifests = readManifests(directory);
  if (!manifests.length) throw new Error('No backups with manifests in ' + directory);
  const manifest = manifests.at(-1);
  return {file: path.join(directory, manifest.file), manifest};
}

/** Starts a temporary cluster with a random superuser password; returns its connection. */
function startCluster() {
  const password = crypto.randomBytes(24).toString('hex');
  const data = path.join(work, 'cluster');
  const pwFile = path.join(work, 'pw');
  fs.writeFileSync(pwFile, password, {mode: 0o600});
  const init = spawnSync(pgTool('initdb'), ['-D', data, '-U', 'restore_admin', '--auth=scram-sha-256', '--pwfile=' + pwFile, '--encoding=UTF8', '--locale=C'], {stdio: 'ignore'});
  fs.rmSync(pwFile, {force: true});
  if (init.status !== 0) throw new Error('initdb failed (PG_BIN, ComSpec wrapper?)');
  for (let attempt = 1; ; attempt++) {
    const port = String(crypto.randomInt(50000, 60000));
    const start = spawnSync(pgTool('pg_ctl'), ['-D', data, '-l', path.join(work, 'postgres.log'), '-o', `-h 127.0.0.1 -p ${port}`, '-w', 'start'], {stdio: 'ignore'});
    if (start.status === 0 || spawnSync(pgTool('pg_ctl'), ['-D', data, 'status'], {stdio: 'ignore'}).status === 0) {
      cluster = data;
      const connection = {host: '127.0.0.1', port, username: 'restore_admin', password, database: 'faiza_drill_restore'};
      runPg('psql', {...connection, database: 'postgres'}, ['-d', 'postgres', '-XAtq', '-c', 'CREATE DATABASE faiza_drill_restore']);
      return connection;
    }
    if (attempt === 5) throw new Error('pg_ctl start failed; see postgres.log in ' + work);
  }
}

function existingTarget() {
  const connection = parseConnection(process.env.FAIZA_RESTORE_DB);
  if (!/_restore$/.test(connection.database || '')) throw new Error('FAIZA_RESTORE_DB must point to a database whose name ends with "_restore".');
  const tables = runPg('psql', connection, ['-d', connection.database, '-XAtq', '-c', "SELECT count(*) FROM pg_tables WHERE schemaname='public'"]);
  if (tables !== '0') throw new Error('The restore database is not empty: recreate it before the drill.');
  return connection;
}

const sql = (connection, query) => runPg('psql', connection, ['-d', connection.database, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', query]);

try {
  const {file, manifest} = pickBackup();
  report.file = path.basename(file);
  report.backupCreatedUtc = manifest.createdUtc;

  // 1. Integrity: the file must match the manifest checksum before anything is restored.
  const hash = await sha256File(file);
  report.checks.checksum = hash === manifest.sha256;
  if (!report.checks.checksum) throw new Error('Checksum mismatch: the backup is damaged or was replaced.');

  // 2. Decrypt into the work directory (never next to the backups).
  let archive = file;
  if (isEncrypted(file)) {
    if (!process.env.FAIZA_BACKUP_KEY_FILE) throw new Error('Encrypted backup: set FAIZA_BACKUP_KEY_FILE.');
    archive = path.join(work, 'restore.dump');
    await decryptFile(file, archive, readKey(process.env.FAIZA_BACKUP_KEY_FILE));
  }
  // pg_restore --list reads the archive table of contents without any database connection.
  report.checks.archiveReadable = spawnSync(pgTool('pg_restore'), ['--list', archive], {stdio: 'ignore'}).status === 0;
  if (!report.checks.archiveReadable) throw new Error('The archive is not a readable pg_dump custom-format file.');

  // 3. Restore into the isolated target in one transaction.
  const target = process.env.FAIZA_RESTORE_DB ? existingTarget() : startCluster();
  report.target = process.env.FAIZA_RESTORE_DB ? 'existing *_restore database' : 'temporary cluster';
  runPg('pg_restore', target, ['-d', target.database, '--single-transaction', '--no-owner', '--no-privileges', archive]);

  // 4. Sanity checks of the restored copy (counts only; no business data is printed).
  const count = table => Number(sql(target, `SELECT count(*) FROM public."${table}"`));
  report.checks.migrations = count('__EFMigrationsHistory');
  report.checks.users = count('Users');
  report.checks.operations = count('Operations');
  report.checks.auditEvents = count('AuditEvents');
  report.checks.immutableTriggers = Number(sql(target, "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('public.\"Operations\"'::regclass, 'public.\"AuditEvents\"'::regclass)"));
  if (report.checks.migrations === 0) throw new Error('Restored database has no migration history.');
  if (report.checks.immutableTriggers === 0) throw new Error('Immutability triggers are missing in the restored database.');
  if (manifest.migrations !== undefined && manifest.migrations !== report.checks.migrations)
    throw new Error('Migration count differs from the manifest.');

  // 5. Measurements.
  report.rtoMinutes = +((Date.now() - started) / 60_000).toFixed(2);
  report.rpoHours = +rpoHours(manifest.createdUtc, new Date(started)).toFixed(2);
  report.targets = {rpoHours: RPO_TARGET_HOURS, rtoHours: RTO_TARGET_HOURS};
  report.withinTargets = report.rpoHours <= RPO_TARGET_HOURS && report.rtoMinutes <= RTO_TARGET_HOURS * 60;
  report.note = 'RTO covers checksum, decryption, restore and checks on this host; add API start-up and DNS switch time for a full recovery.';
  report.status = 'PASS';
  report.finishedUtc = new Date().toISOString();
  appendLog(logFile, {event: 'restore-drill', ...report});
  console.log(JSON.stringify(report, null, 2));
  if (!report.withinTargets) process.exitCode = 3;
} catch (error) {
  report.status = 'FAILED';
  report.error = redact(error.message);
  appendLog(logFile, {event: 'restore-drill', ...report});
  console.error('Restore drill failed: ' + report.error);
  process.exitCode = 1;
} finally {
  if (cluster && !options.keep) spawnSync(pgTool('pg_ctl'), ['-D', cluster, '-m', 'fast', '-w', 'stop'], {stdio: 'ignore'});
  if (!options.keep) fs.rmSync(work, {recursive: true, force: true});
}
