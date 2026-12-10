// Unit tests for the 3-2-1 backup helpers (no database, no network): node --test scripts/backup/lib.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  parseConnection, redact, sha256File, encryptFile, decryptFile, isEncrypted, writeManifest, readManifests,
  rpoHours, applyRetention, readKey,
} from './lib.mjs';

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'faiza-backup-test-'));

test('parseConnection reads Npgsql fields case-insensitively', () => {
  const c = parseConnection('Host=db;Port=5433;Database=faiza_x;Username=u;Password=p=q');
  assert.deepEqual(c, {host: 'db', port: '5433', database: 'faiza_x', username: 'u', password: 'p=q'});
});

test('redact hides passwords, tokens and URL credentials', () => {
  const text = redact('Password=abc;token: xyz postgres://user:secret@host/db');
  assert.ok(!/abc|xyz|secret@/.test(text), text);
});

test('encryption round-trip keeps the bytes; a wrong key or tampering is rejected', async () => {
  const dir = temp();
  try {
    const plain = path.join(dir, 'a.dump'), enc = path.join(dir, 'a.enc'), out = path.join(dir, 'b.dump');
    fs.writeFileSync(plain, crypto.randomBytes(100_000));
    const key = crypto.randomBytes(32);
    await encryptFile(plain, enc, key);
    assert.ok(isEncrypted(enc));
    await decryptFile(enc, out, key);
    assert.equal(await sha256File(out), await sha256File(plain));
    await assert.rejects(decryptFile(enc, path.join(dir, 'c.dump'), crypto.randomBytes(32)));
    const bytes = fs.readFileSync(enc); bytes[40] ^= 1; fs.writeFileSync(enc, bytes);
    await assert.rejects(decryptFile(enc, path.join(dir, 'd.dump'), key));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('readKey accepts 32-byte hex or base64 keys only', () => {
  const dir = temp();
  try {
    const file = path.join(dir, 'key');
    fs.writeFileSync(file, crypto.randomBytes(32).toString('base64'));
    assert.equal(readKey(file).length, 32);
    fs.writeFileSync(file, 'short');
    assert.throws(() => readKey(file));
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});

test('manifests, retention and RPO', () => {
  const dir = temp();
  try {
    const now = new Date('2026-12-09T12:00:00Z');
    for (const [name, created] of [['old.dump', '2026-11-01T00:00:00Z'], ['new.dump', '2026-12-09T00:00:00Z']]) {
      fs.writeFileSync(path.join(dir, name), 'x');
      writeManifest(dir, {file: name, sha256: 'h', createdUtc: created});
    }
    assert.equal(fs.readFileSync(path.join(dir, 'new.dump.sha256'), 'utf8'), 'h  new.dump\n');
    assert.deepEqual(applyRetention(dir, 14, now), ['old.dump']);
    assert.deepEqual(readManifests(dir).map(m => m.file), ['new.dump']);
    assert.deepEqual(applyRetention(dir, 0, now), [], 'the newest backup is never removed');
    assert.equal(rpoHours('2026-12-09T00:00:00Z', now), 12);
    assert.equal(rpoHours(null, now), Infinity);
  } finally { fs.rmSync(dir, {recursive: true, force: true}); }
});
