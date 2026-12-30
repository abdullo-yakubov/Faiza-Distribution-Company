import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {DataView, useResource, Tabs} from '../../components/DataView.jsx';
import {t} from '../../i18n/index.js';
import {active} from './shared.jsx';

export function CatalogPage() {
  const [tab, setTab] = useState('brands');
  const [brands, retryBrands] = useResource('brands', signal => api('/distribution/brands', {signal}));
  const [makers, retryMakers] = useResource('manufacturers', signal => api('/distribution/manufacturers', {signal}));
  const count = s => Array.isArray(s.data) ? s.data.length : null;
  return <>
    <Tabs label={t('Бренды и производители')} value={tab} onChange={setTab} tabs={[['brands', t('Бренды'), count(brands)], ['makers', t('Производители'), count(makers)]]}/>
    {tab === 'brands' ? <DataView state={brands} onRetry={retryBrands} title={t('Бренды')} empty={t('Брендов пока нет.')}
      columns={[{key: 'name', label: t('Бренд'), render: r => <strong>{r.name}</strong>}, {key: 'manufacturer', label: t('Производитель')}, {key: 'active', label: t('Состояние'), render: active, search: () => ''}]}/> :
      <DataView state={makers} onRetry={retryMakers} title={t('Производители')} empty={t('Производителей пока нет.')}
        columns={[{key: 'name', label: t('Производитель'), render: r => <strong>{r.name}</strong>}, {key: 'country', label: t('Страна')}, {key: 'active', label: t('Состояние'), render: active, search: () => ''}]}/>}
  </>;
}
