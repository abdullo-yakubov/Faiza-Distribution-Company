import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {Dialog} from './Dialog.jsx';
import {Loading} from './PageParts.jsx';
import {StatusBadge} from './StatusBadge.jsx';
import {dateText, dateTimeText, today} from '../utils/format.js';
import {t} from '../i18n/index.js';

// V11 (F-003, F-004): закрытие и повторное открытие финансовых периодов. Закрытый период запрещает проведение
// документов, переводов и смен с датой внутри него (проверка на сервере). Повторно открыть период может только
// другой сотрудник с обязательным обоснованием; оба действия попадают в журнал аудита.
const kinds = {day: t('День'), month: t('Месяц'), custom: t('Произвольный')};
const monthStart = () => today().slice(0, 8) + '01';

export function FinancialPeriods({boxes = [], userId, canManage}) {
  const branches = [...new Map(boxes.filter(b => b.branchId).map(b => [b.branchId, b.branch || '№' + b.branchId])).entries()];
  const [state, setState] = useState({status: 'loading'});
  const [reload, setReload] = useState(0);
  const [form, setForm] = useState({branchId: '', kind: 'month', startDate: monthStart(), endDate: today(), note: ''});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reopen, setReopen] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/financial-periods', {signal: controller.signal}).then(data => setState({status: 'success', data}))
      .catch(error => { if (error.name !== 'AbortError') setState({status: 'error', error}); });
    return () => controller.abort();
  }, [reload]);
  const set = name => event => setForm(current => ({...current, [name]: event.target.value}));
  const scope = id => id == null ? t('Вся организация') : branches.find(([key]) => key === id)?.[1] || t('Филиал №') + ' ' + id;

  async function close(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      await api('/financial-periods/close', {method: 'POST', body: {branchId: form.branchId ? Number(form.branchId) : null, kind: form.kind, startDate: form.startDate, endDate: form.endDate, note: form.note.trim() || null}});
      setMessage(t('Период закрыт. Документы с датой внутри периода больше не проводятся.'));
      setForm(current => ({...current, note: ''}));
      setReload(v => v + 1);
    } catch (failure) { setMessage(failure.message); }
    finally { setBusy(false); }
  }

  return <section className="panel financial-periods">
    <div className="panel-heading"><div><h2>{t('Финансовые периоды')}</h2><p>{t('Закрытый период защищает проведённые суммы: новые документы, переводы и смены с датой внутри него запрещены.')}</p></div></div>
    {canManage && <form className="v5-form" onSubmit={close}>
      <div className="form-row">
        <label className="field"><span>{t('Область')}</span><select aria-label={t('Область')} value={form.branchId} onChange={set('branchId')}><option value="">{t('Вся организация')}</option>{branches.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="field"><span>{t('Вид периода')}</span><select aria-label={t('Вид периода')} value={form.kind} onChange={set('kind')}>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
      </div>
      <div className="form-row">
        <label className="field"><span>{t('Начало')}</span><input required type="date" value={form.startDate} onChange={set('startDate')}/></label>
        <label className="field"><span>{t('Окончание')}</span><input required type="date" min={form.startDate} value={form.endDate} onChange={set('endDate')}/></label>
      </div>
      <label className="field"><span>{t('Пояснение (необязательно)')}</span><textarea maxLength={500} value={form.note} onChange={set('note')}/></label>
      <button className="button primary" disabled={busy}>{busy ? t('Сохранение…') : t('Закрыть период')}</button>
      {message && <p className="form-hint" role="status">{message}</p>}
    </form>}
    {state.status === 'loading' ? <Loading/> : state.status === 'error' ? <div className="error" role="alert">{state.error.message}<button className="text-btn" onClick={() => setReload(v => v + 1)}>{t('Повторить')}</button></div>
      : !state.data.length ? <div className="empty"><p>{t('Закрытых периодов пока нет.')}</p></div>
      : <div className="table-scroll"><table>
        <thead><tr><th>{t('Период')}</th><th>{t('Область')}</th><th>{t('Состояние')}</th><th>{t('Пояснение')}</th><th>{t('Действия')}</th></tr></thead>
        <tbody>{state.data.map(p => <tr key={p.id}>
          <td><strong>{dateText(p.startDate)} — {dateText(p.endDate)}</strong><small>{kinds[p.kind] || p.kind}</small></td>
          <td>{scope(p.branchId)}</td>
          <td>{p.status === 'closed' ? <StatusBadge status="closed" label={t('Закрыт')}/> : <StatusBadge status="open" label={t('Открыт повторно')}/>}
            <small>{p.status === 'closed' ? dateTimeText(p.closedAt) : p.reopenedAt && dateTimeText(p.reopenedAt)}</small></td>
          <td className="details-text">{p.status === 'closed' ? p.closingNote : p.reopenReason}</td>
          <td>{canManage && p.status === 'closed' && (p.closedBy === userId
            ? <small className="muted">{t('Вы закрыли период: открыть его может только другой сотрудник.')}</small>
            : <button className="text-btn" onClick={() => setReopen(p)}>{t('Открыть повторно')}</button>)}</td>
        </tr>)}</tbody>
      </table></div>}
    {reopen && <ReopenDialog period={reopen} scope={scope(reopen.branchId)} onClose={() => setReopen(null)} onDone={() => {setReopen(null); setReload(v => v + 1);}}/>}
  </section>;
}

function ReopenDialog({period, scope, onClose, onDone}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const reason = new FormData(event.currentTarget).get('reason')?.trim() || '';
    if (!reason) { setError(t('Укажите обоснование повторного открытия периода.')); return; }
    setBusy(true); setError('');
    try { await api('/financial-periods/' + period.id + '/reopen', {method: 'POST', body: {reason}}); onDone(); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  return <Dialog title={t('Повторное открытие периода')} onClose={onClose} busy={busy} footer={<>
    <button className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button>
    <button className="button danger" form="period-reopen-form" disabled={busy}>{busy ? t('Сохранение…') : t('Открыть повторно')}</button>
  </>}>
    <p>{dateText(period.startDate)} — {dateText(period.endDate)} · {scope}</p>
    <p className="form-hint">{t('После открытия в периоде снова можно проводить документы. Действие записывается в журнал аудита.')}</p>
    <form id="period-reopen-form" onSubmit={submit}>
      <label className="field"><span>{t('Обоснование *')}</span><textarea name="reason" maxLength={500} required autoFocus/></label>
    </form>
    {error && <p className="error" role="alert">{error}</p>}
  </Dialog>;
}
