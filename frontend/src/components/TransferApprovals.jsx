import React, {useEffect, useState} from 'react';
import {CheckCircle, CircleX} from './icons.jsx';
import {api} from '../services/api.js';
import {Dialog} from './Dialog.jsx';
import {Loading} from './PageParts.jsx';
import {Pager} from './ui.jsx';
import {StatusBadge} from './StatusBadge.jsx';
import {dateText, dateTimeText, money} from '../utils/format.js';
import {t} from '../i18n/index.js';

// V11 (F-002): очередь согласования межкассовых переводов. Решение принимает бухгалтер или администратор,
// но не автор перевода: сервер возвращает canDecide = false для собственных переводов и повторных подписей,
// а интерфейс объясняет причину вместо того, чтобы показывать кнопки, которые завершатся ошибкой 403.
const tabs = [['pending_approval', t('Ожидают решения')], ['posted', t('Проведены')], ['rejected', t('Отклонены')], ['all', t('Все')]];
const actionLabels = {approved: t('Согласован и проведён'), approved_level: t('Согласован (уровень)'), rejected: t('Отклонён'), submitted: t('Отправлен на согласование')};

export function TransferApprovals({boxName, currency, userId, approver, revision = 0, onChanged}) {
  const [tab, setTab] = useState('pending_approval');
  const [index, setIndex] = useState(1);
  const [state, setState] = useState({status: 'loading'});
  const [selected, setSelected] = useState(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({status: 'loading'});
    api('/transfers/approvals?' + new URLSearchParams({status: tab, page: index, pageSize: 15}), {signal: controller.signal})
      .then(data => setState({status: 'success', data}))
      .catch(error => { if (error.name !== 'AbortError') setState({status: 'error', error}); });
    return () => controller.abort();
  }, [tab, index, revision, reload]);

  const reason = item => item.canDecide ? '' : item.transfer.status !== 'pending_approval' ? ''
    : item.transfer.authorId === userId ? t('Ваш перевод: согласует другой сотрудник.')
    : approver ? t('Вы уже согласовали этот перевод; нужен следующий согласующий.') : t('Решение принимает бухгалтер или администратор.');

  return <section className="panel transfer-approvals">
    <div className="panel-heading"><div><h2>{t('Согласование переводов')}</h2><p>{t('Перевод от порога организации проводится только после решения независимого сотрудника. До согласования остатки касс не меняются.')}</p></div></div>
    <div className="fc-tabs" role="tablist" aria-label={t('Состояние переводов')}>
      {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => {setTab(id); setIndex(1);}}>{label}
        {id === 'pending_approval' && tab === id && state.status === 'success' && <span className="fc-tab-count">{state.data.total}</span>}</button>)}
    </div>
    {state.status === 'loading' ? <Loading/> : state.status === 'error' ? <div className="error" role="alert">{state.error.message}<button className="text-btn" onClick={() => setReload(v => v + 1)}>{t('Повторить')}</button></div>
      : !state.data.items.length ? <div className="empty"><CheckCircle size={28} aria-hidden="true"/><p>{tab === 'pending_approval' ? t('Переводов, ожидающих решения, нет.') : t('Переводы не найдены.')}</p></div>
      : <div className="table-scroll"><table>
        <thead><tr><th>{t('Перевод')}</th><th>{t('Маршрут')}</th><th>{t('Автор')}</th><th>{t('Состояние')}</th><th className="numeric">{t('Сумма')}, {currency}</th><th>{t('Действия')}</th></tr></thead>
        <tbody>{state.data.items.map(item => {
          const x = item.transfer;
          return <tr key={x.id}>
            <td><strong>{x.number || '№ ' + x.id}</strong><small>{dateText(x.date)}</small></td>
            <td>{boxName(x.sourceCashboxId)} → {boxName(x.targetCashboxId)}</td>
            <td>{item.author || '—'}{x.authorId === userId && <small>{t('Это вы')}</small>}</td>
            <td><StatusBadge status={x.status}/>{x.requiredApprovals > 1 && <small>{t('Требуется согласований:')} {x.requiredApprovals}</small>}</td>
            <td className="numeric">{money(x.amount)}</td>
            <td><button className="text-btn" onClick={() => setSelected(item)}>{item.canDecide ? t('Рассмотреть') : t('Подробнее')}</button>{reason(item) && <small className="muted">{reason(item)}</small>}</td>
          </tr>;
        })}</tbody>
      </table><Pager index={index} total={state.data.total} onChange={setIndex}/></div>}
    {selected && <TransferDecisionDialog item={selected} currency={currency} boxName={boxName} note={reason(selected)} onClose={() => setSelected(null)}
      onDone={() => {setSelected(null); setReload(v => v + 1); onChanged?.();}}/>}
  </section>;
}

function TransferDecisionDialog({item, currency, boxName, note, onClose, onDone}) {
  const x = item.transfer;
  const [mode, setMode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    api('/transfers/' + x.id + '/history', {signal: controller.signal}).then(setHistory).catch(() => {});
    return () => controller.abort();
  }, [x.id]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const reason = new FormData(event.currentTarget).get('reason')?.trim() || '';
    if (mode === 'reject' && !reason) { setError(t('Укажите причину отклонения.')); return; }
    setBusy(true); setError('');
    try { await api('/transfers/' + x.id + '/' + mode, {method: 'POST', body: {reason: reason || null}}); onDone(); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }

  const footer = !mode ? <>
    <button className="button secondary" onClick={onClose}>{t('Закрыть')}</button>
    {item.canDecide && <button className="button danger" onClick={() => setMode('reject')}><CircleX size={17} aria-hidden="true"/>{t('Отклонить')}</button>}
    {item.canDecide && <button className="button primary" onClick={() => setMode('approve')}><CheckCircle size={17} aria-hidden="true"/>{t('Согласовать')}</button>}
  </> : <>
    <button className="button secondary" disabled={busy} onClick={() => {setMode(null); setError('');}}>{t('Назад')}</button>
    <button className={'button ' + (mode === 'reject' ? 'danger' : 'primary')} form="transfer-decision-form" disabled={busy}>{busy ? t('Сохранение…') : mode === 'reject' ? t('Подтвердить отклонение') : t('Подтвердить согласование')}</button>
  </>;

  return <Dialog title={(x.number || t('Перевод') + ' №' + x.id)} onClose={onClose} busy={busy} footer={footer}>
    <dl className="detail-list">
      <dt>{t('Маршрут')}</dt><dd>{boxName(x.sourceCashboxId)} → {boxName(x.targetCashboxId)}</dd>
      <dt>{t('Сумма')}</dt><dd>{money(x.amount)} {currency}</dd>
      <dt>{t('Дата')}</dt><dd>{dateText(x.date)}</dd>
      <dt>{t('Основание')}</dt><dd>{x.description}</dd>
      <dt>{t('Автор')}</dt><dd>{item.author || '—'}</dd>
      <dt>{t('Состояние')}</dt><dd><StatusBadge status={x.status}/></dd>
      {x.rejectionReason && <><dt>{t('Причина отклонения')}</dt><dd>{x.rejectionReason}</dd></>}
    </dl>
    {note && <p className="form-hint" role="note">{note}</p>}
    {mode === 'approve' && <p className="form-hint">{t('Согласование проводит перевод: расход и приход создаются одновременно, если в обеих кассах открыта смена и хватает денег.')}</p>}
    {mode && <form id="transfer-decision-form" onSubmit={submit}>
      <label className="field"><span>{mode === 'reject' ? t('Причина отклонения *') : t('Комментарий (необязательно)')}</span>
        <textarea name="reason" maxLength={500} required={mode === 'reject'} autoFocus/></label>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {history?.decisions?.length > 0 && <><h3>{t('История решений')}</h3>
      <ol className="sec-timeline">{history.decisions.map(d => <li key={d.id} className={d.action === 'rejected' ? 'alarm' : ''}><time>{dateTimeText(d.timestampUtc)}</time>
        <span>{actionLabels[d.action] || d.action} · {d.actor || '—'}{d.reason ? ': ' + d.reason : ''}</span></li>)}</ol></>}
  </Dialog>;
}
