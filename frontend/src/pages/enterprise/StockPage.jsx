import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {dateText} from '../../utils/format.js';
import {DataView, useResource, Tabs, Badge, quantity} from '../../components/DataView.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {LabelDialog, lotLabel} from '../../components/WarehouseTools.jsx';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, unit, stockStates, expiryBadge, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';

function WarehousePicker({warehouses, value, onChange, all}) {
  if (!warehouses.length) return null;
  return <label className="fz-inline-select"><span>{t('Склад')}</span>
    <select aria-label={t('Склад')} value={value} onChange={event => onChange(event.target.value)}>
      {all && <option value="">{t('Все склады')}</option>}
      {warehouses.map(w => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}
    </select></label>;
}

function StockBalances({warehouses, name}) {
  const [warehouseId, setWarehouseId] = useState('');
  const [below, setBelow] = useState(false);
  const list = usePagedList('/distribution/stock', {sort: 'product_asc', filters: {warehouseId, belowMinimum: below}});
  return <DataView state={list.state} onRetry={list.retry} paged={list} title={t('Остатки по складам')}
    hint={t('Доступно = на складе − резерв. В пути — перемещения, ещё не принятые складом.')}
    empty={activeFilters(warehouseId, below) ? emptyStep(below ? t('Товаров ниже минимального запаса нет.') : t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => { setWarehouseId(''); setBelow(false); })
      : t('Остатков нет. Они появятся после проведения приёмки.')} rowKey={r => r.warehouseId + ':' + r.productId}
    searchPlaceholder={t('Товар или артикул')}
    sortOptions={[['product_asc', t('Товар А–Я')], ['product_desc', t('Товар Я–А')], ['available_asc', t('Сначала меньший остаток')], ['available_desc', t('Сначала больший остаток')]]}
    toolbar={<Filters count={activeFilters(warehouseId, below)}><WarehousePicker warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} all/>
      <label className="fz-inline-select"><input type="checkbox" checked={below} onChange={event => setBelow(event.target.checked)}/><span>{t('Ниже минимума')}</span></label></Filters>}
    columns={[
      {key: 'product', label: t('Товар'), render: r => <><strong>{r.product}</strong><small className="fz-sub">{r.sku}</small></>},
      {key: 'warehouseId', label: t('Склад'), render: r => name(r.warehouseId)},
      {key: 'onHand', label: t('На складе'), numeric: true, render: r => quantity(r.onHand) + ' ' + unit(r.unit)},
      {key: 'reserved', label: t('Резерв'), numeric: true, render: r => quantity(r.reserved)},
      {key: 'available', label: t('Доступно'), numeric: true, render: r => <strong className={r.belowMinimum ? 'fz-negative' : ''}>{quantity(r.available)}</strong>},
      {key: 'inTransit', label: t('В пути'), numeric: true, render: r => quantity(r.inTransit)},
      {key: 'belowMinimum', label: t('Запас'), render: r => r.belowMinimum ? <Badge tone="danger">{t('Ниже минимума')}</Badge> : <Badge tone="ok">{t('Норма')}</Badge>}
    ]}/>;
}

function StockLots({warehouses}) {
  const [warehouseId, setWarehouseId] = useState('');
  const [horizon, setHorizon] = useState('');
  const [label, setLabel] = useState(null);
  const chosen = warehouseId || String(warehouses[0].id);
  const list = usePagedList('/distribution/stock/lots?warehouseId=' + chosen, {filters: {expiringDays: horizon}});
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Партии на складе')}
    hint={t('Партии отсортированы по сроку годности: первой отгружается партия с ближайшим сроком.')}
    empty={horizon ? emptyStep(t('Партий с истекающим сроком нет.'), t('Сбросить фильтры'), () => setHorizon('')) : t('На выбранном складе партий нет.')} rowKey={r => r.balanceId} searchPlaceholder={t('Товар или партия')}
    toolbar={<><WarehousePicker warehouses={warehouses} value={chosen} onChange={setWarehouseId}/>
      <Filters count={activeFilters(horizon)}><FilterSelect label={t('Срок годности')} value={horizon} onChange={setHorizon} all={t('Все партии')}
        options={[['0', t('Просроченные')], ['30', t('Истекают в 30 дней')], ['90', t('Истекают в 90 дней')]]}/></Filters></>}
    columns={[
      {key: 'product', label: t('Товар'), render: r => <strong>{r.product}</strong>},
      {key: 'lotNumber', label: t('Партия')},
      {key: 'expiryDate', label: t('Годен до'), render: r => r.expiryDate ? dateText(r.expiryDate) : '—'},
      {key: 'expiry', label: t('Срок'), render: r => { const [label, tone] = expiryBadge[r.expiry] || ['—', 'muted']; return <Badge tone={tone}>{label}</Badge>; }},
      {key: 'location', label: t('Ячейка'), render: r => r.zone + ' / ' + r.location},
      {key: 'state', label: t('Состояние'), render: r => stockStates[r.state] || r.state},
      {key: 'onHand', label: t('На складе'), numeric: true, render: r => quantity(r.onHand)},
      {key: 'available', label: t('Доступно'), numeric: true, render: r => quantity(r.available)},
      {key: 'print', label: t('Действия'), render: r => rowActions(actionButton(t('Этикетка'), () => setLabel(lotLabel(r))))}
    ]}/>
    {label && <LabelDialog label={label} onClose={() => setLabel(null)}/>}
  </>;
}

function StockReservations({warehouses, name}) {
  const [warehouseId, setWarehouseId] = useState('');
  const list = usePagedList('/distribution/stock/reservations', {filters: {warehouseId}});
  return <DataView state={list.state} onRetry={list.retry} paged={list} title={t('Резервы под заказы')}
    hint={t('Активный резерв уменьшает доступный остаток. Отгрузка расходует резерв, отмена заказа снимает его.')}
    empty={warehouseId ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setWarehouseId('')) : t('Активных резервов нет.')} searchPlaceholder={t('Заказ, клиент, товар или партия')}
    toolbar={warehouses.length > 0 && <Filters count={activeFilters(warehouseId)}><WarehousePicker warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} all/></Filters>}
    columns={[
      {key: 'order', label: t('Заказ и клиент'), render: r => <><strong>{r.order}</strong><small className="fz-sub">{r.customer}</small></>},
      {key: 'product', label: t('Товар')},
      {key: 'lot', label: t('Партия')},
      {key: 'expiryDate', label: t('Годен до'), render: r => r.expiryDate ? dateText(r.expiryDate) : '—'},
      {key: 'warehouseId', label: t('Склад'), render: r => name(r.warehouseId)},
      {key: 'location', label: t('Ячейка')},
      {key: 'remaining', label: t('Количество'), numeric: true, render: r => quantity(r.remaining)}
    ]}/>;
}

export function StockPage() {
  const [tab, setTab] = useState('balances');
  const [warehouses] = useResource('warehouses', signal => api('/distribution/warehouses', {signal}));
  const list = rowsOf(warehouses);
  const name = id => list.find(w => w.id === id)?.name || '№' + id;
  return <>
    <Tabs label={t('Остатки и партии')} value={tab} onChange={setTab} tabs={[['balances', t('Остатки')], ['lots', t('Партии и сроки годности')], ['reservations', t('Резервы')]]}/>
    {tab === 'balances' ? <StockBalances warehouses={list} name={name}/>
      : tab === 'reservations' ? <StockReservations warehouses={list} name={name}/>
      : list.length ? <StockLots warehouses={list}/>
      : <DataView state={warehouses} onRetry={() => {}} title={t('Партии на складе')} columns={[]} empty={t('Складов нет. Сначала администратор создаёт склад филиала.')}/>}
  </>;
}
