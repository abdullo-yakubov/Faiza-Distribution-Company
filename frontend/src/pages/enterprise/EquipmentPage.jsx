import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {dateText, today} from '../../utils/format.js';
import {DataView, useResource, Badge} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {LabelDialog, equipmentLabel} from '../../components/WarehouseTools.jsx';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, rowActions, emptyStep} from './shared.jsx';

// Торговое оборудование у клиентов (V10.1.1): установка, возврат, ремонт и списание. Сервер проверяет права и версию.
const equipmentKinds = {fridge: () => t('Холодильник'), showcase: () => t('Витрина'), rack: () => t('Стеллаж'), display: () => t('Дисплей'), other: () => t('Другое')};
const equipmentStatus = {in_stock: () => t('На складе'), installed: () => t('Установлено'), repair: () => t('В ремонте'), written_off: () => t('Списано')};
export function EquipmentPage({parties = [], canManageDistribution, roles = []}) {
  const canManage = canManageDistribution || roles.includes('marketer');
  const [creating, setCreating] = useState(false), [moving, setMoving] = useState(null), [label, setLabel] = useState(null);
  const [branches] = useResource('equipment-branches', signal => canManage ? api('/branches', {signal}) : Promise.resolve([]));
  const [state, retry] = useResource('trade-equipment', async signal => (await api('/distribution/equipment', {signal})).items);
  const [customers] = useResource('equipment-customers', signal => canManage ? api('/distribution/partners?role=customer', {signal}) : Promise.resolve([]));
  return <><DataView state={state} onRetry={retry} title={t('Торговое оборудование')} rowKey={row => row.id}
    empty={canManage ? emptyStep(t('Оборудования пока нет.'), t('Добавить оборудование'), () => setCreating(true)) : t('Оборудования пока нет.')}
    toolbar={canManage && actionButton(t('Добавить оборудование'), () => setCreating(true))}
    columns={[
      {key: 'code', label: t('Инвентарный номер'), search: row => row.code + ' ' + (row.serialNumber || ''),
        render: row => <span><strong className="fz-nowrap">{row.code}</strong><small className="fz-sub fz-nowrap">{row.serialNumber || '—'}</small></span>},
      {key: 'model', label: t('Модель'), search: row => row.model + ' ' + (equipmentKinds[row.kind]?.() || row.kind),
        render: row => <span>{row.model}<small className="fz-sub">{equipmentKinds[row.kind]?.() || row.kind}</small></span>},
      {key: 'branch', label: t('Филиал')},
      {key: 'customer', label: t('Клиент'), render: row => row.customer || '—'},
      {key: 'status', label: t('Состояние'), render: row => <Badge>{equipmentStatus[row.status]?.() || row.status}</Badge>},
      {key: 'installedOn', label: t('Дата установки'), render: row => row.installedOn ? dateText(row.installedOn) : '—'},
      {key: 'actions', label: t('Действия'), render: row => rowActions(<>{actionButton(t('Этикетка'), () => setLabel(equipmentLabel(row, equipmentKinds[row.kind]?.() || row.kind)))}
        {canManage && row.status !== 'written_off' && actionButton(t('Изменить состояние'), () => setMoving(row))}</>)}
    ]}/>
    {label && <LabelDialog label={label} onClose={() => setLabel(null)}/>}
    {creating && <EnterpriseAction title={t('Добавить оборудование')} path="/distribution/equipment" onClose={() => setCreating(false)} onSaved={retry}
      serialize={values => ({...values, branchId: Number(values.branchId), serialNumber: values.serialNumber || null, note: values.note || null})}>
      <Field label={t('Инвентарный номер')}><input name="code" required maxLength={30}/></Field>
      <OptionField name="kind" label={t('Вид')} options={Object.entries(equipmentKinds).map(([value, label]) => [value, label()])}/>
      <Field label={t('Модель')}><input name="model" required maxLength={120}/></Field>
      <Field label={t('Серийный номер')}><input name="serialNumber" maxLength={60}/></Field>
      <OptionField name="branchId" label={t('Филиал')} options={rowsOf(branches).map(b => [b.id, b.name])}/>
      <Field label={t('Примечание')}><textarea name="note" maxLength={500}/></Field>
    </EnterpriseAction>}
    {moving && <EnterpriseAction title={t('Изменить состояние') + ': ' + moving.code} path={'/distribution/equipment/' + moving.id + '/move'} onClose={() => setMoving(null)} onSaved={retry}
      serialize={values => ({action: values.action, version: moving.version, customerId: values.customerId ? Number(values.customerId) : null, date: values.date || null, reason: values.reason || null})}>
      <OptionField name="action" label={t('Действие')} options={(moving.status === 'in_stock' ? [['install', t('Установить у клиента')], ['repair', t('Передать в ремонт')], ['write_off', t('Списать')]]
        : moving.status === 'installed' ? [['return', t('Вернуть на склад')], ['repair', t('Передать в ремонт')]] : [['return', t('Вернуть на склад')], ['write_off', t('Списать')]])}/>
      {moving.status === 'in_stock' && <><OptionField name="customerId" label={t('Клиент')} required={false} options={rowsOf(customers).map(c => [c.counterpartyId, c.name])}/>
        <Field label={t('Дата установки')}><input name="date" type="date" max={today()} defaultValue={today()}/></Field></>}
      <Field label={t('Причина или комментарий')}><textarea name="reason" maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}
