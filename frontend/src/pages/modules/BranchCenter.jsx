import React from 'react';
import {Module, Panel, Resource, KpiGrid, KpiCard, DataTable, Status} from '../../components/kit.jsx';
import {Empty} from '../../components/ui.jsx';
import {money, dateText, sumAmounts} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const count = (items, key) => items.reduce((sum, b) => sum + (Number(b[key]) || 0), 0);

function Overview({data, go, canOpen}) {
  const items = data.items;
  const totalSales = sumAmounts(items.map(b => b.sales));
  const total = Number(totalSales);
  // Доля — только для наглядности сравнения; суммы остаются строками из API.
  const share = b => total > 0 ? Math.round(Number(b.sales) / total * 100) : 0;
  const leader = items.reduce((best, b) => !best || Number(b.sales) > Number(best.sales) ? b : best, null);
  const rows = [...items].sort((a, b) => Number(b.sales) - Number(a.sales));
  return <>
    <KpiGrid label={t('Итоги по филиалам')}>
      <KpiCard label={t('Всего филиалов')} value={items.length} hint={`${items.filter(b => b.active).length} ${t('действующих')}`}/>
      <KpiCard label={t('Продажи за период')} value={`${money(totalSales)} ${data.currency}`} hint={leader && total > 0 ? `${t('Лидер:')} ${leader.name}` : undefined} tone="success"/>
      <KpiCard label={t('Заказы в работе')} value={count(items, 'openOrders')}/>
      <KpiCard label={t('Незавершённые рейсы')} value={count(items, 'activeTrips')} tone={count(items, 'activeTrips') ? 'warning' : undefined}/>
    </KpiGrid>
    <Panel title={t('Сравнение филиалов')} note={`${t('Период:')} ${dateText(data.from)} — ${dateText(data.to)}`}
      actions={canOpen('branches') && <button type="button" className="button secondary" onClick={() => go('branches')}>{t('Справочник филиалов')}</button>}>
      <DataTable caption={t('Сравнение филиалов')} rows={rows} columns={[
        {key: 'name', title: t('Филиал'), render: b => <span className="fz-name-cell"><strong>{b.name}</strong><small>{b.city || '—'}</small></span>},
        {key: 'status', title: t('Статус'), render: b => <Status status={b.active ? 'active' : 'inactive'}/>},
        {key: 'sales', title: t('Продажи'), numeric: true, render: b => <span className="fz-nowrap">{money(b.sales)} {data.currency}</span>},
        {key: 'share', title: t('Доля продаж'), render: b => <div className="fz-share">
          <div className="fz-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share(b)} aria-label={b.name}><i style={{width: share(b) + '%'}}/></div>
          <small>{share(b)}%</small>
        </div>},
        {key: 'cashboxes', title: t('Кассы'), numeric: true},
        {key: 'warehouses', title: t('Склады'), numeric: true},
        {key: 'staff', title: t('Сотрудники'), numeric: true},
        {key: 'openOrders', title: t('Заказы в работе'), numeric: true},
        {key: 'activeTrips', title: t('Незавершённые рейсы'), numeric: true},
      ]}/>
    </Panel>
  </>;
}

export default function BranchCenter({go, canOpen}) {
  return <Module>
    <Resource source="/command-center/branches">{data => data.items.length
      ? <Overview data={data} go={go} canOpen={canOpen}/>
      : <Empty text={t('Вам не назначен ни один филиал.')}/>}</Resource>
  </Module>;
}
