import React from 'react';
import {ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid} from 'recharts';
import {Module, Panel, Resource, KpiGrid, KpiCard, DataTable, Status} from '../../components/kit.jsx';
import {Empty} from '../../components/ui.jsx';
import {money, dateText} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const alertText = {
  overdue_receivables: t('Есть просроченная дебиторская задолженность'),
  overdue_objectives: t('Есть цели с истёкшим сроком'),
  negative_balance: t('Есть отрицательный остаток денег'),
};
const tooltipStyle = {background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10};

export default function Executive({go, canOpen}) {
  const open = page => canOpen(page) ? () => go(page) : undefined;
  return <Module>
    <Resource source="/command-center/executive">{data => {
      const pending = Object.values(data.pendingApprovals).reduce((a, b) => a + b, 0);
      const chart = data.branches.map(b => ({name: b.name, sales: Number(b.sales), label: b.sales}));
      return <>
        <p className="muted">{t('Период:')} {dateText(data.from)} — {dateText(data.to)}</p>
        {data.alerts.map(a => <div key={a.code} className={'fz-notice' + (a.code === 'negative_balance' ? ' fz-notice-danger' : '')} role="status">
          <span>{alertText[a.code] || a.code}{a.amount != null && Number(a.amount) !== 0 && <>: <strong>{money(a.amount)} {data.currency}</strong></>}{a.count ? <>: <strong>{a.count}</strong></> : null}</span>
        </div>)}
        <KpiGrid label={t('Деньги по валютам')}>
          {data.money.flatMap(row => [
            <KpiCard key={row.currency + 'cash'} label={t('Деньги в кассах') + ' · ' + row.currency} value={money(row.cash)}/>,
            <KpiCard key={row.currency + 'bank'} label={t('Деньги в банках') + ' · ' + row.currency} value={money(row.bank)}/>,
            <KpiCard key={row.currency + 'in'} label={t('Поступления') + ' · ' + row.currency} value={money(row.income)} tone="success"/>,
            <KpiCard key={row.currency + 'out'} label={t('Выплаты') + ' · ' + row.currency} value={money(row.expense)}/>,
          ])}
        </KpiGrid>
        <KpiGrid label={t('Ключевые показатели')}>
          <KpiCard label={t('Выручка') + ' · ' + data.currency} value={money(data.revenue)}/>
          <KpiCard label={t('Валовая прибыль')} value="—" hint={t('Не рассчитывается: в системе нет себестоимости продаж.')}/>
          <KpiCard label={t('Нам должны') + ' · ' + data.currency} value={money(data.receivable)}/>
          <KpiCard label={t('Мы должны') + ' · ' + data.currency} value={money(data.payable)}/>
          <KpiCard label={t('Просроченный долг клиентов') + ' · ' + data.currency} value={money(data.overdueReceivable)} tone={Number(data.overdueReceivable) > 0 ? 'danger' : undefined}/>
          <KpiCard label={t('Ожидают согласования')} value={pending} tone={pending ? 'warning' : undefined} onClick={open('approvalcenter')}/>
        </KpiGrid>
        <div className="fz-columns">
          <Panel title={t('Продажи по филиалам')} note={data.currency}>
            {chart.some(b => b.sales) ? <>
              <div className="fz-chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width: 320, height: 260}}>
                <BarChart data={chart}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="name" tick={{fontSize: 12, fill: 'var(--muted)'}}/><YAxis tick={{fontSize: 12, fill: 'var(--muted)'}} width={70}/>
                  <Tooltip contentStyle={tooltipStyle} formatter={(_, __, item) => [money(item.payload.label), t('Продажи')]}/><Bar dataKey="sales" fill="var(--chart-1)" radius={[6, 6, 0, 0]}/></BarChart>
              </ResponsiveContainer></div>
              <ul className="tw:sr-only">{chart.map(b => <li key={b.name}>{b.name}: {money(b.label)} {data.currency}</li>)}</ul>
            </> : <Empty text={t('Продаж за период нет.')}/>}
          </Panel>
          <Panel title={t('Цели компании')} actions={canOpen('strategy') && <button type="button" className="text-btn" onClick={() => go('strategy')}>{t('Все цели')}</button>}>
            <DataTable caption={t('Цели компании')} rows={data.objectives} empty={t('Цели ещё не заданы.')} columns={[
              {key: 'title', title: t('Цель')},
              {key: 'current', title: t('Факт / план'), numeric: true, render: o => `${money(o.current)} / ${money(o.target)} ${o.unit}`},
              {key: 'dueDate', title: t('Срок'), render: o => dateText(o.dueDate)},
              {key: 'status', title: t('Статус'), render: o => <Status status={o.status}/>},
            ]}/>
          </Panel>
        </div>
      </>;
    }}</Resource>
  </Module>;
}
