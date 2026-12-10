import React, {useState} from 'react';
import {createPortal} from 'react-dom';
import qrcode from 'qrcode-generator';
import {Dialog} from './Dialog.jsx';
import {EnterpriseAction} from './EnterpriseAction.jsx';
import {Field} from './ui.jsx';
import {useResource, quantity} from './DataView.jsx';
import {api} from '../services/api.js';
import {dateText, today} from '../utils/format.js';
import {t} from '../i18n/index.js';

// QR строится в браузере: данные склада не уходят сторонним сервисам.
function LabelCode({value}) {
  const qr = qrcode(0, 'M');
  // Библиотека берёт по байту на символ, поэтому кириллица передаётся байтами UTF-8.
  qr.addData(String.fromCharCode(...new TextEncoder().encode(value)));
  qr.make();
  const size = qr.getModuleCount();
  let path = '';
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (qr.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
  return <svg role="img" aria-label={t('QR-код этикетки')} viewBox={`0 0 ${size + 8} ${size + 8}`} shapeRendering="crispEdges">
    <rect width="100%" height="100%" fill="#fff"/><path d={path} fill="#000"/>
  </svg>;
}

function Label({label}) {
  return <div className="fz-label">
    <LabelCode value={label.code}/>
    <div><strong>{label.title}</strong>
      {label.facts.map(([name, value]) => <span key={name}>{name}: <b>{value}</b></span>)}
    </div>
  </div>;
}

// Печать этикеток: предпросмотр в диалоге, на бумагу уходит только отдельный лист в конце <body>.
export function LabelDialog({label, onClose}) {
  const [copies, setCopies] = useState(1);
  const print = () => {
    const done = () => document.body.classList.remove('fz-print-labels');
    document.body.classList.add('fz-print-labels');
    window.addEventListener('afterprint', done, {once: true});
    window.print();
  };
  return <>
    <Dialog title={t('Этикетка')} onClose={onClose}
      footer={<><button type="button" className="button secondary" onClick={onClose}>{t('Отмена')}</button>
        <button type="button" className="button primary" onClick={print}>{t('Печать')}</button></>}>
      <Field label={t('Количество копий')}><input type="number" min="1" max="100" value={copies}
        onChange={event => setCopies(Math.min(100, Math.max(1, Math.trunc(Number(event.target.value)) || 1)))}/></Field>
      <Label label={label}/>
    </Dialog>
    {createPortal(<div className="fz-label-sheet" aria-hidden="true">
      {Array.from({length: copies}, (_, i) => <Label key={i} label={label}/>)}
    </div>, document.body)}
  </>;
}

export const lotLabel = row => ({
  code: ['FAIZA-LOT', row.lotId, row.lotNumber, row.expiryDate || ''].join('|'),
  title: row.product,
  facts: [[t('Партия'), row.lotNumber], [t('Годен до'), row.expiryDate ? dateText(row.expiryDate) : '—'], [t('Ячейка'), row.zone + ' / ' + row.location]]
});

export const equipmentLabel = (row, kind) => ({
  code: ['FAIZA-EQ', row.code, row.serialNumber || ''].join('|'),
  title: kind + ' · ' + row.model,
  facts: [[t('Инвентарный номер'), row.code], [t('Серийный номер'), row.serialNumber || '—'], [t('Филиал'), row.branch]]
});

// Количества имеют не больше трёх знаков после запятой: разность считается в тысячных.
export const countDifference = (counted, onHand) => (Math.round(Number(counted) * 1000) - Math.round(Number(onHand) * 1000)) / 1000;

// Инвентаризация: лист остатков склада, кладовщик вписывает факт. Заполненные строки образуют черновик,
// расхождения проводятся отдельным действием «Провести».
export function StockCountDialog({warehouses, onClose, onSaved}) {
  const [warehouseId, setWarehouseId] = useState('');
  const [counted, setCounted] = useState({});
  const [search, setSearch] = useState('');
  const [state] = useResource('stock-count:' + warehouseId, signal => warehouseId ? api('/distribution/stock/lots?warehouseId=' + warehouseId, {signal}) : Promise.resolve([]));
  const rows = Array.isArray(state.data) ? state.data : [];
  const needle = search.trim().toLowerCase();
  const shown = needle ? rows.filter(r => (r.product + ' ' + r.lotNumber + ' ' + r.location).toLowerCase().includes(needle)) : rows;
  const filled = rows.filter(r => counted[r.balanceId] !== undefined && counted[r.balanceId] !== '');
  const differing = filled.filter(r => countDifference(counted[r.balanceId], r.onHand) !== 0);

  const serialize = ({reason}, requestKey) => {
    if (!filled.length) throw new Error(t('Впишите фактическое количество хотя бы в одной строке.'));
    if (filled.length > 500) throw new Error(t('В одном документе не больше 500 строк.'));
    return {
      requestKey, kind: 'count', warehouseId: Number(warehouseId), date: today(), reason: reason || null,
      lines: filled.map(r => ({productId: r.productId, lotId: r.lotId, locationId: r.locationId, state: r.state, countedQuantity: counted[r.balanceId]}))
    };
  };

  return <EnterpriseAction title={t('Новая инвентаризация')} path="/distribution/stock-documents" serialize={serialize} onClose={onClose} onSaved={onSaved}>
    <Field label={t('Склад')}><select required value={warehouseId} onChange={event => { setWarehouseId(event.target.value); setCounted({}); }}>
      <option value="">{t('Выберите')}</option>
      {warehouses.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
    </select></Field>
    {warehouseId && (state.status === 'loading' ? <p role="status">{t('Загрузка…')}</p>
      : state.status === 'error' ? <p className="error" role="alert">{state.error.message}</p>
      : !rows.length ? <p className="empty">{t('На выбранном складе партий нет.')}</p>
      : <>
        <Field label={t('Поиск')}><input type="search" value={search} placeholder={t('Товар или партия')}
          onChange={event => setSearch(event.target.value)} onKeyDown={event => event.key === 'Enter' && event.preventDefault()}/></Field>
        <p role="status">{t('Посчитано строк')}: <strong>{filled.length} / {rows.length}</strong> · {t('С расхождением')}: <strong>{differing.length}</strong></p>
        <ul className="fz-count">{shown.map(r => {
          const value = counted[r.balanceId] ?? '';
          const difference = value === '' ? null : countDifference(value, r.onHand);
          return <li key={r.balanceId}>
            <div><strong>{r.product}</strong><small>{r.lotNumber} · {r.zone} / {r.location} · {t('По учёту')}: {quantity(r.onHand)}</small></div>
            <input type="number" min="0" step="0.001" inputMode="decimal" value={value} aria-label={t('Фактически') + ': ' + r.product + ', ' + r.lotNumber}
              placeholder={t('Фактически')} onChange={event => setCounted({...counted, [r.balanceId]: event.target.value})}/>
            <em className={difference === null || difference === 0 ? '' : difference < 0 ? 'fz-negative' : 'fz-positive'}>
              {difference === null ? '—' : (difference > 0 ? '+' : '') + quantity(difference)}</em>
          </li>;
        })}</ul>
        <Field label={t('Основание')}><textarea name="reason" maxLength={500}/></Field>
      </>)}
  </EnterpriseAction>;
}
