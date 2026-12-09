// Shared helpers for the 3-2-1 backup scripts (F-030/F-031). No secrets are printed: connection
// passwords go only to child processes through PGPASSWORD, remote credentials stay in the rclone config.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {pipeline} from 'node:stream/promises';

export const RPO_TARGET_HOURS = 24;
export const RTO_TARGET_HOURS = 2;
const MAGIC = Buffer.from('FZB1');            // file format: MAGIC | 12-byte IV | AES-256-GCM ciphertext | 16-byte tag
const IV_BYTES = 12, TAG_BYTES = 16;

export function args(argv = process.argv.slice(2)) {
  const result = {};
  for (const item of argv) {
    const match = /^--([a-z0-9-]+)(?:=(.*))?$/.exec(item);
    if (match) result[match[1]] = match[2] ?? true;
  }
  return result;
}

/** Npgsql connection string → fields; keys are case-insensitive. */
export function parseConnection(value) {
  const fields = {};
  for (const part of String(value).split(';').filter(Boolean)) {
    const index = part.indexOf('=');
    if (index > 0) fields[part.slice(0, index).trim().toLowerCase()] = part.slice(index + 1);
  }
  return {host: fields.host || '127.0.0.1', port: fields.port || '5432', database: fields.database, username: fields.username || fields['user id'] || fields.user, password: fields.password};
}

/** Source database: FAIZA_BACKUP_DB, otherwise .runtime/local.json (ConnectionStrings__CashDb). */
export function sourceConnection() {
  if (process.env.FAIZA_BACKUP_DB) return parseConnection(process.env.FAIZA_BACKUP_DB);
  const file = '.runtime/local.json';
  if (!fs.existsSync(file)) throw new Error('Set FAIZA_BACKUP_DB or create .runtime/local.json (scripts/configure-local.mjs).');
  return parseConnection(JSON.parse(fs.readFileSync(file, 'utf8')).ConnectionStrings__CashDb);
}

export function pgTool(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  const bin = process.env.PG_BIN || process.env.FAIZA_PG_BIN || (process.platform === 'win32' ? 'C:/Program Files/PostgreSQL/18/bin' : '');
  return bin ? path.join(bin, exe) : exe;
}

export function runPg(tool, connection, extra, {input} = {}) {
  const result = spawnSync(pgTool(tool), ['-h', connection.host, '-p', connection.port, '-U', connection.username, '-w', ...extra], {
    env: {...process.env, PGPASSWORD: connection.password ?? '', PGCLIENTENCODING: 'UTF8'}, input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error(`${tool} failed: ${redact(result.error?.message || result.stderr || '')}`);
  return result.stdout.trim();
}

/** Removes anything that looks like a password or token from messages before they are printed or logged. */
export function redact(text) {
  return String(text)
    .replace(/(password|pwd|secret|token|key)\s*[=:]\s*[^;\s]+/gi, '$1=***')
    .replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+@/gi, '$1***@');
}

export async function sha256File(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), hash);
  return hash.digest('hex');
}

/** Encryption key: 32 bytes, base64 or hex, read from a file kept OUTSIDE the backup directories. */
export function readKey(file) {
  const text = fs.readFileSync(file, 'utf8').trim();
  const key = /^[0-9a-f]{64}$/i.test(text) ? Buffer.from(text, 'hex') : Buffer.from(text, 'base64');
  if (key.length !== 32) throw new Error('Encryption key must be 32 bytes (base64 or hex).');
  return key;
}

export async function encryptFile(source, destination, key) {
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  fs.writeFileSync(destination, Buffer.concat([MAGIC, iv]), {flag: 'wx', mode: 0o600});
  await pipeline(fs.createReadStream(source), cipher, fs.createWriteStream(destination, {flags: 'a'}));
  fs.appendFileSync(destination, cipher.getAuthTag());
}

export function isEncrypted(file) {
  const fd = fs.openSync(file, 'r');
  try { const head = Buffer.alloc(4); fs.readSync(fd, head, 0, 4, 0); return head.equals(MAGIC); } finally { fs.closeSync(fd); }
}

export async function decryptFile(source, destination, key) {
  const size = fs.statSync(source).size;
  if (size < MAGIC.length + IV_BYTES + TAG_BYTES || !isEncrypted(source)) throw new Error('Not an encrypted FAIZA backup.');
  const fd = fs.openSync(source, 'r');
  const iv = Buffer.alloc(IV_BYTES), tag = Buffer.alloc(TAG_BYTES);
  fs.readSync(fd, iv, 0, IV_BYTES, MAGIC.length);
  fs.readSync(fd, tag, 0, TAG_BYTES, size - TAG_BYTES);
  fs.closeSync(fd);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const start = MAGIC.length + IV_BYTES, end = size - TAG_BYTES - 1;
  try {
    await pipeline(end >= start ? fs.createReadStream(source, {start, end}) : (async function* () {})(), decipher, fs.createWriteStream(destination, {mode: 0o600}));
  } catch (error) {
    fs.rmSync(destination, {force: true});
    throw new Error('Decryption failed: wrong key or damaged file.');
  }
}

export function checksumLine(sha256, fileName) { return `${sha256}  ${fileName}\n`; }

export function writeManifest(directory, manifest) {
  const file = path.join(directory, manifest.file + '.manifest.json');
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  fs.writeFileSync(path.join(directory, manifest.file + '.sha256'), checksumLine(manifest.sha256, manifest.file));
  return file;
}

export function readManifests(directory) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory).filter(name => name.endsWith('.manifest.json'))
    .map(name => JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8')))
    .sort((a, b) => a.createdUtc.localeCompare(b.createdUtc));
}

/** Worst-case data loss if the system failed now: time since the newest verified backup. */
export function rpoHours(lastBackupUtc, now = new Date()) {
  return lastBackupUtc ? (now.getTime() - new Date(lastBackupUtc).getTime()) / 3_600_000 : Infinity;
}

/** Removes backups (and their manifests) older than keepDays; never removes the newest one. */
export function applyRetention(directory, keepDays, now = new Date()) {
  const manifests = readManifests(directory);
  const removed = [];
  for (const manifest of manifests.slice(0, -1)) {
    if (now.getTime() - new Date(manifest.createdUtc).getTime() <= keepDays * 86_400_000) continue;
    for (const suffix of ['', '.manifest.json', '.sha256']) fs.rmSync(path.join(directory, manifest.file + suffix), {force: true});
    removed.push(manifest.file);
  }
  return removed;
}

export function sameDevice(a, b) {
  try { return fs.statSync(a).dev === fs.statSync(b).dev; } catch { return false; }
}

export function rclone(argv) {
  const result = spawnSync(process.env.RCLONE_BIN || 'rclone', argv, {encoding: 'utf8', maxBuffer: 16 * 1024 * 1024});
  if (result.error) throw new Error(`rclone is not available: ${result.error.code || result.error.message}`);
  if (result.status !== 0) throw new Error(`rclone ${argv[0]} failed: ${redact(result.stderr)}`);
  return result.stdout.trim();
}

export function appendLog(file, entry) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.appendFileSync(file, JSON.stringify({time: new Date().toISOString(), ...entry}) + '\n');
}
