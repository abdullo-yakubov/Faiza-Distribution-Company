import React, {useState} from 'react';
import {usePageData} from '../hooks/usePageData.js';
import {api} from '../services/api.js';
import {dateText, money} from '../utils/format.js';
import {t} from '../i18n/index.js';
import {authAlarm, stateInfo} from './ExchangePage.jsx';
import '../styles/features/exchange.css';

const ROWS = 3;

export async function loadApprovals(request) {
  const [operations, transfers] = await Promise.all([
    request('/approvals?status=pending_approval&pageSize=' + ROWS),
    request('/transfers/approvals?status=pending_approval&pageSize=' + ROWS),
  ]);
  const rows = [
    ...operations.items.map(({operation}) => ({id: 'o' + operation.id, title: operation.documentNumber || operation.description, note: dateText(operation.date), amount: operation.amount})),
    ...transfers.items.map(({transfer}) => ({id: 't' + transfer.id, title: t('Перевод') + ' ' + (transfer.number || ''), note: dateText(transfer.date), amount: transfer.amount})),
  ].slice(0, ROWS);
  // Переводы согласуются на своей странице: туда ведём, когда кассовых документов нет.
  return {count: operations.total + transfers.total, rows, page: !operations.total && transfers.total ? 'transfers' : 'approvals'};
}

export const pendingDifferences = shifts => shifts.filter(shift => shift.differenceStatus === 'pending').sort((a, b) => String(b.date).localeCompare(String(a.date)));
export const signedMoney = value => (/^-|^0+(\.0+)?$/.test(String(value)) ? '' : '+') + money(value);

export async function loadDifferences(request, boxes) {
  const lists = await Promise.all(boxes.map(async box => (await request('/shifts?differenceStatus=pending&cashboxId=' + box.id)).map(shift => ({...shift, box: box.name}))));
  const pending = pendingDifferences(lists.flat());
  return {count: pending.length, page: 'shifts', rows: pending.slice(0, ROWS).map(shift => ({id: shift.id, title: shift.box, note: dateText(shift.date), amount: signedMoney(shift.closingDifference), formatted: true}))};
}

export async function loadExchange(request) {
  const [summary, documents] = await Promise.all([request('/exchange/summary'), request('/exchange/documents?status=rejected&page=1&pageSize=' + ROWS)]);
  const broken = Boolean(authAlarm(summary)) || summary.state === 'offline';
  return {
    count: summary.rejected,
    alarm: broken,
    urgent: broken || summary.rejected > 0,
    notice: broken ? stateInfo('offline').hint : summary.state === 'not_configured' ? stateInfo(summary.state).hint : '',
    page: 'exchange',
    rows: documents.items.map(item => ({id: item.eventId, title: item.documentNumber, note: item.error, amount: item.amount})),
  };
}

// Главная кнопка одна: у первого по порядку блока, где есть что делать.
export const primaryBlock = states => Object.keys(states).find(key => states[key].status === 'success' && (states[key].data.urgent ?? states[key].data.count > 0)) || null;

export function WorkBlock({title, state, empty, action, primary, currency, onRetry, onOpen}) {
  const data = state.status === 'success' ? state.data : null;
  return <section className="panel ex-block" aria-busy={state.status === 'loading'}>
    <div className="ex-block-head"><h2>{title}</h2>{data && <strong className="ex-count">{data.count}</strong>}</div>
    {state.status === 'loading' && <p role="status">{t('Загрузка…')}</p>}
    {state.status === 'error' && <div role="alert"><p className="error">{state.error.message}</p><button type="button" className="text-btn" onClick={onRetry}>{t('Повторить')}</button></div>}
    {data && <>
      {data.notice && <p className={'ex-notice' + (data.alarm ? ' is-alarm' : '')}>{data.notice}</p>}
      {!data.rows.length && !data.notice && <p className="ex-empty">{empty}</p>}
      {data.rows.length > 0 && <ul>{data.rows.map(row => <li key={row.id}>
        <span>{row.title}<small>{row.note}</small></span>
        <span className="ex-money">{row.formatted ? row.amount : money(row.amount)} {currency}</span>
      </li>)}</ul>}
    </>}
    {onOpen && <button type="button" className={'button ' + (primary ? 'primary' : 'secondary')} onClick={onOpen}>{action}</button>}
  </section>;
}

export function AccountantStart({boxes, currency = 'TJS', go, canOpen}) {
  const [revision, setRevision] = useState({approvals: 0, differences: 0, exchange: 0});
  const retry = key => () => setRevision(value => ({...value, [key]: value[key] + 1}));
  const active = boxes.filter(box => box.active !== false);
  const request = signal => path => api(path, {signal});
  const states = {
    approvals: usePageData('start-approvals#' + revision.approvals, signal => loadApprovals(request(signal))),
    differences: usePageData('start-differences:' + active.map(box => box.id).join() + '#' + revision.differences, signal => loadDifferences(request(signal), active)),
    exchange: usePageData('start-exchange#' + revision.exchange, signal => loadExchange(request(signal))),
  };
  const primary = primaryBlock(states);
  const calm = !primary && Object.values(states).every(state => state.status === 'success');
  const blocks = [
    {key: 'approvals', title: t('Ждут решения'), empty: t('Новые заявки появятся здесь, когда кассир отправит документ на согласование.'), action: t('Открыть согласования')},
    {key: 'differences', title: t('Расхождения в кассах'), empty: t('Расхождений, ожидающих решения, нет. Они появятся, если при закрытии смены деньги не сойдутся.'), action: t('Открыть смены')},
    {key: 'exchange', title: t('Ошибки обмена с 1С'), empty: t('1С не отклонила ни одного документа.'), action: t('Открыть обмен с 1С')},
  ];
  return <div className="ex-start">
    <h1 id="main-title" tabIndex={-1}>{t('Что нужно сделать')}</h1>
    <p className="ex-empty" aria-live="polite">{calm ? t('Сейчас ничего не ждёт вашего решения.') : ''}</p>
    <div className="ex-blocks">
      {blocks.map(block => {
        const state = states[block.key];
        const page = state.data?.page || (block.key === 'differences' ? 'shifts' : block.key);
        return <WorkBlock key={block.key} title={block.title} empty={block.empty} action={block.action} state={state} currency={currency} primary={primary === block.key} onRetry={retry(block.key)} onOpen={canOpen(page) ? () => go(page) : null}/>;
      })}
    </div>
  </div>;
}
