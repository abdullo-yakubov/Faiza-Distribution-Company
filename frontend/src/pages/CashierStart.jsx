import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {dateText, money, today} from '../utils/format.js';
import {Loading, Select, boxOptions} from '../components/PageParts.jsx';
import {StatusBadge} from '../components/StatusBadge.jsx';
import {Empty} from '../components/ui.jsx';
import {t} from '../i18n/index.js';
import '../styles/features/cashier.css';

// Что кассир может сделать прямо сейчас. shifts идут от новой даты к старой.
export function cashierState(box, shifts, date) {
  const open = shifts.find(x => x.status === 'open') || null;
  if (open) return {kind: open.date < date ? 'stale' : box.active === false ? 'inactive' : 'open', open};
  if (box.active === false) return {kind: 'inactive', open: null};
  return {kind: shifts.some(x => x.date === date) ? 'done' : 'closed', open: null};
}

export function CashierStart({user, boxes, boxId, currency, revision, onBox, onOperation, onOpenShift, onCloseShift, onDocument, onAll}) {
  const active = boxes.filter(x => x.active !== false);
  const box = boxes.find(x => String(x.id) === String(boxId)) || active[0] || boxes[0] || null;
  const id = box?.id;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {if (id && String(id) !== String(boxId)) onBox(id);}, [id, boxId]);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController(), {signal} = controller, date = today();
    setError('');
    Promise.all([
      api(`/shifts?cashboxId=${id}`, {signal}),
      api(`/cashboxes/${id}/balance`, {signal}),
      api(`/operations?cashboxId=${id}&from=${date}&to=${date}&sort=date_desc&page=1&pageSize=5`, {signal}),
    ]).then(([shifts, current, list]) => setData({id, shifts, balance: current.balance, items: list.items}))
      .catch(e => {if (e.name !== 'AbortError') setError(e.message);});
    return () => controller.abort();
  }, [id, revision, retry]);

  if (!box) return <section className="v5-page cashier-start"><Empty text={t('Вам не назначена касса. Обратитесь к администратору.')}/></section>;
  const ready = data?.id === id ? data : null;
  const state = ready && cashierState(box, ready.shifts, today());
  const picker = boxes.length > 1
    ? <Select label={t('Касса')} value={String(box.id)} onChange={onBox} options={boxOptions(boxes)} placeholder=""/>
    : <h2 className="cashier-box">{box.name}</h2>;

  return <section className="v5-page cashier-start">
    {picker}
    {error && <div className="error cashier-error" role="alert">{error} <button type="button" className="button secondary small" onClick={() => setRetry(x => x + 1)}>{t('Повторить')}</button></div>}
    {!ready && !error && <Loading/>}
    {ready && <>
      <div className="cashier-balance">
        <span>{t('В кассе сейчас')}</span>
        <strong>{money(ready.balance)} <small>{currency}</small></strong>
        <StatusBadge status={state.open ? 'open' : 'closed'} label={state.open ? t('Смена открыта') : t('Смена закрыта')}/>
      </div>
      {state.kind === 'stale' && <p className="warning">{t('Смена осталась открытой с')} {dateText(state.open.date)}. {t('Сначала закройте её.')}</p>}
      {state.open && state.open.openedBy !== user.id && <p className="form-hint">{t('Смену открыл другой сотрудник.')}</p>}
      {box.active === false && <p className="warning">{t('Касса отключена. Новые документы оформить нельзя.')}</p>}
      {state.kind === 'done' && <p className="form-hint">{t('Смена за сегодня уже закрыта. Новые документы можно будет оформить завтра.')}</p>}
      <div className="cashier-actions">
        {state.kind === 'closed' && <button type="button" className="cashier-action is-main" onClick={() => onOpenShift(box)}>{t('Открыть смену')}</button>}
        {state.kind === 'open' && <>
          <button type="button" className="cashier-action is-income" onClick={() => onOperation('income')}><span aria-hidden="true">+</span>{t('Приход')}</button>
          <button type="button" className="cashier-action is-expense" onClick={() => onOperation('expense')}><span aria-hidden="true">−</span>{t('Расход')}</button>
        </>}
        {state.open && <button type="button" className={'cashier-action' + (state.kind === 'open' ? '' : ' is-main')} onClick={() => onCloseShift(box)}>{t('Закрыть смену')}</button>}
      </div>
      <div className="cashier-recent">
        <h3>{t('Сегодняшние документы')}</h3>
        {ready.items.length ? <ul>{ready.items.map(row => <li key={row.id}>
          <button type="button" onClick={() => onDocument(row)}>
            <span><strong>{row.documentNumber || t('Черновик №') + row.id}</strong><small>{row.counterparty || row.description}</small></span>
            <span className={'cashier-sum ' + (row.type === 'income' ? 'is-income' : 'is-expense')}>{row.type === 'income' ? '+' : '−'} {money(row.amount)}</span>
            <StatusBadge status={row.status}/>
          </button>
        </li>)}</ul> : <p className="empty">{t('Сегодня документов ещё нет.')}</p>}
        <button type="button" className="text-btn" onClick={onAll}>{t('Все документы')}</button>
      </div>
    </>}
  </section>;
}
