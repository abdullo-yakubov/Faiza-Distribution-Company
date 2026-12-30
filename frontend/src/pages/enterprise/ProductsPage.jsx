import React, {useState} from 'react';
import {DataView, quantity} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {actionButton, active, units, unit, FilterSelect, Filters, activeFilters, emptyStep} from './shared.jsx';

// ---------- Склад (F-019) ----------

export function ProductsPage({roles = []}) {
  const can = erpAbilities(roles);
  const [creating, setCreating] = useState(false);
  const [activeOnly, setActiveOnly] = useState('');
  const list = usePagedList('/distribution/products', {sort: 'name_asc', filters: {active: activeOnly}});
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Каталог товаров')} hint={t('Карточки товаров с брендом, категорией и условиями хранения.')}
    sortOptions={[['name_asc', t('Название А–Я')], ['name_desc', t('Название Я–А')], ['sku_asc', t('Артикул по возрастанию')], ['sku_desc', t('Артикул по убыванию')]]}
    toolbar={<>{can.manage && actionButton(t('Создать товар'), () => setCreating(true))}
      <Filters count={activeFilters(activeOnly)}><FilterSelect label={t('Состояние')} value={activeOnly} onChange={setActiveOnly} options={[['true', t('Активен')], ['false', t('Отключён')]]}/></Filters></>}
    empty={activeOnly ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setActiveOnly(''))
      : can.manage ? emptyStep(t('Товаров пока нет. Карточки создаёт менеджер или администратор.'), t('Создать товар'), () => setCreating(true))
      : t('Товаров пока нет. Карточки создаёт менеджер или администратор.')} searchPlaceholder={t('Артикул, название или штрихкод')}
    columns={[
      {key: 'sku', label: t('Артикул'), render: r => <span className="fz-nowrap">{r.sku}</span>},
      {key: 'name', label: t('Товар'), render: r => <strong>{r.name}</strong>},
      {key: 'brand', label: t('Бренд')},
      {key: 'category', label: t('Категория')},
      {key: 'baseUnit', label: t('Ед.'), render: r => unit(r.baseUnit)},
      {key: 'minStock', label: t('Мин. запас'), numeric: true, render: r => quantity(r.minStock)},
      {key: 'barcode', label: t('Штрихкод')},
      {key: 'active', label: t('Состояние'), render: active}
    ]}/>
    {creating && <EnterpriseAction title={t('Создать товар')} path="/distribution/products"
      onClose={() => setCreating(false)} onSaved={list.retry} serialize={({shelfLifeDays, trackLots, ...values}) => ({
        ...values, shelfLifeDays: shelfLifeDays ? Number(shelfLifeDays) : null, trackLots: Boolean(trackLots)
      })}>
      <Field label={t('Артикул')}><input name="sku" required maxLength={40}/></Field>
      <Field label={t('Название')}><input name="name" required maxLength={200}/></Field>
      <Field label={t('Штрихкод')}><input name="barcode" inputMode="numeric" pattern="[0-9]{8,14}" maxLength={14}/></Field>
      <OptionField label={t('Ед.')} name="baseUnit" options={Object.entries(units)}/>
      <OptionField label={t('Условия хранения')} name="storageCondition"
        options={[['dry', t('Сухое')], ['chilled', t('Охлаждённое')], ['frozen', t('Замороженное')]]}/>
      <Field label={t('Срок годности, дней')}><input name="shelfLifeDays" type="number" min="1" max="3650"/></Field>
      <Field label={t('Мин. запас')}><input name="minStock" type="number" min="0" step="0.001" defaultValue="0" required/></Field>
      <Field label={t('Вес, кг')}><input name="weightKg" type="number" min="0" step="0.001" defaultValue="0" required/></Field>
      <Field label={t('Учёт партий')}><input name="trackLots" type="checkbox"/></Field>
    </EnterpriseAction>}
  </>;
}
