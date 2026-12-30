import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {dateText, today} from '../../utils/format.js';
import {DataView, useResource, Badge} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {Dialog} from '../../components/Dialog.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, status, statusOptions, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';

// Каналы продаж CRM (V10.1.1); функции, чтобы подпись бралась на текущем языке.
const channelLabels = {traditional: () => t('Традиционная розница'), modern: () => t('Сетевая розница'), horeca: () => t('HoReCa'), wholesale: () => t('Опт')};

const channels = {call: t('Звонок'), visit: t('Визит'), meeting: t('Встреча'), email: t('Письмо'), message: t('Сообщение')};

function NextActions({canManage, version}) {
  const [state, retry] = useResource('crm-next-actions:' + version, signal => api('/distribution/interactions/next-actions', {signal}));
  async function done(id) { await api('/distribution/interactions/' + id + '/done', {method: 'POST', body: {}}); retry(); }
  return <DataView state={state} onRetry={retry} title={t('Следующие шаги CRM')} hint={t('Запланированные действия на ближайшие 7 дней и просроченные')}
    rowKey={row => row.item.id} empty={t('Нет запланированных шагов')}
    columns={[
      {key: 'date', label: t('Срок'), render: row => <>{dateText(row.item.nextActionDate)} {row.overdue && <Badge tone="warn">{t('Просрочен')}</Badge>}</>},
      {key: 'partner', label: t('Партнёр'), search: row => row.partner},
      {key: 'action', label: t('Действие'), render: row => row.item.nextAction, search: row => row.item.nextAction},
      ...(canManage ? [{key: 'done', label: t('Действия'), render: row => actionButton(t('Выполнено'), () => done(row.item.id))}] : [])
    ]}/>;
}

function InteractionJournal({partner, canManage, onClose, onChanged}) {
  const [adding, setAdding] = useState(false);
  const [state, retry] = useResource('crm-journal:' + partner.counterpartyId, signal => api('/distribution/partners/' + partner.counterpartyId + '/interactions', {signal}));
  const refresh = () => { retry(); onChanged(); };
  return <><Dialog title={t('Журнал взаимодействий') + ': ' + partner.name} onClose={onClose}
    footer={<button type="button" className="button secondary" onClick={onClose}>{t('Закрыть')}</button>}>
    <DataView state={state} onRetry={retry} title={t('Журнал взаимодействий')} empty={t('Взаимодействий пока нет')}
      toolbar={canManage && actionButton(t('Добавить запись'), () => setAdding(true))}
      columns={[
        {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
        {key: 'channel', label: t('Канал'), render: row => channels[row.channel] || row.channel},
        {key: 'subject', label: t('Тема')},
        {key: 'result', label: t('Результат'), render: row => row.result || '—'},
        {key: 'next', label: t('Следующий шаг'), render: row => row.nextAction
          ? <>{dateText(row.nextActionDate)} — {row.nextAction} {row.nextActionDoneAt ? <Badge tone="ok">{t('Выполнено')}</Badge> : null}</> : '—'}
      ]}/>
  </Dialog>
    {adding && <EnterpriseAction title={t('Новое взаимодействие')} path={'/distribution/partners/' + partner.counterpartyId + '/interactions'}
      onClose={() => setAdding(false)} onSaved={refresh}
      serialize={(values, requestKey) => ({
        date: values.date, channel: values.channel, subject: values.subject, result: values.result || null,
        nextActionDate: values.nextActionDate || null, nextAction: values.nextAction || null, requestKey
      })}>
      <Field label={t('Дата')}><input name="date" type="date" required max={today()} defaultValue={today()}/></Field>
      <Field label={t('Канал')}><select name="channel" defaultValue="call">
        {Object.entries(channels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></Field>
      <Field label={t('Тема')}><input name="subject" required maxLength={200}/></Field>
      <Field label={t('Результат')}><textarea name="result" maxLength={1000}/></Field>
      <Field label={t('Следующий шаг')}><input name="nextAction" maxLength={300}/></Field>
      <Field label={t('Дата следующего шага')}><input name="nextActionDate" type="date" min={today()}/></Field>
    </EnterpriseAction>}
  </>;
}

// V11 (F-020): страницы ERP-списков читают сервер постранично (usePagedList); кнопки действий — по правам роли (erpAbilities),
// сервер проверяет каждое действие повторно. Небольшие справочники (склады, бренды, автопарк) остаются целым списком.
export function PartnerProfilesPage({parties = [], roles = []}) {
  const can = erpAbilities(roles);
  const [draft, setDraft] = useState(null);
  const [journal, setJournal] = useState(null);
  const [crmVersion, setCrmVersion] = useState(0);
  const [role, setRole] = useState('');
  const [state, setState] = useState('');
  const list = usePagedList('/distribution/partners', {sort: 'name_asc', filters: {role, status: state}});
  // Для нового профиля нужен полный список уже оформленных партнёров, а не только текущая страница.
  const choosing = Boolean(draft && !draft.counterpartyId);
  const [existing] = useResource('partner-profile-ids:' + choosing, signal => choosing ? api('/distribution/partners', {signal}) : Promise.resolve([]));
  const profiles = rowsOf(existing);
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Профили партнёров')} rowKey={row => row.counterpartyId}
    empty={activeFilters(role, state) ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => { setRole(''); setState(''); })
      : can.manage ? emptyStep(t('Профилей партнёров пока нет.'), t('Добавить профиль'), () => setDraft({})) : t('Профилей партнёров пока нет.')}
    sortOptions={[['name_asc', t('Название А–Я')], ['name_desc', t('Название Я–А')]]} searchPlaceholder={t('Название, ИНН, контакт или регион')}
    toolbar={<>{can.manage && actionButton(t('Добавить профиль'), () => setDraft({}))}
      <Filters count={activeFilters(role, state)}><FilterSelect label={t('Роль')} value={role} onChange={setRole} options={[['customer', t('Клиент')], ['supplier', t('Поставщик')], ['manufacturer', t('Производитель')]]}/>
      <FilterSelect label={t('Состояние')} value={state} onChange={setState} options={statusOptions(['active', 'suspended', 'closed'])}/></Filters></>}
    columns={[
      {key: 'name', label: t('Название')},
      {key: 'roles', label: t('Роли'), render: row =>
        [row.isCustomer && t('Клиент'), row.isSupplier && t('Поставщик'), row.isManufacturer && t('Производитель')].filter(Boolean).join(', ')},
      {key: 'segment', label: t('Сегмент и канал'), render: row => [row.segment, channelLabels[row.channel]?.()].filter(Boolean).join(', ') || '—'},
      {key: 'paymentTermsDays', label: t('Отсрочка платежа, дней'), numeric: true},
      {key: 'status', label: t('Состояние'), render: row => status(row.status)},
      {key: 'actions', label: t('Действия'), render: row => rowActions(<>
        {actionButton(t('Журнал'), () => setJournal(row))}
        {can.manage && actionButton(t('Изменить'), () => setDraft(row))}
      </>)}
    ]}/>
    <NextActions canManage={can.sales} version={crmVersion}/>
    {journal && <InteractionJournal partner={journal} canManage={can.sales}
      onClose={() => setJournal(null)} onChanged={() => setCrmVersion(v => v + 1)}/>}
    {draft && <EnterpriseAction title={t('Профили партнёров')} method="PUT"
      path={values => '/distribution/partners/' + Number(draft.counterpartyId || values.counterpartyId)}
      onClose={() => setDraft(null)} onSaved={list.retry}
      serialize={values => ({
        isCustomer: Boolean(values.isCustomer), isSupplier: Boolean(values.isSupplier), isManufacturer: Boolean(values.isManufacturer),
        paymentTermsDays: Number(values.paymentTermsDays), creditLimit: values.creditLimit || null,
        status: values.status, note: values.note,
        segment: values.segment || null, channel: values.channel || null, region: values.region || null, address: values.address || null
      })}>
      {draft.counterpartyId ? <p>{draft.name}</p> : <OptionField label={t('Контрагент')} name="counterpartyId"
        options={parties.filter(row => row.active && !profiles.some(profile => profile.counterpartyId === row.id))
          .map(row => [row.id, row.name])}/>}
      <Field label={t('Клиент')}><input name="isCustomer" type="checkbox" defaultChecked={draft.isCustomer}/></Field>
      <Field label={t('Поставщик')}><input name="isSupplier" type="checkbox" defaultChecked={draft.isSupplier}/></Field>
      <Field label={t('Производитель')}><input name="isManufacturer" type="checkbox" defaultChecked={draft.isManufacturer}/></Field>
      <Field label={t('Отсрочка платежа, дней')}><input name="paymentTermsDays" type="number" required min="0" max="365" defaultValue={draft.paymentTermsDays ?? 0}/></Field>
      <Field label={t('Кредитный лимит')}><input name="creditLimit" type="number" min="0" step="0.01" defaultValue={draft.creditLimit ?? ''}/></Field>
      <Field label={t('Состояние')}><select name="status" defaultValue={draft.status ?? 'active'}>
        <option value="active">{t('Активен')}</option>
        <option value="suspended">{t('Приостановлен')}</option>
        <option value="closed">{t('Закрыт')}</option>
      </select></Field>
      <Field label={t('Сегмент клиента')}><select name="segment" defaultValue={draft.segment ?? ''}>
        <option value="">{t('Не присвоен')}</option>
        <option value="A">{t('A — ключевые клиенты')}</option>
        <option value="B">{t('B — основные клиенты')}</option>
        <option value="C">{t('C — прочие клиенты')}</option>
      </select></Field>
      <Field label={t('Канал продаж')}><select name="channel" defaultValue={draft.channel ?? ''}>
        <option value="">{t('Не указан')}</option>
        {Object.entries(channelLabels).map(([value, label]) => <option key={value} value={value}>{label()}</option>)}
      </select></Field>
      <Field label={t('Регион')}><input name="region" maxLength={80} defaultValue={draft.region ?? ''}/></Field>
      <Field label={t('Адрес торговой точки')}><input name="address" maxLength={200} defaultValue={draft.address ?? ''}/></Field>
      <Field label={t('Примечание')}><textarea name="note" maxLength={500} defaultValue={draft.note ?? ''}/></Field>
    </EnterpriseAction>}
  </>;
}
