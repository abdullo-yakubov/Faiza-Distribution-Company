import React, {useEffect, useRef, useState} from 'react';
import {Dialog} from './Dialog';
import {Field} from './ui';
import {api} from '../services/api.js';
import {dateText, money, normalizeAmount, sumAmounts, today} from '../utils/format.js';
import {t} from '../i18n/index.js';
import '../styles/features/cashier.css';

// Остаток в кассе может быть нулевым, поэтому normalizeAmount (только > 0) для нуля не подходит.
export function balanceAmount(value) {
  const text = String(value).replace(/\s/g, '');
  return /^0+([.,]0{0,2})?$/.test(text) ? '0.00' : normalizeAmount(text);
}
// Факт минус расчёт, строкой: "0.00", "-0.50", "12.00".
export const shiftDifference = (actual, expected) => sumAmounts([actual, '-' + String(expected)]);
const fixed = value => sumAmounts([String(value)]);

function useFocusWhenReady(ready) {
  const input = useRef(null);
  useEffect(() => {if (ready) input.current?.focus();}, [ready]);
  return input;
}

function Footer({form, busy, ready, label, onClose}) {
  return <>
    <button type="button" className="button secondary" disabled={busy} onClick={onClose}>{t('Отмена')}</button>
    <button form={form} className="button primary" disabled={busy || !ready}>{busy ? t('Выполнение…') : label}</button>
  </>;
}

export function OpenShiftDialog({box, currency, onClose, onDone}) {
  const [expected, setExpected] = useState(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const input = useFocusWhenReady(expected !== null);

  // Сервер сверяет сумму с остатком на начало дня, а не с текущим остатком.
  async function load(signal) {
    const date = today();
    const summary = await api(`/summary?cashboxId=${box.id}&from=${date}&to=${date}`, {signal});
    const amount = fixed(summary.opening);
    setExpected(amount);
    setValue(amount.replace('.', ','));
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(e => {if (e.name !== 'AbortError') setError(e.message);});
    return () => controller.abort();
  }, [box.id]);

  async function submit(event) {
    event.preventDefault();
    if (sending.current || expected === null) return;
    let openingBalance;
    try {openingBalance = balanceAmount(value);} catch (e) {setInvalid(e.message); input.current?.focus(); return;}
    if (shiftDifference(openingBalance, expected) !== '0.00') {
      setInvalid(t('Сумма не совпадает с учётом. Пересчитайте деньги и сообщите бухгалтеру.'));
      input.current?.focus();
      return;
    }
    sending.current = true; setBusy(true); setError('');
    try {
      await api('/shifts/open', {method: 'POST', body: {cashboxId: Number(box.id), date: today(), openingBalance}});
      await onDone();
    } catch (e) {
      setError(e.message);
      if (e.code === 'opening_mismatch') await load().catch(() => {});
    } finally {
      sending.current = false; setBusy(false);
    }
  }

  return <Dialog title={t('Открыть смену')} busy={busy} onClose={onClose} footer={<Footer form="open-shift-form" busy={busy} ready={expected !== null} label={t('Открыть смену')} onClose={onClose}/>}>
    {error && <div className="error" role="alert">{error}</div>}
    <p>{t('Касса:')} <strong>{box.name}</strong></p>
    {expected === null ? !error && <p role="status">{t('Загружаем остаток…')}</p> : <form id="open-shift-form" onSubmit={submit} noValidate>
      <p className="cashier-expected">{t('По учёту в кассе должно быть')} <strong>{money(expected)} {currency}</strong></p>
      <Field label={t('Начальный остаток,') + ' ' + currency} error={invalid} errorId="opening-error">
        <input ref={input} className="cashier-money-input" inputMode="decimal" type="text" maxLength={24} value={value} aria-invalid={Boolean(invalid)} aria-describedby={invalid ? 'opening-error' : undefined} onChange={e => {setValue(e.target.value); setInvalid('');}}/>
      </Field>
      <p className="field-hint">{t('Пересчитайте деньги. Если сумма в кассе другая, смену открыть нельзя: сообщите бухгалтеру.')}</p>
    </form>}
  </Dialog>;
}

export function CloseShiftDialog({box, currency, onClose, onDone}) {
  // undefined — загрузка, null — открытой смены нет.
  const [shift, setShift] = useState(undefined);
  const [expected, setExpected] = useState(null);
  const [value, setValue] = useState('');
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const input = useFocusWhenReady(expected !== null);
  const noteInput = useRef(null);

  async function load(signal) {
    const open = (await api(`/shifts?cashboxId=${box.id}`, {signal})).find(x => x.status === 'open') || null;
    if (open) setExpected(fixed((await api(`/cashboxes/${box.id}/balance?date=${open.date}`, {signal})).balance));
    setShift(open);
  }
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).catch(e => {if (e.name !== 'AbortError') setError(e.message);});
    return () => controller.abort();
  }, [box.id]);

  let difference = null;
  if (expected !== null && value.trim()) try {difference = shiftDifference(balanceAmount(value), expected);} catch {}
  const differs = difference !== null && difference !== '0.00';

  async function submit(event) {
    event.preventDefault();
    if (sending.current || !shift) return;
    let closingBalance;
    try {closingBalance = balanceAmount(value);} catch (e) {setInvalid({value: e.message}); input.current?.focus(); return;}
    if (shiftDifference(closingBalance, expected) !== '0.00' && !note.trim()) {
      setInvalid({note: t('Укажите причину расхождения.')});
      noteInput.current?.focus();
      return;
    }
    sending.current = true; setBusy(true); setError('');
    try {
      await api(`/shifts/${shift.id}/close`, {method: 'POST', body: {closingBalance, note: note.trim()}});
      await onDone();
    } catch (e) {
      setError(e.message);
      if (e.code === 'closing_mismatch') await load().catch(() => {});
    } finally {
      sending.current = false; setBusy(false);
    }
  }

  return <Dialog title={t('Закрыть смену')} busy={busy} onClose={onClose} footer={<Footer form="close-shift-form" busy={busy} ready={Boolean(shift)} label={t('Закрыть смену')} onClose={onClose}/>}>
    {error && <div className="error" role="alert">{error}</div>}
    <p>{t('Касса:')} <strong>{box.name}</strong></p>
    {shift === undefined && !error && <p role="status">{t('Загружаем остаток…')}</p>}
    {shift === null && <p role="status">{t('Открытой смены нет.')}</p>}
    {shift && <form id="close-shift-form" onSubmit={submit} noValidate>
      {shift.date < today() && <p className="warning">{t('Смена осталась открытой с')} {dateText(shift.date)}.</p>}
      <p className="cashier-expected">{t('По учёту в кассе должно быть')} <strong>{money(expected)} {currency}</strong></p>
      <Field label={t('Фактический остаток после пересчёта,') + ' ' + currency} error={invalid.value} errorId="closing-error">
        <input ref={input} className="cashier-money-input" inputMode="decimal" type="text" maxLength={24} value={value} aria-invalid={Boolean(invalid.value)} aria-describedby={invalid.value ? 'closing-error' : undefined} onChange={e => {setValue(e.target.value); setInvalid({});}}/>
      </Field>
      <p className={'cashier-difference' + (differs ? ' is-off' : '')} role="status">
        {difference === null ? '' : !differs ? t('Сумма совпадает с учётом.') : <>{difference.startsWith('-') ? t('Недостача:') : t('Излишек:')} <strong>{money(difference.replace('-', ''))} {currency}</strong></>}
      </p>
      {(differs || note) && <Field label={t('Причина расхождения')} error={invalid.note} errorId="note-error">
        <input ref={noteInput} maxLength={500} value={note} aria-invalid={Boolean(invalid.note)} aria-describedby={invalid.note ? 'note-error' : undefined} onChange={e => {setNote(e.target.value); setInvalid({});}}/>
      </Field>}
    </form>}
  </Dialog>;
}

// Те же правила, что у POST /shifts/{id}/difference-review: бухгалтер или руководитель, но не тот, кто закрыл смену.
export const reviewsShifts = roles => (roles || []).some(role => role === 'accountant' || role === 'manager');
export const canReviewShift = (roles, userId, shift) => reviewsShifts(roles) && shift.differenceStatus === 'pending' && shift.closedBy !== userId;
// Расчётный остаток на момент закрытия: факт минус сохранённое расхождение.
export function shiftExpected(shift) {
  const difference = String(shift.closingDifference);
  return sumAmounts([String(shift.closingBalance), difference.startsWith('-') ? difference.slice(1) : '-' + difference]);
}

export function ReviewDifferenceDialog({shift, box, currency, onClose, onDone}) {
  const [note, setNote] = useState('');
  const [invalid, setInvalid] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const input = useFocusWhenReady(true);

  async function send(decision) {
    if (sending.current) return;
    if (!note.trim()) {
      setInvalid(t('Напишите комментарий к решению.'));
      input.current?.focus();
      return;
    }
    sending.current = true; setBusy(true); setError('');
    try {
      await api(`/shifts/${shift.id}/difference-review`, {method: 'POST', body: {decision, note: note.trim()}});
      await onDone(decision);
    } catch (e) {
      setError(e.message);
    } finally {
      sending.current = false; setBusy(false);
    }
  }

  const amounts = [
    [t('Остаток на открытии'), shift.openingBalance],
    [t('По учёту должно быть'), shiftExpected(shift)],
    [t('Фактически в кассе'), shift.closingBalance],
    [t('Расхождение'), shift.closingDifference]
  ];
  return <Dialog title={t('Расхождение в смене')} busy={busy} onClose={onClose} footer={<>
    <button type="button" className="button secondary cashier-cancel" disabled={busy} onClick={onClose}>{t('Отмена')}</button>
    <button type="button" className="button secondary" disabled={busy} onClick={() => send('reject')}>{t('Отклонить')}</button>
    <button type="button" className="button primary" disabled={busy} onClick={() => send('approve')}>{busy ? t('Выполнение…') : t('Согласовать')}</button>
  </>}>
    {error && <div className="error" role="alert">{error}</div>}
    <p>{t('Касса:')} <strong>{box.name}</strong>, {dateText(shift.date)}</p>
    <dl className="cashier-facts">{amounts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{money(value)} {currency}</dd></div>)}</dl>
    <p>{t('Причина кассира:')} <strong>{shift.closingNote || '—'}</strong></p>
    <Field label={t('Комментарий к решению')} error={invalid} errorId="review-error">
      <textarea ref={input} rows={3} maxLength={500} value={note} aria-invalid={Boolean(invalid)} aria-describedby={invalid ? 'review-error' : undefined} onChange={e => {setNote(e.target.value); setInvalid('');}}/>
    </Field>
  </Dialog>;
}
