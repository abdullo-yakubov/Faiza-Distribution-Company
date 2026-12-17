import React, {useState} from 'react';
import {Module, Panel, Resource, DataTable, Status, Tabs, FormDialog, Hint} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {Field} from '../../components/ui.jsx';
import {api} from '../../services/api.js';
import {money, dateText, dateTimeText} from '../../utils/format.js';
import {permissionName} from '../../utils/permissions.js';
import {t} from '../../i18n/index.js';

// The decision itself is taken on the document's own page, where the server checks limits and authorship.
const kinds = {
  cash: [t('Кассовый документ'), 'approvals'],
  transfer: [t('Перемещение'), 'transfers'],
  payment: [t('Платёж с банковского счёта'), 'banks'],
  purchase: [t('Заявка на закупку'), 'requests'],
};

function Queue({status, go, canOpen}) {
  return <Resource source={'/approval-center?status=' + status}>{data => <DataTable caption={t('Документы на согласовании')} rows={data.items} rowKey={r => r.kind + r.id}
    empty={status === 'pending' ? t('Ничего не ждёт согласования.') : t('Записей пока нет.')} columns={[
      {key: 'kind', title: t('Тип документа'), render: r => kinds[r.kind]?.[0] || r.kind},
      {key: 'number', title: t('Номер')},
      {key: 'date', title: t('Дата'), render: r => dateText(r.date)},
      {key: 'description', title: t('Описание')},
      {key: 'author', title: t('Автор'), render: r => <>{r.author || '—'}{r.mine && <small className="muted"> · {t('ваш документ')}</small>}</>},
      {key: 'amount', title: t('Сумма'), numeric: true, render: r => `${money(r.amount)} ${r.currency}`},
      {key: 'status', title: t('Статус'), render: r => <Status status={r.status}/>},
      {key: 'actions', title: t('Действия'), render: r => {
        const page = kinds[r.kind]?.[1];
        return page && canOpen(page) ? <button type="button" className="text-btn" onClick={() => go(page)}>{t('Открыть')}</button> : '—';
      }},
    ]}/>}</Resource>;
}

const localInput = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function DelegationDialog({onClose, onDone}) {
  const [form, setForm] = useState(() => ({toUserId: '', permission: '', branchId: '', startsAt: localInput(new Date()), endsAt: localInput(new Date(Date.now() + 7 * 864e5)), reason: ''}));
  const set = key => value => setForm(f => ({...f, [key]: value}));
  return <Resource source={{options: '/delegations/options', branches: '/branches'}}>{({options, branches}) =>
    <FormDialog title={t('Делегировать полномочие')} submitLabel={t('Делегировать')} onClose={onClose} onSubmit={async () => {
      await api('/delegations', {method: 'POST', body: {
        ...form, branchId: form.branchId ? Number(form.branchId) : null, startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString(),
      }});
      onDone();
    }}>
      {!options.permissions.length && <p className="fz-notice">{t('У ваших ролей нет полномочий, которые можно передать.')}</p>}
      <Select label={t('Кому')} value={form.toUserId} onChange={set('toUserId')} options={options.people.map(p => [p.id, p.fullName])}/>
      <Select label={t('Полномочие')} value={form.permission} onChange={set('permission')} options={options.permissions.map(p => [p, permissionName(p)])}/>
      <Select label={t('Филиал')} value={form.branchId} onChange={set('branchId')} required={false} placeholder={t('Все мои филиалы')} options={branches.map(b => [b.id, b.name])}/>
      <Field label={t('Начало')}><input required type="datetime-local" value={form.startsAt} onChange={e => set('startsAt')(e.target.value)}/></Field>
      <Field label={t('Окончание')}><input required type="datetime-local" value={form.endsAt} onChange={e => set('endsAt')(e.target.value)}/></Field>
      <Field label={t('Основание')}><textarea required minLength={5} maxLength={500} value={form.reason} onChange={e => set('reason')(e.target.value)}/></Field>
    </FormDialog>}
  </Resource>;
}

function Delegations() {
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState(null);
  return <Resource source="/delegations">{(rows, reload) => <>
    <Panel title={t('Временное делегирование')} actions={<>
      <Hint text={t('Полномочие действует только до указанного срока и прекращается автоматически.')}/>
      <button type="button" className="button primary" onClick={() => setCreating(true)}>{t('Делегировать')}</button>
    </>}>
      <DataTable caption={t('Временное делегирование')} rows={rows} empty={t('Делегирований нет.')} columns={[
        {key: 'permission', title: t('Полномочие'), render: d => permissionName(d.permission)},
        {key: 'from', title: t('От кого')},
        {key: 'to', title: t('Кому')},
        {key: 'endsAt', title: t('Срок'), render: d => `${dateTimeText(d.startsAt)} — ${dateTimeText(d.endsAt)}`},
        {key: 'reason', title: t('Основание')},
        {key: 'status', title: t('Статус'), render: d => <Status status={d.status}/>},
        {key: 'actions', title: t('Действия'), render: d => d.canRevoke ? <button type="button" className="text-btn" onClick={() => setRevoking(d)}>{t('Отозвать')}</button> : '—'},
      ]}/>
    </Panel>
    {creating && <DelegationDialog onClose={() => setCreating(false)} onDone={reload}/>}
    {revoking && <FormDialog title={t('Отозвать делегирование?')} submitLabel={t('Отозвать')} danger onClose={() => setRevoking(null)} onSubmit={async () => {
      await api(`/delegations/${revoking.id}/revoke`, {method: 'POST'});
      reload();
    }}><p>{permissionName(revoking.permission)} — {revoking.to}</p></FormDialog>}
  </>}</Resource>;
}

export default function ApprovalCenter({go, canOpen}) {
  const queue = status => <Panel title={t('Документы на согласовании')} actions={canOpen('approvals') && <button type="button" className="text-btn" onClick={() => go('approvals')}>{t('Правила и лимиты согласования')}</button>}>
    <Queue status={status} go={go} canOpen={canOpen}/>
  </Panel>;
  return <Module>
    <Tabs label={t('Разделы центра согласований')} tabs={[
      ['pending', t('Ожидают'), queue('pending')],
      ['approved', t('Согласованные'), queue('approved')],
      ['rejected', t('Отклонённые'), queue('rejected')],
      ['delegations', t('Делегирование'), <Delegations/>],
    ]}/>
  </Module>;
}
