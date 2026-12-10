import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {erpAbilities} from '../src/app/erpAccess.js';
import {roles} from '../src/app/access.js';

// V11 (F-017): кнопки действий повторяют серверные группы ролей DistributionApi.cs.
test('ERP abilities follow the server role groups', () => {
  assert.deepEqual(erpAbilities(['storekeeper']), {manage: false, sales: false, warehouse: true, logistics: false, marketing: false});
  assert.deepEqual(erpAbilities(['sales_rep']), {manage: false, sales: true, warehouse: false, logistics: false, marketing: false});
  assert.deepEqual(erpAbilities(['logistician']), {manage: false, sales: false, warehouse: false, logistics: true, marketing: false});
  assert.deepEqual(erpAbilities(['marketer']), {manage: false, sales: false, warehouse: false, logistics: false, marketing: true});
  assert.ok(Object.values(erpAbilities(['manager'])).every(Boolean));
  assert.ok(Object.values(erpAbilities(['auditor', 'accountant', 'cashier'])).every(value => value === false), 'read-only roles get no ERP buttons');
});

test('every one of the nine roles has a start dashboard and paged lists render a pager', async () => {
  const server = await createServer({configFile: false, server: {middlewareMode: true}, optimizeDeps: {noDiscovery: true}});
  try {
    const {roleTiles} = await server.ssrLoadModule('/src/components/RoleDashboard.jsx');
    assert.deepEqual(roles.filter(role => !roleTiles[role]?.length), []);
    const {DataView} = await server.ssrLoadModule('/src/components/DataView.jsx');
    const paged = {page: 2, pageSize: 50, total: 120, query: '', setQuery() {}, sort: 'name_asc', setSort() {}, setPage() {}};
    const html = renderToStaticMarkup(React.createElement(DataView, {
      state: {status: 'success', data: [{id: 1, name: 'Alpha'}]}, onRetry() {}, title: 'Names', paged,
      sortOptions: [['name_asc', 'A–Z'], ['name_desc', 'Z–A']], columns: [{key: 'name', label: 'Name'}]
    }));
    assert.match(html, /aria-label="Страницы списка"/);
    assert.match(html, /Страница 2 из 3/);
    assert.match(html, /aria-label="Предыдущая страница"/);
    assert.match(html, /<th scope="col"/);
    assert.match(html, /<option value="name_desc">Z–A<\/option>/);
  } finally { await server.close(); }
});
