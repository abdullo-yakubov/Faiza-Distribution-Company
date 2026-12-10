import test from 'node:test';
import assert from 'node:assert/strict';
import {inQuietHours, parseClock, normalizeSettings, unreadItems, pruneRead, groupBySeverity, newUrgent, shouldPlaySound, loadJson, saveJson} from '../src/utils/notifications.js';

const at = (h, m = 0) => new Date(2026, 5, 10, h, m);
const item = (id, severity = 'warning') => ({id, severity, kind: 'x'});

test('quiet hours work across midnight and equal bounds mean none', () => {
  assert.equal(inQuietHours('22:00', '07:00', at(23)), true);
  assert.equal(inQuietHours('22:00', '07:00', at(3)), true);
  assert.equal(inQuietHours('22:00', '07:00', at(7)), false);
  assert.equal(inQuietHours('22:00', '07:00', at(12)), false);
  assert.equal(inQuietHours('13:00', '14:00', at(13, 30)), true);
  assert.equal(inQuietHours('10:00', '10:00', at(10)), false);
  assert.equal(inQuietHours('bad', '07:00', at(3)), false);
});

test('clock parsing rejects invalid values and settings fall back to defaults', () => {
  assert.equal(parseClock('24:00', null), null);
  assert.equal(parseClock('07:05', null), 425);
  assert.deepEqual(normalizeSettings({from: 'x'}), {sound: true, quiet: false, from: '22:00', to: '07:00'});
  assert.equal(normalizeSettings({sound: false}).sound, false);
});

test('sound respects the switch and quiet hours', () => {
  assert.equal(shouldPlaySound({sound: false, quiet: false, from: '22:00', to: '07:00'}, at(12)), false);
  assert.equal(shouldPlaySound({sound: true, quiet: true, from: '22:00', to: '07:00'}, at(23)), false);
  assert.equal(shouldPlaySound({sound: true, quiet: true, from: '22:00', to: '07:00'}, at(12)), true);
  assert.equal(shouldPlaySound({sound: true, quiet: false, from: '22:00', to: '07:00'}, at(23)), true);
});

test('unread, pruning and grouping by severity', () => {
  const items = [item('a', 'info'), item('b', 'urgent'), item('c')];
  assert.deepEqual(unreadItems(items, ['c']).map(x => x.id), ['a', 'b']);
  assert.deepEqual(pruneRead(['c', 'gone'], items), ['c']);
  assert.deepEqual(groupBySeverity(items).map(g => g.severity), ['urgent', 'warning', 'info']);
});

test('only new unread urgent items are announced, never on the first load', () => {
  const items = [item('a', 'urgent'), item('b', 'urgent'), item('c', 'warning')];
  assert.deepEqual(newUrgent(null, items), []);
  assert.deepEqual(newUrgent(new Set(['a']), items).map(x => x.id), ['b']);
  assert.deepEqual(newUrgent(new Set(['a']), items, ['b']), []);
  assert.deepEqual(newUrgent(new Set(['a', 'b']), [...items, item('d', 'warning')]), []);
});

test('storage failures never throw', () => {
  const broken = {getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }};
  assert.deepEqual(loadJson(broken, 'k', []), []);
  assert.doesNotThrow(() => saveJson(broken, 'k', [1]));
  assert.deepEqual(loadJson(null, 'k', 5), 5);
});
