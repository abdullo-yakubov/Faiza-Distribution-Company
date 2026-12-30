import React, {useState} from 'react';
import {ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine} from 'recharts';
import {api} from '../../services/api.js';
import {money, dateText, monthStart, today} from '../../utils/format.js';
import {DataView, useResource, Tabs, Badge} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, status, emptyStep} from './shared.jsx';

function PaymentCalendar({currency, writable}) {
  const [editing, setEditing] = useState(false);
  const [state, retry] = useResource('payment-calendar', async signal =>
    (await api('/finance/planned-payments', {signal})).map(({payment, overdue}) => ({...payment, overdue})));
  const [branches] = useResource('calendar-branches', signal =>
    writable ? api('/branches?active=true', {signal}) : Promise.resolve([]));
  return <><DataView state={state} onRetry={retry} title={t('Платёжный календарь')}
    empty={writable ? emptyStep(t('Запланированных платежей пока нет.'), t('Запланировать платёж'), () => setEditing(true)) : t('Запланированных платежей пока нет.')}
    toolbar={writable && actionButton(t('Запланировать платёж'), () => setEditing(true))}
    columns={[
      {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
      {key: 'description', label: t('Назначение платежа')},
      {key: 'direction', label: t('Направление'), render: row => row.direction === 'inflow' ? t('Поступление') : t('Расход')},
      {key: 'amount', label: t('Сумма'), numeric: true, render: row => money(row.amount) + ' ' + currency},
      {key: 'status', label: t('Состояние'), render: row => row.overdue ? <Badge tone="danger">{t('Просрочен')}</Badge> : status(row.status)}
    ]}/>
    {editing && <EnterpriseAction title={t('Запланировать платёж')} path="/finance/planned-payments"
      onClose={() => setEditing(false)} onSaved={retry}
      serialize={(values, requestKey) => ({...values, branchId: Number(values.branchId), requestKey})}>
      {branches.status === 'error' && <p className="error" role="alert">{branches.error.message}</p>}
      <OptionField name="branchId" label={t('Филиал')} options={rowsOf(branches).map(row => [row.id, row.name])}/>
      <OptionField name="direction" label={t('Направление')} options={[['inflow', t('Поступление')], ['outflow', t('Расход')]]}/>
      <Field label={t('Дата')}><input name="date" type="date" required defaultValue={today()}/></Field>
      <Field label={t('Сумма')}><input name="amount" type="number" required min="0.01" step="0.01"/></Field>
      <Field label={t('Назначение платежа')}><textarea name="description" required maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}

// V10.1 (M14): сценарии финансового плана. Прогноз строится сервером на фактическом остатке (IBalanceService)
// и плановых движениях; коэффициенты сценария ничего не проводят. Цвета — фиксированный порядок --scenario-N.
const scenarioColor = index => 'var(--scenario-' + (index % 3 + 1) + ')';
const scenarioDash = ['', '6 3', '2 3'];

function ScenarioPanel({currency, writable}) {
  const [days, setDays] = useState(30);
  const [editing, setEditing] = useState(null);
  const [state, retry] = useResource('scenarios:' + days, signal => api('/finance/scenarios/compare?days=' + days, {signal}));
  const data = state.data;
  const rows = data ? data.scenarios.map((p, index) => ({...p, index, id: p.scenario.id})) : [];
  const chart = rows.length ? rows[0].days.map((day, i) => Object.fromEntries([['date', day.date], ...rows.map(p => [p.scenario.code, Number(p.days[i].balance)]), ...rows.map(p => [p.scenario.code + 'Exact', p.days[i].balance])])) : [];
  const toolbar = <div className="fz-range">
    <label><span>{t('Горизонт')}</span><select aria-label={t('Горизонт')} value={days} onChange={e => setDays(Number(e.target.value))}>{[14, 30, 60, 90].map(n => <option key={n} value={n}>{n} {t('дн.')}</option>)}</select></label>
  </div>;
  return <>
    {data && <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>{t('Прогноз остатка по сценариям')}</h2>
        <p>{t('Фактический остаток')}: {money(data.actual.total)} {currency}. {t('Сценарный прогноз, а не фактический остаток.')}</p></div></div>
      <div className="chart" role="img" aria-label={t('Прогноз остатка по сценариям')}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width: 320, height: 240}}>
          <LineChart data={chart} margin={{top: 10, right: 15, bottom: 0, left: 15}}>
            <CartesianGrid vertical={false} stroke="var(--border)"/>
            <XAxis dataKey="date" tickFormatter={d => dateText(d).slice(0, 5)} tick={{fontSize: 12, fill: 'var(--muted)'}}/>
            <YAxis tickFormatter={n => Math.abs(n) >= 1000 ? n / 1000 + ' ' + t('тыс.') : n} tick={{fontSize: 12, fill: 'var(--muted)'}}/>
            <ReferenceLine y={0} stroke="var(--danger)" strokeDasharray="4 4"/>
            <Tooltip labelFormatter={dateText} formatter={(value, name, item) => [money(item.payload[name + 'Exact']) + ' ' + currency, rows.find(p => p.scenario.code === name)?.scenario.name ?? name]}
              contentStyle={{background: 'var(--panel)', color: 'var(--text)', borderColor: 'var(--border)', borderRadius: 10}}/>
            <Legend formatter={name => <span style={{color: 'var(--text)'}}>{rows.find(p => p.scenario.code === name)?.scenario.name ?? name}</span>}/>
            {rows.map(p => <Line key={p.scenario.code} type="monotone" dataKey={p.scenario.code} stroke={scenarioColor(p.index)} strokeWidth={2} strokeDasharray={scenarioDash[p.index % 3]} dot={false} activeDot={{r: 4}} isAnimationActive={false}/>)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>}
    <DataView state={{...state, data: rows}} onRetry={retry} title={t('Сравнение сценариев')} toolbar={toolbar}
      hint={t('Коэффициенты применяются к плановым платежам и ожидаемым погашениям долгов. Проводки не создаются.')}
      empty={t('Сценарии не заданы.')}
      columns={[
        {key: 'name', label: t('Сценарий'), render: p => <strong><i className="fz-swatch" style={{background: scenarioColor(p.index)}} aria-hidden="true"/> {p.scenario.name}</strong>, search: p => p.scenario.name},
        {key: 'factors', label: t('Коэффициенты'), render: p => t('поступления') + ' ×' + p.scenario.inflowFactor + ', ' + t('расходы') + ' ×' + p.scenario.outflowFactor, search: () => ''},
        {key: 'inflow', label: t('Поступления'), numeric: true, render: p => money(p.inflow) + ' ' + currency, search: () => ''},
        {key: 'outflow', label: t('Расходы'), numeric: true, render: p => money(p.outflow) + ' ' + currency, search: () => ''},
        {key: 'closing', label: t('Остаток на конец'), numeric: true, render: p => <span className={String(p.closing).startsWith('-') ? 'fz-negative' : ''}>{money(p.closing)} {currency}</span>, search: () => ''},
        {key: 'minimum', label: t('Минимум'), numeric: true, render: p => <span className={String(p.minimum).startsWith('-') ? 'fz-negative' : ''}>{money(p.minimum)} {currency}</span>, search: () => ''},
        {key: 'gap', label: t('Кассовый разрыв'), render: p => p.firstGap ? <Badge tone="danger">{t('с')} {dateText(p.firstGap)}</Badge> : <Badge tone="ok">{t('Нет')}</Badge>, search: () => ''},
        ...(writable ? [{key: 'edit', label: t('Действия'), render: p => actionButton(t('Изменить'), () => setEditing(p.scenario)), search: () => ''}] : [])
      ]}/>
    {editing && <EnterpriseAction title={t('Коэффициенты сценария')} method="PUT" path={'/finance/scenarios/' + editing.id}
      onClose={() => setEditing(null)} onSaved={retry} serialize={values => ({...values, note: values.note || null})}>
      <Field label={t('Название')}><input name="name" required maxLength={120} defaultValue={editing.name}/></Field>
      <Field label={t('Коэффициент поступлений')}><input name="inflowFactor" type="number" required min="0" max="5" step="0.0001" defaultValue={editing.inflowFactor}/></Field>
      <Field label={t('Коэффициент расходов')}><input name="outflowFactor" type="number" required min="0" max="5" step="0.0001" defaultValue={editing.outflowFactor}/></Field>
      <Field label={t('Комментарий')}><textarea name="note" maxLength={500} defaultValue={editing.note || ''}/></Field>
    </EnterpriseAction>}
  </>;
}

export function BudgetsPage({currency = 'TJS', canManageTreasury}) {
  const [tab, setTab] = useState('budget');
  const [range, setRange] = useState({from: monthStart(), to: today()});
  const [state, retry] = useResource('plan-fact:' + range.from + ':' + range.to, signal => api('/finance/plan-fact?' + new URLSearchParams(range), {signal}));
  const toolbar = <div className="fz-range">
    <label><span>{t('С')}</span><input type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({...range, from: e.target.value})}/></label>
    <label><span>{t('По')}</span><input type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange({...range, to: e.target.value})}/></label>
  </div>;
  return <><Tabs label={t('Бюджеты')} value={tab} onChange={setTab}
    tabs={[[ 'budget', t('План и факт по статьям')], ['calendar', t('Платёжный календарь')], ['scenarios', t('Сценарии')]]}/>
    {tab === 'scenarios' ? <ScenarioPanel currency={currency} writable={canManageTreasury}/> : tab === 'calendar' ? <PaymentCalendar currency={currency} writable={canManageTreasury}/> :
    <DataView state={state} onRetry={retry} title={t('План и факт по статьям')} toolbar={toolbar}
    hint={t('Факт включает проведённые кассовые и банковские операции по категории бюджета.')}
    empty={t('Бюджеты на выбранные месяцы не заданы.')} rowKey={r => r.month + ':' + r.categoryId + ':' + (r.branchId ?? '')}
    columns={[
      {key: 'month', label: t('Месяц'), render: r => dateText(r.month).slice(3)},
      {key: 'category', label: t('Статья'), render: r => <strong>{r.category}</strong>},
      {key: 'type', label: t('Направление'), render: r => r.type === 'income' ? t('Приход') : t('Расход'), search: r => r.type === 'income' ? t('Приход') : t('Расход')},
      {key: 'plan', label: t('План'), numeric: true, render: r => money(r.plan) + ' ' + currency, search: () => ''},
      {key: 'fact', label: t('Факт'), numeric: true, render: r => money(r.fact) + ' ' + currency, search: () => ''},
      {key: 'variance', label: t('Отклонение'), numeric: true, render: r => <span className={String(r.variance).startsWith('-') ? 'fz-negative' : 'fz-positive'}>{money(r.variance)}</span>, search: () => ''},
      {key: 'percent', label: t('Исполнение'), numeric: true, render: r => r.percent == null ? '—' : <span className="fz-meter"><i style={{width: Math.min(100, Number(r.percent)) + '%'}}/>{String(r.percent).replace('.', ',')}%</span>, search: () => ''}
    ]}/>}
  </>;
}
