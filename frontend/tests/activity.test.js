import test from 'node:test';
import assert from 'node:assert/strict';
import {activityIntensity, ACTIVITY_COLUMN_PX} from '../src/utils/activity.js';

test('empty day has no intensity', () => {
  assert.equal(activityIntensity({completed: 0, activeSeconds: 0}), 0);
});

test('active time without completed operations shows the lightest level', () => {
  assert.equal(activityIntensity({completed: 0, activeSeconds: 120}), 1);
});

test('completed operations raise intensity logarithmically and cap at 4', () => {
  assert.equal(activityIntensity({completed: 1, activeSeconds: 0}), 1);
  assert.equal(activityIntensity({completed: 2, activeSeconds: 0}), 2);
  assert.equal(activityIntensity({completed: 4, activeSeconds: 0}), 3);
  assert.equal(activityIntensity({completed: 100, activeSeconds: 0}), 4);
});

test('completed operations outrank active time in the color level', () => {
  assert.equal(activityIntensity({completed: 1, activeSeconds: 3600}), 1);
  assert.equal(activityIntensity({completed: 8, activeSeconds: 0}), 4);
});

test('week column width matches the calendar cell and gap', () => {
  assert.equal(ACTIVITY_COLUMN_PX, 13 + 4);
});

import {activityInsights, formatDuration, leadingBlanks, monthColumns} from '../src/utils/activity.js';

const day = (iso, completed = 0, actions = completed, activeSeconds = 0) => ({day: iso, completed, actions, activeSeconds});

const ru = {hours: 'ч', minutes: 'мин'};
test('duration is readable in hours and minutes', () => {
  assert.equal(formatDuration(0, ru), '0 мин');
  assert.equal(formatDuration(45 * 60, ru), '45 мин');
  assert.equal(formatDuration(65 * 60, ru), '1 ч 05 мин');
  assert.equal(formatDuration(3600, {hours: 'h', minutes: 'min'}), '1 h 00 min');
});

test('weeks start on Monday and months map to their first week column', () => {
  assert.equal(leadingBlanks('2026-01-01'), 3); // четверг
  const days = Array.from({length: 365}, (_, i) => day(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10)));
  const columns = monthColumns(days);
  assert.equal(columns.length, 12);
  assert.deepEqual(columns[0], {month: 0, column: 0});
  assert.deepEqual(columns[1], {month: 1, column: Math.floor((3 + 31) / 7)});
});

test('streaks count consecutive active days and tolerate an empty today', () => {
  const days = [day('2026-03-01', 1), day('2026-03-02', 0, 2), day('2026-03-03'), day('2026-03-04', 0, 0, 60), day('2026-03-05', 3), day('2026-03-06'), day('2026-03-07', 9)];
  const insights = activityInsights(days, '2026-03-06');
  assert.equal(insights.longestStreak, 2);
  assert.equal(insights.currentStreak, 2, 'today has no activity yet, so the streak ending yesterday is kept');
  assert.equal(insights.bestDay.day, '2026-03-05', 'future days are ignored');
  assert.equal(insights.averageSeconds, 15);
  assert.equal(activityInsights(days, '2026-03-07').currentStreak, 1, 'the missed day before today restarts the streak');
});

test('weekday distribution starts on Monday', () => {
  const insights = activityInsights([day('2026-03-02', 2, 5), day('2026-03-08', 1, 1)], '2026-03-31');
  assert.equal(insights.weekdays[0].actions, 5);
  assert.equal(insights.weekdays[6].completed, 1);
});

test('empty year has no best day', () => {
  const insights = activityInsights([day('2026-01-01')], '2026-01-01');
  assert.equal(insights.bestDay, null);
  assert.equal(insights.currentStreak, 0);
});
