import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {money, dateText, today} from '../../utils/format.js';
import {DataView, useResource, Tabs, Badge, quantity} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {Dialog} from '../../components/Dialog.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, status, statusOptions, shipmentStatus, shipmentBadge, stockStates, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';
import {OrderDraft} from './OrderDraft.jsx';
import {DeliverDialog} from './DeliverDialog.jsx';

// ---------- Продажи (F-018): заказ → подтверждение → резерв FEFO → отгрузка → доставка → возврат ----------

const salesOrderStates = ['draft', 'confirmed', 'reserved', 'partially_shipped', 'shipped', 'delivered', 'closed', 'cancelled'];

// Лист подбора кладовщика: какие партии и ячейки зарезервированы под заказ (порядок FEFO — ближайший срок первым).
function PickingList({order, onClose}) {
  const [state, retry] = useResource('picking:' + order.id, async signal =>
    (await api('/distribution/stock/reservations?' + new URLSearchParams({q: order.number, pageSize: '100'}), {signal})).items.filter(row => row.salesOrderId === order.id));
  return <Dialog title={t('Лист подбора') + ': ' + order.number} onClose={onClose}
    footer={<button type="button" className="button secondary" onClick={onClose}>{t('Закрыть')}</button>}>
    <DataView state={state} onRetry={retry} title={t('Резерв по партиям')} hint={t('Партии отсортированы по сроку годности: первой отгружается партия с ближайшим сроком.')}
      empty={t('Активного резерва по заказу нет.')}
      columns={[
        {key: 'product', label: t('Товар'), render: r => <strong>{r.product}</strong>},
        {key: 'lot', label: t('Партия')},
        {key: 'expiryDate', label: t('Годен до'), render: r => r.expiryDate ? dateText(r.expiryDate) : '—'},
        {key: 'location', label: t('Ячейка')},
        {key: 'remaining', label: t('Количество'), numeric: true, render: r => quantity(r.remaining)}
      ]}/>
  </Dialog>;
}

function SalesOrders({currency, can}) {
  const [creating, setCreating] = useState(false);
  const [action, setAction] = useState(null);
  const [picking, setPicking] = useState(null);
  const [filter, setFilter] = useState('');
  const list = usePagedList('/distribution/sales-orders', {sort: 'date_desc', filters: {status: filter}});
  const customers = new Map((list.response.customers || []).map(row => [row.id, row.name]));
  const next = order => order.nextStates || [];
  const open = (kind, order, title) => setAction({kind, order, title});
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Заказы клиентов')}
    hint={t('Доступные действия зависят от состояния заказа и вашей роли.')} searchPlaceholder={t('Номер заказа, клиент или примечание')}
    empty={filter ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setFilter(''))
      : can.sales ? emptyStep(t('Заказов пока нет.'), t('Новый заказ клиента'), () => setCreating(true)) : t('Заказов пока нет.')}
    sortOptions={[['date_desc', t('Сначала новые')], ['date_asc', t('Сначала старые')], ['amount_desc', t('Сумма по убыванию')], ['amount_asc', t('Сумма по возрастанию')]]}
    toolbar={<>{can.sales && actionButton(t('Новый заказ клиента'), () => setCreating(true))}
      <Filters count={activeFilters(filter)}><FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(salesOrderStates)}/></Filters></>}
    columns={[
      {key: 'number', label: t('Номер'), render: row => <strong className="fz-nowrap">{row.number}</strong>},
      {key: 'customer', label: t('Клиент'), render: row => customers.get(row.customerId) || '№' + row.customerId},
      {key: 'orderDate', label: t('Дата'), render: row => dateText(row.orderDate)},
      {key: 'totalAmount', label: t('Сумма'), numeric: true, render: row => money(row.totalAmount) + ' ' + currency},
      {key: 'status', label: t('Состояние'), render: row => status(row.status)},
      {key: 'actions', label: t('Действия'), render: order => rowActions(<>
        {can.sales && order.status === 'draft' && actionButton(t('Подтвердить заказ'), () => open('confirm', order, t('Подтвердить заказ')))}
        {can.sales && order.status === 'confirmed' && actionButton(t('Зарезервировать'), () => open('reserve', order, t('Зарезервировать')))}
        {can.warehouse && next(order).includes('shipped') && actionButton(t('Отгрузить'), () => open('ship', order, t('Отгрузить')))}
        {['reserved', 'partially_shipped'].includes(order.status) && actionButton(t('Лист подбора'), () => setPicking(order))}
        {can.sales && order.status === 'reserved' && actionButton(t('Снять резерв'), () => open('release', order, t('Снять резерв')))}
        {can.sales && next(order).includes('closed') && actionButton(t('Закрыть заказ'), () => open('close', order, t('Закрыть заказ')))}
        {can.sales && next(order).includes('cancelled') && actionButton(t('Отменить'), () => open('cancel', order, t('Отменить заказ')))}
      </>)}
    ]}/>
    {creating && <OrderDraft sale onClose={() => setCreating(false)} onSaved={() => { list.setPage(1); list.retry(); }}/>}
    {picking && <PickingList order={picking} onClose={() => setPicking(null)}/>}
    {action && <EnterpriseAction title={action.title}
      path={'/distribution/sales-orders/' + action.order.id + '/' + (action.kind === 'ship' ? 'shipments' : action.kind)}
      onClose={() => setAction(null)} onSaved={list.retry}
      serialize={action.kind === 'ship'
        ? (values, requestKey) => ({requestKey, date: values.date, lines: null})
        : values => ({expectedVersion: action.order.version, reason: values.reason || null})}>
      <p>{action.order.number} · {customers.get(action.order.customerId) || ''} · {money(action.order.totalAmount)} {currency}</p>
      {action.kind === 'confirm' && <p className="muted">{t('Сервер проверит кредитный лимит клиента с учётом открытой задолженности.')}</p>}
      {action.kind === 'reserve' && <p className="muted">{t('Резерв подбирается по FEFO: сначала партии с ближайшим сроком годности, просроченные не резервируются.')}</p>}
      {action.kind === 'ship' && <>
        <Field label={t('Дата отгрузки')}><input name="date" type="date" required min={action.order.orderDate} max={today()} defaultValue={today()}/></Field>
        <p className="muted">{t('Отгружается весь зарезервированный остаток заказа; создаётся задолженность клиента.')}</p>
      </>}
      {['cancel', 'close'].includes(action.kind) && <Field label={t('Причина')}><textarea name="reason" required={action.kind === 'cancel'} minLength={3} maxLength={500}/></Field>}
    </EnterpriseAction>}
  </>;
}

// Возврат по отгрузке: товар возвращается в выбранную ячейку склада, задолженность клиента уменьшается.
function ReturnDialog({shipment, onClose, onSaved}) {
  const lines = (shipment.lines || []).filter(line => Number(line.returnedQuantity || 0) < Number(line.quantity));
  const ids = [...new Set(lines.map(line => line.productId))];
  const [zones] = useResource('return-zones:' + shipment.warehouseId, signal => api('/distribution/warehouses/' + shipment.warehouseId + '/zones', {signal}));
  const [products] = useResource('return-products:' + ids.join(','), signal => Promise.all(ids.map(id => api('/distribution/products/' + id, {signal}))));
  const productName = id => rowsOf(products).find(row => row.id === id)?.name || '№' + id;
  const error = zones.error || products.error;
  return <EnterpriseAction title={t('Возврат от клиента')} path={'/distribution/shipments/' + shipment.id + '/returns'}
    onClose={onClose} onSaved={onSaved} serialize={(values, requestKey) => ({
      requestKey, date: values.date, reason: values.reason, fromRoute: Boolean(values.fromRoute),
      lines: [{shipmentLineId: Number(values.lineId), quantity: values.quantity, locationId: Number(values.locationId), state: values.state}]
    })}>
    <p>{shipment.number}</p>
    {error && <p className="error" role="alert">{error.message}</p>}
    <OptionField label={t('Товар')} name="lineId" options={lines.map(line => [line.id,
      productName(line.productId) + ' · ' + t('отгружено') + ' ' + quantity(line.quantity) + ', ' + t('возвращено') + ' ' + quantity(line.returnedQuantity || 0)])}/>
    <Field label={t('Количество')}><input name="quantity" type="number" required min="0.001" step="0.001"/></Field>
    <OptionField label={t('Ячейка')} name="locationId" options={rowsOf(zones).filter(zone => zone.active).flatMap(zone =>
      zone.locations.filter(location => location.active).map(location => [location.id, zone.code + ' / ' + location.code]))}/>
    <Field label={t('Состояние товара')}><select name="state" defaultValue="quarantine">
      {Object.entries(stockStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></Field>
    <Field label={t('Дата')}><input name="date" type="date" required min={shipment.date} max={today()} defaultValue={today()}/></Field>
    <Field label={t('Причина')}><textarea name="reason" required minLength={3} maxLength={500}/></Field>
    {shipment.status === 'posted' && <Field label={t('Возврат с маршрута (до подтверждения доставки)')}><input name="fromRoute" type="checkbox"/></Field>}
  </EnterpriseAction>;
}

function Shipments({currency, can}) {
  const [filter, setFilter] = useState('');
  const [unassigned, setUnassigned] = useState(false);
  const [action, setAction] = useState(null);
  const list = usePagedList('/distribution/shipments', {sort: 'id_desc', filters: {status: filter, unassigned}});
  const orders = new Map((list.response.orders || []).map(row => [row.id, row]));
  const next = row => row.nextStates || [];
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Отгрузки и доставка')}
    hint={t('Отгрузка списывает товар по резерву. Доставку подтверждает логист, возврат оформляет кладовщик.')}
    searchPlaceholder={t('Номер отгрузки, заказа или клиент')} empty={activeFilters(filter, unassigned) ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => { setFilter(''); setUnassigned(false); })
      : t('Отгрузок пока нет. Зарезервируйте заказ на вкладке «Заказы» и отгрузите его.')}
    sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')], ['amount_desc', t('Сумма по убыванию')], ['amount_asc', t('Сумма по возрастанию')]]}
    toolbar={<Filters count={activeFilters(filter, unassigned)}>
      <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={Object.entries(shipmentStatus).map(([code, [label]]) => [code, label])}/>
      <label className="fz-inline-select"><input type="checkbox" checked={unassigned} onChange={event => setUnassigned(event.target.checked)}/><span>{t('Без рейса')}</span></label></Filters>}
    columns={[
      {key: 'number', label: t('Номер'), render: row => <strong className="fz-nowrap">{row.number}</strong>},
      {key: 'order', label: t('Заказ и клиент'), render: row => <span>{orders.get(row.salesOrderId)?.number || '№' + row.salesOrderId}<small className="fz-sub">{orders.get(row.salesOrderId)?.customer}</small></span>},
      {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
      {key: 'amount', label: t('Сумма'), numeric: true, render: row => money(row.amount) + ' ' + currency},
      {key: 'weightKg', label: t('Вес, кг'), numeric: true, render: row => quantity(row.weightKg)},
      {key: 'tripId', label: t('Рейс'), render: row => row.tripId ? '№' + row.tripId : t('Без рейса')},
      {key: 'status', label: t('Состояние'), render: row => shipmentBadge(row.status)},
      {key: 'actions', label: t('Действия'), render: row => rowActions(<>
        {can.logistics && next(row).includes('delivered') && actionButton(t('Подтвердить доставку'), () => setAction({kind: 'deliver', row}))}
        {can.warehouse && next(row).includes('returned') && actionButton(t('Оформить возврат'), () => setAction({kind: 'return', row}))}
      </>)}
    ]}/>
    {action?.kind === 'deliver' && <DeliverDialog shipment={action.row} onClose={() => setAction(null)} onSaved={list.retry}/>}
    {action?.kind === 'return' && <ReturnDialog shipment={action.row} onClose={() => setAction(null)} onSaved={list.retry}/>}
  </>;
}

function CustomerReturns({currency}) {
  const list = usePagedList('/distribution/customer-returns', {sort: 'id_desc'});
  return <DataView state={list.state} onRetry={list.retry} paged={list} title={t('Возвраты клиентов')}
    hint={t('Возврат уменьшает задолженность клиента и возвращает товар на склад.')} searchPlaceholder={t('Номер возврата, отгрузки или причина')}
    empty={t('Возвратов пока нет. Возврат оформляется из отгрузки на вкладке «Отгрузки и доставка».')}
    sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')], ['amount_desc', t('Сумма по убыванию')], ['amount_asc', t('Сумма по возрастанию')]]}
    columns={[
      {key: 'number', label: t('Номер'), render: row => <strong className="fz-nowrap">{row.number}</strong>},
      {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
      {key: 'shipment', label: t('Отгрузка')},
      {key: 'order', label: t('Заказ и клиент'), render: row => <span>{row.order}<small className="fz-sub">{row.customer}</small></span>},
      {key: 'reason', label: t('Причина')},
      {key: 'fromRoute', label: t('Источник'), render: row => row.fromRoute ? <Badge tone="info">{t('С маршрута')}</Badge> : <Badge tone="muted">{t('После доставки')}</Badge>},
      {key: 'amount', label: t('Сумма'), numeric: true, render: row => money(row.amount) + ' ' + currency}
    ]}/>;
}

export function SalesPage({currency = 'TJS', roles = []}) {
  const can = erpAbilities(roles);
  const [tab, setTab] = useState('orders');
  return <>
    <Tabs label={t('Продажи')} value={tab} onChange={setTab} tabs={[['orders', t('Заказы')], ['shipments', t('Отгрузки и доставка')], ['returns', t('Возвраты')]]}/>
    {tab === 'orders' ? <SalesOrders currency={currency} can={can}/> : tab === 'shipments' ? <Shipments currency={currency} can={can}/> : <CustomerReturns currency={currency}/>}
    <p className="muted fz-workflow-note">{t('Порядок работы: заказ → подтверждение с проверкой кредитного лимита → резерв FEFO → отгрузка → доставка → возврат. Сервер проверяет каждый переход.')}</p>
  </>;
}
