import React from 'react';
import {ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend} from 'recharts';
import {Module, Panel, Resource, KpiGrid, KpiCard, DataTable, Status} from '../../components/kit.jsx';
import {Empty} from '../../components/ui.jsx';
import {money, dateText} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const bucketNames = {current: t('Не просрочено'), '1-30': t('1–30 дней'), '31-60': t('31–60 дней'), '61-90': t('61–90 дней'), '90+': t('Более 90 дней')};
const tooltipStyle = {background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: 10};
const axis = {fontSize: 12, fill: 'var(--muted)'};

function Aging({title, buckets, currency}) {
  const rows = buckets.map(b => ({name: bucketNames[b.bucket] || b.bucket, amount: Number(b.amount), label: b.amount, count: b.count}));
  return <Panel title={title} note={currency}>
    {rows.some(r => r.amount) ? <>
      <div className="fz-chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width: 320, height: 260}}>
        <BarChart data={rows}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="name" tick={axis}/><YAxis tick={axis} width={70}/>
          <Tooltip contentStyle={tooltipStyle} formatter={(_, __, item) => [money(item.payload.label), t('Сумма')]}/><Bar dataKey="amount" fill="var(--chart-2)" radius={[6, 6, 0, 0]}/></BarChart>
      </ResponsiveContainer></div>
      <ul className="tw:sr-only">{rows.map(r => <li key={r.name}>{r.name}: {money(r.label)} {currency}</li>)}</ul>
    </> : <Empty text={t('Открытой задолженности нет.')}/>}
  </Panel>;
}

export default function FinanceCenter({go, canOpen}) {
  return <Module>
    <Resource source="/command-center/finance">{data => {
      const forecast = data.forecast.map(f => ({date: dateText(f.date).slice(0, 5), inflow: Number(f.inflow), outflow: Number(f.outflow), raw: f}));
      return <>
        <p className="muted">{t('Период:')} {dateText(data.from)} — {dateText(data.to)}</p>
        <KpiGrid label={t('Деньги по валютам')}>
          {data.money.flatMap(row => [
            <KpiCard key={row.currency + 'cash'} label={t('Деньги в кассах') + ' · ' + row.currency} value={money(row.cash)} onClick={canOpen('cashboxes') ? () => go('cashboxes') : undefined}/>,
            <KpiCard key={row.currency + 'bank'} label={t('Деньги в банках') + ' · ' + row.currency} value={money(row.bank)} onClick={canOpen('banks') ? () => go('banks') : undefined}/>,
          ])}
        </KpiGrid>
        <div className="fz-columns">
          <Aging title={t('Дебиторская задолженность по срокам')} buckets={data.receivableAging} currency={data.currency}/>
          <Aging title={t('Кредиторская задолженность по срокам')} buckets={data.payableAging} currency={data.currency}/>
        </div>
        <Panel title={t('Прогноз движения денег')} note={t('По срокам открытых обязательств, без предположений.')}>
          {forecast.length ? <>
            <div className="fz-chart" aria-hidden="true"><ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width: 320, height: 260}}>
              {forecast.length < 3
                ? <BarChart data={forecast}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="date" tick={axis}/><YAxis tick={axis} width={70}/>
                <Tooltip contentStyle={tooltipStyle}/><Legend/>
                <Bar dataKey="inflow" name={t('Ожидаемые поступления')} fill="var(--income)" maxBarSize={40} radius={[6, 6, 0, 0]}/>
                <Bar dataKey="outflow" name={t('Ожидаемые выплаты')} fill="var(--expense)" maxBarSize={40} radius={[6, 6, 0, 0]}/></BarChart>
                : <LineChart data={forecast}><CartesianGrid vertical={false} stroke="var(--border)"/><XAxis dataKey="date" tick={axis}/><YAxis tick={axis} width={70}/>
                <Tooltip contentStyle={tooltipStyle}/><Legend/>
                <Line type="monotone" dataKey="inflow" name={t('Ожидаемые поступления')} stroke="var(--income)" strokeWidth={2}/>
                <Line type="monotone" dataKey="outflow" name={t('Ожидаемые выплаты')} stroke="var(--expense)" strokeWidth={2} strokeDasharray="5 4"/></LineChart>}
            </ResponsiveContainer></div>
            <ul className="tw:sr-only">{forecast.map(f => <li key={f.raw.date}>{dateText(f.raw.date)}: +{money(f.raw.inflow)} −{money(f.raw.outflow)}</li>)}</ul>
          </> : <Empty text={t('Запланированных платежей нет.')}/>}
        </Panel>
        <Panel title={t('Бюджет и факт')} note={data.currency}>
          <DataTable caption={t('Бюджет и факт')} rows={data.variance} rowKey={(r, i) => i} empty={t('Бюджеты на период не заданы.')} columns={[
            {key: 'branch', title: t('Филиал'), render: r => r.branch || t('Вся компания')},
            {key: 'category', title: t('Статья')},
            {key: 'budget', title: t('Бюджет'), numeric: true, render: r => money(r.budget)},
            {key: 'actual', title: t('Факт'), numeric: true, render: r => money(r.actual)},
            {key: 'execution', title: t('Исполнение'), numeric: true, render: r => Number(r.budget) > 0 ? <span className={Number(r.actual) > Number(r.budget) ? 'fz-over' : undefined}>{Math.round(Number(r.actual) / Number(r.budget) * 100)}%</span> : '—'},
            {key: 'remaining', title: t('Остаток'), numeric: true, render: r => <span className={Number(r.remaining) < 0 ? 'fz-over' : undefined}>{money(r.remaining)}</span>},
          ]}/>
        </Panel>
        <Panel title={t('Платежи в работе')} actions={canOpen('banks') && <button type="button" className="text-btn" onClick={() => go('banks')}>{t('Открыть банковские счета')}</button>}>
          <DataTable caption={t('Платежи в работе')} rows={data.paymentQueue} empty={t('Платежей в очереди нет.')} columns={[
            {key: 'number', title: t('Номер')},
            {key: 'date', title: t('Дата'), render: r => dateText(r.date)},
            {key: 'description', title: t('Назначение')},
            {key: 'amount', title: t('Сумма'), numeric: true, render: r => `${money(r.amount)} ${r.currency}`},
            {key: 'status', title: t('Статус'), render: r => <Status status={r.status}/>},
          ]}/>
        </Panel>
      </>;
    }}</Resource>
  </Module>;
}
