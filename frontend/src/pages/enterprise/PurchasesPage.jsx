import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {money, dateText, today} from '../../utils/format.js';
import {DataView, useResource} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, status, statusOptions, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';
import {OrderDraft} from './OrderDraft.jsx';

export function PurchasesPage({currency = 'TJS', roles = []}) {
  const can = erpAbilities(roles);
  const [action, setAction] = useState(null);
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  const list = usePagedList('/distribution/purchase-orders', {sort: 'id_desc', filters: {status: filter}});
  const warehouse = action?.kind === 'receive' ? action.order.warehouseId : null;
  const [zones] = useResource('receipt-zones:' + warehouse, signal =>
    warehouse ? api('/distribution/warehouses/' + warehouse + '/zones', {signal}) : Promise.resolve([]));
  // Сумма заказа: BigInt по копейкам, чтобы не терять точность decimal-строк.
  const total = order => {
    let cents = 0n;
    for (const line of order.lines || []) {
      const [w = '0', f = ''] = String(line.unitPrice ?? '0').split('.');
      const price = BigInt(w) * 100n + BigInt((f + '00').slice(0, 2));
      const [qw = '0', qf = ''] = String(line.orderedQuantity ?? '0').split('.');
      cents += price * (BigInt(qw) * 1000n + BigInt((qf + '000').slice(0, 3))) / 1000n;
    }
    const sign = cents < 0n ? '-' : '', abs = cents < 0n ? -cents : cents;
    return sign + (abs / 100n) + '.' + String(abs % 100n).padStart(2, '0');
  };
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Заказы поставщикам')} hint={t('Приёмка по заказу создаёт складской документ и обновляет полученное количество.')}
    sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')], ['expected_asc', t('По ожидаемой дате')]]}
    toolbar={<>{can.manage && actionButton(t('Новый заказ поставщику'), () => setCreating(true))}
      <Filters count={activeFilters(filter)}><FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(['draft', 'ordered', 'partial', 'received', 'cancelled'])}/></Filters></>}
    empty={filter ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setFilter(''))
      : can.manage ? emptyStep(t('Заказов поставщикам пока нет.'), t('Новый заказ поставщику'), () => setCreating(true)) : t('Заказов поставщикам пока нет.')} searchPlaceholder={t('Номер заказа или поставщик')}
    columns={[
      {key: 'number', label: t('Номер'), render: r => <strong className="fz-nowrap">{r.number}</strong>},
      {key: 'supplier', label: t('Поставщик')},
      {key: 'orderDate', label: t('Дата заказа'), render: r => dateText(r.orderDate)},
      {key: 'expectedDate', label: t('Ожидается'), render: r => r.expectedDate ? dateText(r.expectedDate) : '—'},
      {key: 'status', label: t('Состояние'), render: r => status(r.status)},
      {key: 'lines', label: t('Позиций'), numeric: true, render: r => r.lines?.length ?? 0},
      {key: 'total', label: t('Сумма'), numeric: true, render: r => money(total(r)) + ' ' + currency},
      ...(can.manage || can.warehouse ? [{key: 'actions', label: t('Действия'), render: order => rowActions(<>
        {can.manage && order.status === 'draft' && actionButton(t('Отправить заказ'), () => setAction({kind: 'order', order}))}
        {can.warehouse && ['ordered', 'partial'].includes(order.status) && actionButton(t('Приёмка'), () => setAction({kind: 'receive', order}))}
      </>)}] : [])
    ]}/>
    {creating && <OrderDraft onClose={() => setCreating(false)} onSaved={list.retry}/>}
    {action && <EnterpriseAction title={action.kind === 'receive' ? t('Приёмка') : t('Отправить заказ')}
      path={'/distribution/purchase-orders/' + action.order.id + '/' + action.kind}
      onClose={() => setAction(null)} onSaved={list.retry} serialize={action.kind === 'receive' ? (values, requestKey) => ({
        requestKey, date: values.date, reason: values.reason,
        lines: [{productId: Number(values.productId), quantity: values.quantity, locationId: Number(values.locationId),
          lotNumber: values.lotNumber || null, expiryDate: values.expiryDate || null}]
      }) : undefined}>
      <p>{action.order.number}</p>
      {action.kind === 'receive' && <>
        <Field label={t('Дата')}><input name="date" type="date" required max={today()} defaultValue={today()}/></Field>
        <OptionField label={t('Товар')} name="productId"
          options={action.order.lines.filter(line => Number(line.receivedQuantity) < Number(line.orderedQuantity))
            .map(line => [line.productId, line.product])}/>
        <Field label={t('Количество')}><input name="quantity" type="number" step="0.001" min="0.001" required/></Field>
        {zones.status === 'error' && <p className="error" role="alert">{zones.error.message}</p>}
        <OptionField label={t('Ячейка')} name="locationId"
          options={rowsOf(zones).filter(zone => zone.active).flatMap(zone =>
            zone.locations.filter(location => location.active).map(location => [location.id, zone.code + ' / ' + location.code]))}/>
        <Field label={t('Партия')}><input name="lotNumber" maxLength={60}/></Field>
        <Field label={t('Годен до')}><input name="expiryDate" type="date"/></Field>
        <Field label={t('Основание')}><input name="reason" maxLength={500}/></Field>
      </>}
    </EnterpriseAction>}
  </>;
}
