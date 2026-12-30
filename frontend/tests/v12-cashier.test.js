import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

async function load(run) {
  const server = await createServer({configFile: false, server: {middlewareMode: true}, optimizeDeps: {noDiscovery: true}});
  try {await run(path => server.ssrLoadModule(path));} finally {await server.close();}
}
const noop = () => {};
const boxes = [{id: 1, name: 'Основная касса', active: true, balanceLimit: 1000}];
const categories = [{id: 1, name: 'Выручка', type: 'income', active: true}, {id: 2, name: 'Старая', type: 'income', active: false}];
const user = {id: 'u1', roles: ['cashier']};

test('new operation offers posting first and a secondary draft, amount before the other fields', () => load(async use => {
  const {OperationDialog} = await use('/src/components/OperationDialog.jsx');
  const props = {boxes, currency: 'TJS', user, onClose: noop, onSave: noop, onModal: noop, onDownload: noop};
  const html = renderToStaticMarkup(React.createElement(OperationDialog, {...props, modal: {kind: 'operation', type: 'income', categories, parties: []}}));
  assert.match(html, /value="post"[^>]*>Провести</);
  assert.match(html, />Сохранить черновик</);
  assert.ok(html.indexOf('value="post"') < html.indexOf('value="draft"'), 'Enter submits «Провести»');
  assert.ok(html.indexOf('name="amount"') < html.indexOf('name="categoryId"'));
  const row = {id: 5, cashboxId: 1, type: 'income', date: '2026-11-12', status: 'draft', amount: '1.00', description: 'x', authorId: 'u1', categoryId: 1};
  const edit = renderToStaticMarkup(React.createElement(OperationDialog, {...props, modal: {kind: 'operation', type: 'income', row, categories, parties: []}}));
  assert.doesNotMatch(edit, /value="post"/);
  assert.match(edit, />Сохранить</);
}));

test('balance preview, approval hint and remembered category', () => load(async use => {
  const {postingPreview, needsApproval, lastCategory, rememberCategory} = await use('/src/components/OperationDialog.jsx');
  assert.deepEqual(postingPreview(0.3, 'expense', '0.10', null), {next: '0.20', negative: false, overLimit: false});
  assert.equal(postingPreview(10, 'expense', '10.01', null).negative, true);
  assert.equal(postingPreview(999.99, 'income', '0.01', 1000).overLimit, false);
  assert.equal(postingPreview(999.99, 'income', '0.02', 1000).overLimit, true);
  assert.equal(needsApproval('expense', '500.00', 500), true);
  assert.equal(needsApproval('expense', '499.99', 500), false);
  assert.equal(needsApproval('income', '900.00', 500), false);
  assert.equal(needsApproval('expense', '900.00', null), false);
  const memory = new Map(), storage = {getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value)};
  rememberCategory('u1', 'income', 1, storage);
  assert.equal(lastCategory('u1', 'income', categories, storage), '1');
  assert.equal(lastCategory('u2', 'income', categories, storage), '');
  rememberCategory('u1', 'income', 2, storage);
  assert.equal(lastCategory('u1', 'income', categories, storage), '', 'inactive category is ignored');
  const broken = {getItem() {throw new Error('denied');}, setItem() {throw new Error('denied');}};
  assert.doesNotThrow(() => rememberCategory('u1', 'income', 1, broken));
  assert.equal(lastCategory('u1', 'income', categories, broken), '');
}));

test('cashier start screen state and missing access', () => load(async use => {
  const {CashierStart, cashierState} = await use('/src/pages/CashierStart.jsx');
  const box = boxes[0], day = '2026-12-30';
  assert.equal(cashierState(box, [], day).kind, 'closed');
  assert.equal(cashierState(box, [{status: 'open', date: day}], day).kind, 'open');
  assert.equal(cashierState(box, [{status: 'open', date: '2026-12-29'}], day).kind, 'stale');
  assert.equal(cashierState(box, [{status: 'closed', date: day}], day).kind, 'done');
  assert.equal(cashierState({...box, active: false}, [], day).kind, 'inactive');
  const html = renderToStaticMarkup(React.createElement(CashierStart, {user, boxes: [], currency: 'TJS', onBox: noop}));
  assert.match(html, /не назначена касса/);
}));

test('shift amounts allow zero and differences are exact; result offers print only when posted', () => load(async use => {
  const {balanceAmount, shiftDifference} = await use('/src/components/ShiftDialogs.jsx');
  assert.equal(balanceAmount('0'), '0.00');
  assert.equal(balanceAmount('1 000,5'), '1000.50');
  assert.throws(() => balanceAmount(''));
  assert.throws(() => balanceAmount('-1'));
  assert.equal(shiftDifference('999.50', 1000), '-0.50');
  assert.equal(shiftDifference('0.30', '0.30'), '0.00');
  const {OperationResult} = await use('/src/components/OperationResult.jsx');
  const operation = {id: 3, type: 'expense', amount: 200, documentNumber: 'РКО-MAIN-2026-000001'};
  const props = {operation, currency: 'TJS', onPrint: noop, onAnother: noop, onClose: noop};
  const posted = renderToStaticMarkup(React.createElement(OperationResult, {...props, posted: true}));
  assert.match(posted, /РКО-MAIN-2026-000001/);
  assert.match(posted, />Печать</);
  assert.match(posted, />Ещё один</);
  assert.doesNotMatch(renderToStaticMarkup(React.createElement(OperationResult, {...props, posted: false})), />Печать</);
}));

test('difference review follows the server rules and shows the three amounts', () => load(async use => {
  const {canReviewShift, shiftExpected, ReviewDifferenceDialog} = await use('/src/components/ShiftDialogs.jsx');
  const shift = {id: 7, date: '2026-12-29', differenceStatus: 'pending', closedBy: 'u1', openingBalance: 1000, closingBalance: 790, closingDifference: -10, closingNote: 'x'};
  assert.equal(canReviewShift(['accountant'], 'u2', shift), true);
  assert.equal(canReviewShift(['manager'], 'u2', shift), true);
  assert.equal(canReviewShift(['admin'], 'u2', shift), false);
  assert.equal(canReviewShift(['accountant'], 'u1', shift), false);
  assert.equal(canReviewShift(['accountant'], 'u2', {...shift, differenceStatus: 'approved'}), false);
  assert.equal(shiftExpected(shift), '800.00');
  assert.equal(shiftExpected({closingBalance: 810, closingDifference: 10}), '800.00');
  const html = renderToStaticMarkup(React.createElement(ReviewDifferenceDialog, {shift, box: boxes[0], currency: 'TJS', onClose: noop, onDone: noop}));
  assert.match(html, />Согласовать</);
  assert.match(html, />Отклонить</);
}));
