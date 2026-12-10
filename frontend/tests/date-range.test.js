import test from 'node:test';
import assert from 'node:assert/strict';
import {addDays, addMonths, monthGrid, weekdayIndex, isWeekend, presetRange, pickDate, moveFocus, inRange} from '../src/utils/dateRange.js';

test('month grid is Monday-first with six full weeks', () => {
  const grid = monthGrid('2026-12-09');
  assert.equal(grid.length, 6);
  assert.ok(grid.every(week => week.length === 7));
  assert.equal(grid[0][0], '2026-11-30');
  assert.equal(weekdayIndex(grid[0][0]), 0);
  assert.ok(grid.flat().includes('2026-12-31'));
});
test('weekends and month arithmetic', () => {
  assert.equal(isWeekend('2026-12-05'), true);
  assert.equal(isWeekend('2026-12-07'), false);
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
test('presets end on the given day', () => {
  assert.deepEqual(presetRange('today', '2026-12-09'), {from: '2026-12-09', to: '2026-12-09'});
  assert.deepEqual(presetRange('week', '2026-12-09'), {from: '2026-12-03', to: '2026-12-09'});
  assert.deepEqual(presetRange('month', '2026-12-09'), {from: '2026-12-01', to: '2026-12-09'});
  assert.deepEqual(presetRange('quarter', '2026-11-15'), {from: '2026-10-01', to: '2026-11-15'});
});
test('range is chosen in two clicks in any order and clamped to max', () => {
  const first = pickDate(null, '2026-12-08', null, '2026-12-09');
  assert.deepEqual(first, {anchor: '2026-12-08', range: null});
  assert.deepEqual(pickDate(first.anchor, '2026-12-02').range, {from: '2026-12-02', to: '2026-12-08'});
  assert.deepEqual(pickDate('2026-12-08', '2026-12-20', null, '2026-12-09').range, {from: '2026-12-08', to: '2026-12-09'});
  assert.equal(inRange('2026-12-05', '2026-12-02', '2026-12-08'), true);
});
test('keyboard moves', () => {
  assert.equal(moveFocus('2026-12-09', 'ArrowDown'), '2026-12-16');
  assert.equal(moveFocus('2026-12-09', 'Home'), '2026-12-07');
  assert.equal(moveFocus('2026-12-09', 'PageUp'), '2026-11-09');
  assert.equal(moveFocus('2026-12-09', 'x'), null);
});
