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
