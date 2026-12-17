import React, {useState} from 'react';
import {Module, Panel, Resource, DataTable, Status, FormDialog} from '../../components/kit.jsx';
import {Select} from '../../components/PageParts.jsx';
import {Field} from '../../components/ui.jsx';
import {api} from '../../services/api.js';
import {money, dateText, normalizeAmount} from '../../utils/format.js';
import {t} from '../../i18n/index.js';

const actions = {
  submit: [t('Отправить на согласование'), t('Отправить заявку на согласование?')],
  approve: [t('Согласовать'), t('Согласовать заявку?')],
  reject: [t('Отклонить'), t('Отклонить заявку?')],
  cancel: [t('Отменить заявку'), t('Отменить заявку?')],
};

function available(row) {
  const list = [];
  if (row.status === 'draft' && row.mine) list.push('submit', 'cancel');
  if (row.status === 'pending' && row.canDecide) list.push('approve', 'reject');
  if (row.status === 'pending' && row.mine) list.push('cancel');
  return list;
}

function CreateDialog({onClose, onDone}) {
  const [requestKey] = useState(() => crypto.randomUUID());
  const [form, setForm] = useState({branchId: '', title: '', justification: '', amount: '', supplierId: '', neededBy: ''});
  const set = key => value => setForm(f => ({...f, [key]: value}));
  return <Resource source={{branches: '/branches', suppliers: '/counterparties'}}>{({branches, suppliers}) =>
    <FormDialog title={t('Новая заявка на закупку')} submitLabel={t('Создать черновик')} onClose={onClose} onSubmit={async () => {
      await api('/procurement/requests', {method: 'POST', body: {
        ...form, requestKey, branchId: Number(form.branchId), amount: normalizeAmount(form.amount),
        supplierId: form.supplierId ? Number(form.supplierId) : null, neededBy: form.neededBy || null,
      }});
      onDone();
    }}>
      <Select label={t('Филиал')} value={form.branchId} onChange={set('branchId')} options={branches.filter(b => b.active !== false).map(b => [b.id, b.name])}/>
      <Field label={t('Что нужно закупить')}><input required minLength={3} maxLength={200} value={form.title} onChange={e => set('title')(e.target.value)}/></Field>
      <Field label={t('Обоснование')}><textarea required minLength={5} maxLength={1000} value={form.justification} onChange={e => set('justification')(e.target.value)}/></Field>
      <Field label={t('Сумма')}><input required inputMode="decimal" value={form.amount} onChange={e => set('amount')(e.target.value)}/></Field>
      <Select label={t('Поставщик')} value={form.supplierId} onChange={set('supplierId')} required={false} placeholder={t('Не выбран')} options={suppliers.filter(s => s.active !== false).map(s => [s.id, s.name])}/>
      <Field label={t('Нужно к дате')}><input type="date" value={form.neededBy} onChange={e => set('neededBy')(e.target.value)}/></Field>
    </FormDialog>}
  </Resource>;
}

function DecisionDialog({row, action, onClose, onDone}) {
  const [note, setNote] = useState('');
  return <FormDialog title={actions[action][1]} submitLabel={actions[action][0]} danger={action === 'reject' || action === 'cancel'} onClose={onClose} onSubmit={async () => {
    await api(`/procurement/requests/${row.id}/${action}`, {method: 'POST', body: {expectedVersion: row.version, note: note.trim() || null}});
    onDone();
  }}>
    <p><strong>{row.number}</strong> · {row.title} · {money(row.amount)}</p>
    <Field label={action === 'reject' ? t('Причина отклонения') : t('Комментарий')}><textarea required={action === 'reject'} maxLength={500} value={note} onChange={e => setNote(e.target.value)}/></Field>
  </FormDialog>;
}

export default function PurchaseRequests({go, canOpen}) {
  const [status, setStatus] = useState('');
  const [creating, setCreating] = useState(false);
  const [decision, setDecision] = useState(null);
  return <Module>
    <div className="fz-toolbar">
      <Select label={t('Статус')} value={status} onChange={setStatus} required={false} placeholder={t('Все статусы')}
        options={[['draft', t('Черновик')], ['pending', t('На согласовании')], ['approved', t('Согласован')], ['rejected', t('Отклонён')], ['cancelled', t('Отменён')]]}/>
      {canOpen('purchases') && <button type="button" className="button secondary" onClick={() => go('purchases')}>{t('Заказы поставщикам и приёмка')}</button>}
    </div>
    <Resource source={'/procurement/requests' + (status ? '?status=' + status : '')}>{(data, reload) => <>
      <Panel title={t('Заявки на закупку')} actions={data.canCreate && <button type="button" className="button primary" onClick={() => setCreating(true)}>{t('Новая заявка')}</button>}>
        <DataTable caption={t('Заявки на закупку')} rows={data.items} empty={t('Заявок нет.')} columns={[
          {key: 'number', title: t('Номер')},
          {key: 'title', title: t('Что нужно закупить'), render: r => <><strong>{r.title}</strong><br/><small className="muted">{r.justification}</small></>},
          {key: 'branch', title: t('Филиал')},
          {key: 'author', title: t('Автор')},
          {key: 'neededBy', title: t('Нужно к дате'), render: r => dateText(r.neededBy)},
          {key: 'amount', title: t('Сумма'), numeric: true, render: r => money(r.amount)},
          {key: 'status', title: t('Статус'), render: r => <><Status status={r.status}/>{r.decidedBy && <small className="muted"><br/>{r.decidedBy}{r.decisionNote ? ': ' + r.decisionNote : ''}</small>}</>},
          {key: 'actions', title: t('Действия'), render: r => {
            const list = available(r);
            return list.length ? <div className="row-actions">{list.map(a => <button key={a} type="button" className="text-btn" onClick={() => setDecision({row: r, action: a})}>{actions[a][0]}</button>)}</div> : '—';
          }},
        ]}/>
      </Panel>
      {creating && <CreateDialog onClose={() => setCreating(false)} onDone={reload}/>}
      {decision && <DecisionDialog {...decision} onClose={() => setDecision(null)} onDone={reload}/>}
    </>}</Resource>
  </Module>;
}
