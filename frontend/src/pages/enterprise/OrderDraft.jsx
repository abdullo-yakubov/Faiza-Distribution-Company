import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {today} from '../../utils/format.js';
import {useResource} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton} from './shared.jsx';

export function OrderDraft({sale, onClose, onSaved}) {
  const [lines, setLines] = useState([1]);
  const nextRow = React.useRef(2);
  const role = sale ? 'customer' : 'supplier';
  const title = sale ? t('Новый заказ клиента') : t('Новый заказ поставщику');
  const [partners] = useResource('order-partners:' + role, signal => api('/distribution/partners?role=' + role, {signal}));
  const [warehouses] = useResource('order-warehouses', signal => api('/distribution/warehouses', {signal}));
  const [products] = useResource('order-products', signal => api('/distribution/products?active=true', {signal}));
  const partnerOptions = rowsOf(partners).filter(row => row.counterpartyActive && row.status === 'active')
    .map(row => [row.counterpartyId, row.name]);
  const productOptions = rowsOf(products).map(row => [row.id, row.sku + ' · ' + row.name]);
  const loadingError = [partners, warehouses, products].find(item => item.status === 'error')?.error;
  return <EnterpriseAction title={title} path={sale ? '/distribution/sales-orders' : '/distribution/purchase-orders'}
    onClose={onClose} onSaved={onSaved} serialize={(values, requestKey) => ({
      [sale ? 'customerId' : 'supplierId']: Number(values.partnerId),
      warehouseId: Number(values.warehouseId),
      orderDate: values.orderDate,
      [sale ? 'deliveryDate' : 'expectedDate']: values.expectedDate || null,
      requestKey,
      lines: lines.map(id => ({
        productId: Number(values['product-' + id]), quantity: values['quantity-' + id],
        unitPrice: values['price-' + id], ...(sale && {discountPercent: values['discount-' + id]})
      }))
    })}>
    {loadingError && <p className="error" role="alert">{loadingError.message}</p>}
    <OptionField label={sale ? t('Клиент') : t('Поставщик')} name="partnerId" options={partnerOptions}/>
    <OptionField label={t('Склад')} name="warehouseId" options={rowsOf(warehouses)
      .filter(row => row.active).map(row => [row.id, row.name])}/>
    <Field label={t('Дата заказа')}><input name="orderDate" type="date" required max={today()} defaultValue={today()}/></Field>
    <Field label={t('Ожидается')}><input name="expectedDate" type="date"/></Field>
    {lines.map(id => <fieldset key={id}>
      <legend>{t('Товар')}</legend>
      <OptionField label={t('Товар')} name={'product-' + id} options={productOptions}/>
      <Field label={t('Количество')}><input name={'quantity-' + id} type="number" required min="0.001" step="0.001"/></Field>
      <Field label={t('Цена')}><input name={'price-' + id} type="number" required min="0.01" step="0.01"/></Field>
      {sale && <Field label={t('Скидка, %')}><input name={'discount-' + id} type="number" required min="0" max="100" step="0.01" defaultValue="0"/></Field>}
      {lines.length > 1 && actionButton(t('Удалить строку'), () => setLines(lines.filter(line => line !== id)))}
    </fieldset>)}
    {lines.length < 500 && actionButton(t('Добавить строку'), () => setLines([...lines, nextRow.current++]))}
  </EnterpriseAction>;
}
