import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

let server, page, start;
before(async () => {
  server = await createServer({configFile: false, server: {middlewareMode: true}, optimizeDeps: {noDiscovery: true}});
  page = await server.ssrLoadModule('/src/pages/ExchangePage.jsx');
  start = await server.ssrLoadModule('/src/pages/AccountantStart.jsx');
});
after(() => server.close());
const html = (component, props) => renderToStaticMarkup(React.createElement(component, props));

test('exchange state is a word and an icon, unknown state means not configured', () => {
  for (const [state, word] of [['ok', 'Работает'], ['errors', 'Есть ошибки'], ['offline', 'Нет связи'], ['not_configured', 'Не настроен'], ['other', 'Не настроен']]) {
    const out = html(page.StateBanner, {summary: {state, lastExchangeAt: null}});
    assert.match(out, new RegExp(word));
    assert.match(out, /<svg/);
  }
});

test('the sign-in alarm disappears after a newer successful exchange', () => {
  const authFailure = {at: '2026-12-30T10:00:00Z', clientName: '1C'};
  assert.equal(page.authAlarm({authFailure, lastExchangeAt: null}), authFailure);
  assert.equal(page.authAlarm({authFailure, lastExchangeAt: '2026-12-30T09:00:00Z'}), authFailure);
  assert.equal(page.authAlarm({authFailure, lastExchangeAt: '2026-12-30T11:00:00Z'}), null);
  assert.equal(page.authAlarm({authFailure: null}), null);
  assert.match(html(page.AuthAlarm, {failure: authFailure}), /role="alert"/);
});

test('filters go to the query only when set', () => {
  assert.equal(page.exchangeQuery({system: '', day: '', cashboxId: '', status: ''}), '');
  assert.equal(page.exchangeQuery({day: '2026-12-30', cashboxId: '7', status: 'rejected'}, 2), 'day=2026-12-30&cashboxId=7&status=rejected&page=2&pageSize=15');
});

test('rejected documents come first with the reason and the currency', () => {
  const item = (eventId, status, extra) => ({eventId, status, documentNumber: eventId, type: 'income', date: '2026-12-30', amount: '100.10', cashboxName: 'A', ...extra});
  const items = [item('first', 'accepted', {externalNumber: '42'}), item('second', 'rejected', {error: 'Нет договора'})];
  assert.deepEqual(page.rejectedFirst(items).map(x => x.eventId), ['second', 'first']);
  assert.equal(items[0].eventId, 'first');
  const out = html(page.DocumentsTable, {items, currency: 'TJS', empty: 'x'});
  assert.match(out, /Нет договора/);
  assert.match(out, /100,10 TJS/);
  assert.equal(page.documentKind({eventType: 'payment.reversed', type: 'income'}), 'Сторно');
  assert.match(page.emptyText({status: ''}), /Проведите/);
});

test('only pending shift differences are listed, newest first, with a sign', () => {
  const shifts = [{id: 1, date: '2026-12-01', differenceStatus: 'pending'}, {id: 2, date: '2026-12-02', differenceStatus: 'approved'}, {id: 3, date: '2026-12-03', differenceStatus: 'pending'}];
  assert.deepEqual(start.pendingDifferences(shifts).map(x => x.id), [3, 1]);
  assert.equal(start.signedMoney('5.00'), '+5,00');
  assert.equal(start.signedMoney('-5.00'), '-5,00');
});

test('one primary action, and a failed block does not take it', () => {
  const ok = count => ({status: 'success', data: {count}});
  assert.equal(start.primaryBlock({approvals: {status: 'error'}, differences: ok(0), exchange: ok(2)}), 'exchange');
  assert.equal(start.primaryBlock({approvals: ok(1), differences: ok(1), exchange: ok(1)}), 'approvals');
  assert.equal(start.primaryBlock({approvals: ok(0), differences: ok(0), exchange: ok(0)}), null);
});

test('approvals block counts documents and transfers', async () => {
  const data = await start.loadApprovals(async path => path.startsWith('/transfers')
    ? {total: 2, items: [{transfer: {id: 1, number: 'T-1', date: '2026-12-30', amount: '1.00'}}]}
    : {total: 0, items: []});
  assert.equal(data.count, 2);
  assert.equal(data.page, 'transfers');
});

test('a broken connection is urgent even without rejected documents', async () => {
  const data = await start.loadExchange(async path => path === '/exchange/summary' ? {state: 'offline', rejected: 0} : {items: []});
  assert.equal(data.urgent, true);
  assert.ok(data.notice);
});

test('accountant start asks the server only for pending differences', async () => {
  const paths = [];
  await start.loadDifferences(async path => {paths.push(path); return [];}, [{id: 7, name: 'Касса'}]);
  assert.deepEqual(paths, ['/shifts?differenceStatus=pending&cashboxId=7']);
});

test('every page of the menu is accepted by the activity counter on the server', async () => {
  const {pages} = await server.ssrLoadModule('/src/utils/route.js');
  const source = fs.readFileSync(new URL('../../backend/src/FaizaDistribution.Api/Controllers/EmployeeActivityEndpoints.cs', import.meta.url), 'utf8');
  const known = source.split('ActivityModules')[1].split('};')[0].match(/"[a-z]+"/g).map(x => x.slice(1, -1));
  assert.deepEqual(pages.filter(page => !known.includes(page)), []);
});

test('a dialog that failed to load leaves the page usable', async () => {
  const {ModalFailed} = await server.ssrLoadModule('/src/app/ModalHost.jsx');
  const out = html(ModalFailed, {onClose: () => {}});
  assert.match(out, /role="alert"/);
  assert.match(out, /Обновить страницу/);
});
