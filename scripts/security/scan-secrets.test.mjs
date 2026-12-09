// node --test scripts/security/scan-secrets.test.mjs — synthetic values are assembled at runtime so the file itself scans clean.
import assert from 'node:assert/strict';
import test from 'node:test';
import {scanLine} from './scan-secrets.mjs';

const random = n => Array.from({length: n}, (_, i) => 'Qz7Xk2Lm9PwR4tVb'[(i * 7 + 3) % 16]).join('');
const rules = line => scanLine(line).map(f => f.rule);

test('detects provider tokens and private keys', () => {
  assert.deepEqual(rules('const t = "' + 'gh' + 'p_' + random(36) + '"'), ['github-token']);
  assert.ok(rules('-----BEGIN ' + 'RSA PRIVATE KEY-----').includes('private-key'));
  assert.ok(rules('key=' + 'AK' + 'IA' + 'ABCDEFGHIJKLMNOP').includes('aws-access-key'));
});

test('detects literal credential assignments and URL credentials', () => {
  assert.deepEqual(rules('Password=' + random(20) + ';'), ['credential-assignment']);
  assert.ok(rules('postgres://faiza:' + random(12) + '@db/faiza').includes('url-credentials'));
});

test('ignores placeholders, expressions, identifiers and paths', () => {
  for (const line of [
    'POSTGRES_PASSWORD=change_me_to_a_long_database_password',
    'password: process.env.FAIZA_PASSWORD',
    'password: crypto.randomBytes(16).toString("hex")',
    'token: tokens[role]',
    'var passwordHash = hasher.Hash(value);',
    'password: see .runtime/local.json',
    'Password=${POSTGRES_PASSWORD}',
  ]) assert.deepEqual(scanLine(line), [], line);
});

test('findings carry a fingerprint, never the value', () => {
  const value = random(24);
  const [finding] = scanLine('secret = "' + value + '"');
  assert.match(finding.fingerprint, /^[0-9a-f]{16}$/);
  assert.ok(!JSON.stringify(finding).includes(value));
});
