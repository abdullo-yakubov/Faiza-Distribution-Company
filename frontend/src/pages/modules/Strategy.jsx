import React, {useState} from 'react';
import {Module, Panel, Resource, DataTable, Status, FormDialog, KpiGrid, KpiCard} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {Field} from '../../components/ui.jsx';
import {StatusBadge} from '../../components/StatusBadge.jsx';
import {api} from '../../services/api.js';
import {money, dateText, today, normalizeAmount} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const levels = {company: t('Компания'), department: t('Подразделение')};
const decimal = value => String(value).trim() === '0' ? '0' : normalizeAmount(value);

function CreateDialog({onClose, onDone}) {
  const [form, setForm] = useState({title: '', level: 'company', departmentId: '', ownerUserId: '', unit: '', target: '', dueDate: today()});
  const set = key => value => setForm(f => ({...f, [key]: value}));
  return <Resource source={{org: '/organization/structure', options: '/delegations/options'}}>{({org, options}) =>
    <FormDialog title={t('Новая цель')} onClose={onClose} onSubmit={async () => {
      await api('/strategy/objectives', {method: 'POST', body: {
        ...form, departmentId: form.level === 'department' ? Number(form.departmentId) : null, target: decimal(form.target),
      }});
      onDone();
    }}>
      <Field label={t('Название')}><input required minLength={3} maxLength={200} value={form.title} onChange={e => set('title')(e.target.value)}/></Field>
      <Select label={t('Уровень')} value={form.level} onChange={set('level')} placeholder="" options={Object.entries(levels)}/>
      {form.level === 'department' && <Select label={t('Подразделение')} value={form.departmentId} onChange={set('departmentId')} options={org.departments.filter(d => d.active).map(d => [d.id, d.name])}/>}
      <Select label={t('Ответственный')} value={form.ownerUserId} onChange={set('ownerUserId')} options={options.people.map(p => [p.id, p.fullName])}/>
      <Field label={t('Единица измерения')}><input required maxLength={20} value={form.unit} onChange={e => set('unit')(e.target.value)}/></Field>
      <Field label={t('Плановое значение')}><input required inputMode="decimal" value={form.target} onChange={e => set('target')(e.target.value)}/></Field>
      <Field label={t('Срок')}><input required type="date" value={form.dueDate} onChange={e => set('dueDate')(e.target.value)}/></Field>
    </FormDialog>}
  </Resource>;
}

function ProgressDialog({objective, onClose, onDone}) {
  const [current, setCurrent] = useState(String(objective.current));
  const [status, setStatus] = useState(objective.status);
  return <FormDialog title={t('Обновить результат')} onClose={onClose} onSubmit={async () => {
    await api(`/strategy/objectives/${objective.id}/progress`, {method: 'POST', body: {current: decimal(current), status}});
    onDone();
  }}>
    <p>{objective.title}</p>
    <Field label={t('Фактическое значение') + ', ' + objective.unit}><input required inputMode="decimal" value={current} onChange={e => setCurrent(e.target.value)}/></Field>
    <Select label={t('Статус')} value={status} onChange={setStatus} placeholder="" options={[['active', t('В работе')], ['achieved', t('Достигнута')], ['cancelled', t('Отменена')]]}/>
  </FormDialog>;
}

const clampPercent = value => Math.min(100, Math.max(0, Math.round(Number(value) || 0)));

// Сводка считается по уже полученному списку: среднее выполнение — только по целям в работе, отменённые не учитываются.
function Summary({items}) {
  const active = items.filter(o => o.status === 'active');
  const achieved = items.filter(o => o.status === 'achieved').length;
  const overdue = active.filter(o => o.overdue).length;
  const average = active.length ? Math.round(active.reduce((sum, o) => sum + clampPercent(o.progress), 0) / active.length) : 0;
  return <KpiGrid label={t('Сводка целей')}>
    <KpiCard label={t('Всего целей')} value={items.length} hint={t('В работе') + ': ' + active.length}/>
    <KpiCard label={t('Достигнуто')} value={achieved} tone={achieved ? 'success' : undefined}/>
    <KpiCard label={t('Просрочено')} value={overdue} tone={overdue ? 'danger' : 'success'} hint={overdue ? t('Требуют внимания') : undefined}/>
    <KpiCard label={t('Среднее выполнение')} value={average + '%'} hint={t('по активным целям')}/>
  </KpiGrid>;
}

export default function Strategy() {
  const [dialog, setDialog] = useState(null);
  return <Module>
    <Resource source="/strategy/objectives">{(data, reload) => <>
      {data.items.length > 0 && <Summary items={data.items}/>}
      <Panel title={t('Цели и ключевые показатели')} actions={data.canCreate && <button type="button" className="button primary" onClick={() => setDialog({})}>{t('Добавить цель')}</button>}>
        <DataTable caption={t('Цели и ключевые показатели')} rows={data.items} empty={t('Цели ещё не заданы.')} columns={[
          {key: 'title', title: t('Цель'), render: o => <><strong>{o.title}</strong><br/><small className="muted">{levels[o.level]}{o.department ? ' · ' + o.department : ''}</small></>},
          {key: 'owner', title: t('Ответственный')},
          {key: 'progress', title: t('Выполнение'), render: o => <>
            <div className="fz-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={clampPercent(o.progress)} aria-label={o.title}>
              <i style={{width: clampPercent(o.progress) + '%'}}/>
            </div>
            <small><strong>{clampPercent(o.progress)}%</strong> · {money(o.current)} / {money(o.target)} {o.unit}</small>
          </>},
          {key: 'dueDate', title: t('Срок'), render: o => <>{dateText(o.dueDate)} {o.overdue && <StatusBadge status="overdue"/>}</>},
          {key: 'status', title: t('Статус'), render: o => <Status status={o.status}/>},
          {key: 'actions', title: t('Действия'), render: o => o.canUpdate ? <button type="button" className="text-btn" onClick={() => setDialog({objective: o})}>{t('Обновить результат')}</button> : '—'},
        ]}/>
      </Panel>
      {dialog && (dialog.objective
        ? <ProgressDialog objective={dialog.objective} onClose={() => setDialog(null)} onDone={reload}/>
        : <CreateDialog onClose={() => setDialog(null)} onDone={reload}/>)}
    </>}</Resource>
  </Module>;
}
