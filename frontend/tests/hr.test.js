import test from 'node:test';
import assert from 'node:assert/strict';
import {MASK, maskSensitive, normalizePhone, phoneValid} from '../src/utils/hr.js';

test('sensitive values stay masked until revealed', () => {
  assert.equal(maskSensitive('A 1234567', false), MASK);
  assert.equal(maskSensitive('A 1234567', true), 'A 1234567');
  assert.ok(!maskSensitive('A 1234567', false).includes('1234567'));
});

test('missing sensitive values show a dash, never a mask or the word null', () => {
  assert.equal(maskSensitive(null, true, false), '—');
  assert.equal(maskSensitive(null, false, false), '—');
  assert.equal(maskSensitive(null, true, true), '—');
  assert.equal(maskSensitive('', true, true), '—');
});

test('phones use the +992 format', () => {
  assert.equal(normalizePhone('+992 93 123-45-67'), '+992931234567');
  assert.ok(phoneValid(''));
  assert.ok(phoneValid('+992 (93) 1234567'));
  assert.ok(!phoneValid('931234567'));
});
