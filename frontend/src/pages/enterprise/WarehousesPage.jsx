import React from 'react';
import {api} from '../../services/api.js';
import {DataView, useResource} from '../../components/DataView.jsx';
import {t} from '../../i18n/index.js';
import {active} from './shared.jsx';

export function WarehousesPage() {
  const [state, retry] = useResource('warehouses', signal => api('/distribution/warehouses', {signal}));
  return <DataView state={state} onRetry={retry} title={t('Склады филиалов')} hint={t('Сотрудник видит склады филиалов, к кассам которых у него есть доступ.')}
    empty={t('Складов нет. Сначала администратор создаёт склад филиала.')}
    columns={[
      {key: 'code', label: t('Код'), render: r => <strong>{r.code}</strong>},
      {key: 'name', label: t('Название')},
      {key: 'branch', label: t('Филиал')},
      {key: 'active', label: t('Состояние'), render: active, search: () => ''}
    ]}/>;
}
