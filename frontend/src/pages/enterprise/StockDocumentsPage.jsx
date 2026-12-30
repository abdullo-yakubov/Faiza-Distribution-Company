import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {dateText} from '../../utils/format.js';
import {DataView, useResource, Tabs} from '../../components/DataView.jsx';
import {EnterpriseAction} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {StockCountDialog} from '../../components/WarehouseTools.jsx';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, stockDocKinds, status, statusOptions, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';

export function StockDocumentsPage({roles = []}) {
  const can = erpAbilities(roles);
  const [action, setAction] = useState(null);
  const [kind, setKind] = useState('');
  const [filter, setFilter] = useState('');
  const [counting, setCounting] = useState(false);
  const [warehouses] = useResource('count-warehouses', signal => can.warehouse ? api('/distribution/warehouses', {signal}) : Promise.resolve([]));
  const list = usePagedList('/distribution/stock-documents', {sort: 'id_desc', filters: {kind, status: filter}});
  return <>
    <Tabs label={t('Вид документа')} value={kind} onChange={setKind} tabs={[['', t('Все')], ...Object.entries(stockDocKinds)]}/>
    <DataView state={list.state} onRetry={list.retry} paged={list} title={t('Складские документы')} hint={t('Приёмка, перемещение, списание и инвентаризация. Проведённый документ исправляется сторно.')}
      empty={filter ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setFilter('')) : t('Документов этого вида нет.')} searchPlaceholder={t('Номер или основание')}
      sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')]]}
      toolbar={<>{can.warehouse && actionButton(t('Новая инвентаризация'), () => setCounting(true))}
        <Filters count={activeFilters(filter)}><FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(['draft', 'posted', 'in_transit', 'received', 'cancelled', 'reversed'])}/></Filters></>}
      columns={[
        {key: 'number', label: t('Номер'), render: r => <strong className="fz-nowrap">{r.number}</strong>},
        {key: 'date', label: t('Дата'), render: r => dateText(r.date)},
        {key: 'kind', label: t('Вид'), render: r => stockDocKinds[r.kind] || r.kind},
        {key: 'status', label: t('Состояние'), render: r => status(r.status)},
        {key: 'lines', label: t('Строк'), numeric: true},
        {key: 'reason', label: t('Основание')},
        ...(can.warehouse ? [{key: 'actions', label: t('Действия'), render: row => rowActions(<>
          {row.status === 'draft' && actionButton(t('Провести'), () => setAction({kind: 'post', row, title: t('Провести')}))}
          {row.status === 'draft' && actionButton(t('Отменить'), () => setAction({kind: 'cancel', row, title: t('Отменить')}))}
          {row.status === 'in_transit' && actionButton(t('Принять'), () => setAction({kind: 'receive', row, title: t('Принять')}))}
        </>)}] : [])
      ]}/>
    {action && <EnterpriseAction title={action.title} path={'/distribution/stock-documents/' + action.row.id + '/' + action.kind}
      onClose={() => setAction(null)} onSaved={list.retry} serialize={action.kind === 'cancel' ? values => values : undefined}>
      <p>{action.row.number}</p>
      {action.kind === 'cancel' && <Field label={t('Причина')}><textarea name="reason" required minLength={3} maxLength={500}/></Field>}
    </EnterpriseAction>}
    {counting && <StockCountDialog warehouses={rowsOf(warehouses).filter(w => w.active !== false)} onClose={() => setCounting(false)} onSaved={list.retry}/>}
  </>;
}
