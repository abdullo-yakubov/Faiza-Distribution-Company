// 3-2-1 backup of the FAIZA PostgreSQL database (F-030).
//   copy 1 — primary backup directory on the server        (FAIZA_BACKUP_PRIMARY_DIR, default .runtime/backups/321/primary)
//   copy 2 — second, independent medium (other disk / NAS)  (FAIZA_BACKUP_SECOND_DIR)
//   copy 3 — off-host target through rclone (S3-compatible, SFTP, ...) (FAIZA_BACKUP_REMOTE, e.g. "faiza-s3:faiza-backups/prod")
// The live database is the primary data. Optional AES-256-GCM encryption with a key file kept away from the backups
// (FAIZA_BACKUP_KEY_FILE). Each copy gets a manifest and a sha256 file; copies are re-hashed after writing.
//
// Usage:
//   node scripts/backup/backup-321.mjs                 # pg_dump from FAIZA_BACKUP_DB or .runtime/local.json
//   node scripts/backup/backup-321.mjs --from=<dump>   # distribute an existing dump (e.g. exported from the Docker /backups volume)
//   options: --primary-dir=  --second-dir=  --remote=  --keep-days=14  --strict (exit 2 unless all three copies are verified)
import fs from 'node:fs';
import path from 'node:path';
import {
  args, sourceConnection, runPg, sha256File, readKey, encryptFile, writeManifest, applyRetention,
  sameDevice, rclone, appendLog, redact,
} from './lib.mjs';

const options = args();
const primaryDir = path.resolve(options['primary-dir'] || process.env.FAIZA_BACKUP_PRIMARY_DIR || '.runtime/backups/321/primary');
const secondDir = options['second-dir'] || process.env.FAIZA_BACKUP_SECOND_DIR || '';
const remote = (options.remote || process.env.FAIZA_BACKUP_REMOTE || '').replace(/\/+$/, '');
const keyFile = process.env.FAIZA_BACKUP_KEY_FILE || '';
const keepDays = Number(options['keep-days'] || process.env.FAIZA_BACKUP_KEEP_DAYS || 14);
const logFile = path.join(path.dirname(primaryDir), 'backup-log.jsonl');

const report = {startedUtc: new Date().toISOString(), copies: [], warnings: []};
const inside = (file, dir) => dir && !path.relative(path.resolve(dir), path.resolve(file)).startsWith('..');

try {
  fs.mkdirSync(primaryDir, {recursive: true});
  if (keyFile && (inside(keyFile, primaryDir) || inside(keyFile, secondDir)))
    throw new Error('The encryption key file must not be stored in a backup directory.');
  const key = keyFile ? readKey(keyFile) : null;
  if (!key) report.warnings.push('Backups are not encrypted: set FAIZA_BACKUP_KEY_FILE (or use encrypted dumps from the API, Backups__EncryptionKey).');

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const baseName = `faiza-${stamp}.dump${key ? '.enc' : ''}`;
  const target = path.join(primaryDir, baseName);
  const plain = path.join(primaryDir, `.faiza-${stamp}.partial`);
  let source;

  // Copy 1: primary.
  if (options.from) {
    if (!fs.existsSync(options.from) || fs.statSync(options.from).size === 0) throw new Error('--from file is missing or empty.');
    fs.copyFileSync(options.from, plain);
    source = {kind: 'file', name: path.basename(options.from)};
  } else {
    const connection = sourceConnection();
    runPg('pg_dump', connection, ['-d', connection.database, '-Fc', '-f', plain]);
    source = {kind: 'pg_dump', host: connection.host, database: connection.database};
  }
  if (fs.statSync(plain).size === 0) throw new Error('Empty dump.');
  if (key) { await encryptFile(plain, target, key); fs.rmSync(plain); } else fs.renameSync(plain, target);

  const manifest = {
    file: baseName, sha256: await sha256File(target), bytes: fs.statSync(target).size, createdUtc: report.startedUtc,
    encrypted: Boolean(key), format: 'pg_dump custom', source, tool: 'scripts/backup/backup-321.mjs',
  };
  writeManifest(primaryDir, manifest);
  report.copies.push({copy: 'primary', status: 'OK', location: 'local'});

  // Copy 2: second medium.
  if (!secondDir) report.copies.push({copy: 'second', status: 'NOT_CONFIGURED'});
  else {
    fs.mkdirSync(secondDir, {recursive: true});
    if (sameDevice(primaryDir, secondDir)) report.warnings.push('Second copy is on the same device as the primary copy: it is not an independent medium.');
    const copy = path.join(secondDir, baseName);
    fs.copyFileSync(target, copy);
    const hash = await sha256File(copy);
    if (hash !== manifest.sha256) throw new Error('Second copy checksum mismatch.');
    writeManifest(secondDir, manifest);
    report.copies.push({copy: 'second', status: 'OK', independentDevice: !sameDevice(primaryDir, secondDir)});
  }

  // Copy 3: off-host through rclone; credentials live only in the rclone configuration.
  if (!remote) report.copies.push({copy: 'offhost', status: 'NOT_CONFIGURED'});
  else {
    try {
      for (const suffix of ['', '.manifest.json', '.sha256'])
        rclone(['copyto', path.join(primaryDir, baseName + suffix), `${remote}/${baseName}${suffix}`]);
      const line = rclone(['hashsum', 'sha256', '--download', `${remote}/${baseName}`]);
      const remoteHash = line.split(/\s+/)[0];
      if (remoteHash !== manifest.sha256) throw new Error('Off-host copy checksum mismatch.');
      report.copies.push({copy: 'offhost', status: 'OK', remote: remote.split(':')[0] + ':***'});
    } catch (error) {
      report.copies.push({copy: 'offhost', status: 'FAILED', error: redact(error.message)});
    }
  }

  report.retention = {primary: applyRetention(primaryDir, keepDays), second: secondDir ? applyRetention(secondDir, keepDays) : []};
  report.file = baseName;
  report.sha256 = manifest.sha256;
  report.bytes = manifest.bytes;
  const ok = name => report.copies.find(x => x.copy === name)?.status === 'OK';
  report.compliant321 = ok('primary') && ok('second') && ok('offhost') && report.copies.find(x => x.copy === 'second').independentDevice;
  report.finishedUtc = new Date().toISOString();
  appendLog(logFile, {event: 'backup', ...report});
  console.log(JSON.stringify(report, null, 2));
  if (options.strict && !report.compliant321) process.exitCode = 2;
  if (report.copies.some(x => x.status === 'FAILED')) process.exitCode = 1;
} catch (error) {
  const message = redact(error.message);
  appendLog(logFile, {event: 'backup', status: 'FAILED', error: message});
  console.error('Backup failed: ' + message);
  process.exitCode = 1;
}
