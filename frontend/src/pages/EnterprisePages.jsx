import React, {useState} from 'react';
import {ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine} from 'recharts';
import {api} from '../services/api.js';
import {money, dateText, monthStart, today} from '../utils/format.js';
import {DataView, useResource, Tabs, Badge, quantity} from '../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../components/EnterpriseAction.jsx';
import {Field} from '../components/ui.jsx';
import {Dialog} from '../components/Dialog.jsx';
import {usePagedList} from '../hooks/usePagedList.js';
import {erpAbilities} from '../app/erpAccess.js';
import {LabelDialog, StockCountDialog, lotLabel, equipmentLabel} from '../components/WarehouseTools.jsx';
import {t} from '../i18n/index.js';

// Каналы продаж CRM (V10.1.1); функции, чтобы подпись бралась на текущем языке.
const channelLabels = {traditional: () => t('Традиционная розница'), modern: () => t('Сетевая розница'), horeca: () => t('HoReCa'), wholesale: () => t('Опт')};

const rowsOf = state => Array.isArray(state.data) ? state.data : [];
const actionButton = (label, run) => <button type="button" className="button secondary" onClick={run}>{label}</button>;

const active = row => row.active === false ? <Badge tone="muted">{t('Отключён')}</Badge> : <Badge tone="ok">{t('Активен')}</Badge>;
const stockDocKinds = {receipt: t('Приёмка'), transfer: t('Перемещение'), writeoff: t('Списание'), count: t('Инвентаризация'), state_change: t('Смена состояния')};
const docStatus = {
  draft: [t('Черновик'), 'muted'], posted: [t('Проведён'), 'ok'], in_transit: [t('В пути'), 'info'], received: [t('Получен'), 'ok'],
  cancelled: [t('Отменён'), 'muted'], reversed: [t('Сторнирован'), 'warn'], ordered: [t('Заказан'), 'info'], partial: [t('Частично получен'), 'warn'], closed: [t('Закрыт'), 'muted'],
  // V11 (F-018): состояния заказа клиента и рейса — те же коды, что в DocumentStates (Application).
  confirmed: [t('Подтверждён'), 'info'], reserved: [t('Зарезервирован'), 'info'], picking: [t('Комплектуется'), 'info'],
  partially_shipped: [t('Частично отгружен'), 'warn'], shipped: [t('Отгружен'), 'ok'], delivered: [t('Доставлен'), 'ok'],
  planned: [t('Запланирован'), 'muted'], loading: [t('Загрузка'), 'info'], in_progress: [t('В рейсе'), 'info'], completed: [t('Завершён'), 'ok'],
  active: [t('Активен'), 'ok'], suspended: [t('Приостановлен'), 'warn']
};
const status = value => { const [label, tone] = docStatus[value] || [value, 'neutral']; return <Badge tone={tone}>{label}</Badge>; };
const statusOptions = codes => codes.map(code => [code, docStatus[code][0]]);
// Отгрузка: «posted» — товар списан со склада и находится у водителя или ждёт рейса.
const shipmentStatus = {posted: [t('В доставке'), 'info'], delivered: [t('Доставлено'), 'ok'], returned: [t('Возвращено'), 'warn']};
const shipmentBadge = value => { const [label, tone] = shipmentStatus[value] || [value, 'neutral']; return <Badge tone={tone}>{label}</Badge>; };
const units = {pcs: t('шт.'), kg: t('кг'), l: t('л'), m: t('м'), pack: t('уп.')};
const unit = code => units[code] || code || '—';
const stockStates = {available: t('Доступен'), quarantine: t('Карантин'), blocked: t('Заблокирован')};
const expiryBadge = {expired: [t('Просрочена'), 'danger'], expiring: [t('Срок истекает'), 'warn'], ok: [t('В сроке'), 'ok'], none: [t('Без срока'), 'muted']};

const channels = {call: t('Звонок'), visit: t('Визит'), meeting: t('Встреча'), email: t('Письмо'), message: t('Сообщение')};

// Фильтр серверного списка: пустое значение — «все».
function FilterSelect({label, value, onChange, options, all = t('Все')}) {
  return <label className="fz-inline-select"><span>{label}</span>
    <select aria-label={typeof label==='string'?label:undefined} value={value} onChange={event => onChange(event.target.value)}>
      <option value="">{all}</option>
      {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>;
}
const rowActions = children => <div className="fz-row-actions">{children}</div>;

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
    sortOptions={[['name_asc', t('Название А–Я')], ['name_desc', t('Название Я–А')]]} searchPlaceholder={t('Название, ИНН, контакт или регион')}
    toolbar={<>{can.manage && actionButton(t('Добавить профиль'), () => setDraft({}))}
      <FilterSelect label={t('Роль')} value={role} onChange={setRole} options={[['customer', t('Клиент')], ['supplier', t('Поставщик')], ['manufacturer', t('Производитель')]]}/>
      <FilterSelect label={t('Состояние')} value={state} onChange={setState} options={statusOptions(['active', 'suspended', 'closed'])}/></>}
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

function OrderDraft({sale, onClose, onSaved}) {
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
    empty={t('Заказов пока нет.')}
    sortOptions={[['date_desc', t('Сначала новые')], ['date_asc', t('Сначала старые')], ['amount_desc', t('Сумма по убыванию')], ['amount_asc', t('Сумма по возрастанию')]]}
    toolbar={<>{can.sales && actionButton(t('Новый заказ клиента'), () => setCreating(true))}
      <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(salesOrderStates)}/></>}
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

// Подтверждение доставки: логист или водитель фиксирует, кто принял товар.
function DeliverDialog({shipment, onClose, onSaved}) {
  return <EnterpriseAction title={t('Подтвердить доставку')} path={'/distribution/shipments/' + shipment.id + '/deliver'}
    onClose={onClose} onSaved={onSaved} serialize={values => ({receivedByName: values.receivedByName, note: values.note || null})}>
    <p>{shipment.number}</p>
    <Field label={t('Кто принял товар')}><input name="receivedByName" required maxLength={120} autoComplete="off"/></Field>
    <Field label={t('Примечание')}><textarea name="note" maxLength={500}/></Field>
  </EnterpriseAction>;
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
    searchPlaceholder={t('Номер отгрузки, заказа или клиент')} empty={t('Отгрузок пока нет.')}
    sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')], ['amount_desc', t('Сумма по убыванию')], ['amount_asc', t('Сумма по возрастанию')]]}
    toolbar={<>
      <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={Object.entries(shipmentStatus).map(([code, [label]]) => [code, label])}/>
      <label className="fz-inline-select"><input type="checkbox" checked={unassigned} onChange={event => setUnassigned(event.target.checked)}/><span>{t('Без рейса')}</span></label></>}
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
    empty={t('Возвратов пока нет.')}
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

// ---------- Логистика ----------

function Fleet({writable}) {
  const [creating, setCreating] = useState(false);
  const [state, retry] = useResource('fleet-vehicles', signal => api('/distribution/vehicles', {signal}));
  const [branches] = useResource('fleet-branches', signal =>
    writable ? api('/branches?active=true', {signal}) : Promise.resolve([]));
  return <><DataView state={state} onRetry={retry} title={t('Автопарк')}
    toolbar={writable && actionButton(t('Добавить автомобиль'), () => setCreating(true))}
    columns={[
      {key: 'plateNumber', label: t('Госномер')},
      {key: 'model', label: t('Модель')},
      {key: 'capacityKg', label: t('Грузоподъёмность, кг'), numeric: true, render: row => quantity(row.capacityKg)},
      {key: 'active', label: t('Состояние'), render: active}
    ]}/>
    {creating && <EnterpriseAction title={t('Добавить автомобиль')} path="/distribution/vehicles"
      onClose={() => setCreating(false)} onSaved={retry} serialize={({refrigerated, ...values}) => ({
        ...values, branchId: Number(values.branchId), refrigerated: Boolean(refrigerated)
      })}>
      {branches.status === 'error' && <p className="error" role="alert">{branches.error.message}</p>}
      <OptionField name="branchId" label={t('Филиал')} options={rowsOf(branches).map(row => [row.id, row.name])}/>
      <Field label={t('Госномер')}><input name="plateNumber" required maxLength={24}/></Field>
      <Field label={t('Модель')}><input name="model" required maxLength={120}/></Field>
      <Field label={t('Грузоподъёмность, кг')}><input name="capacityKg" type="number" min="0.001" step="0.001" required/></Field>
      <Field label={t('Рефрижератор')}><input name="refrigerated" type="checkbox"/></Field>
    </EnterpriseAction>}
  </>;
}

function TripDraft({onClose, onSaved}) {
  const [vehicleId, setVehicleId] = useState('');
  const [vehicles] = useResource('trip-vehicles', signal => api('/distribution/vehicles', {signal}));
  const [drivers] = useResource('trip-drivers', signal => api('/distribution/drivers', {signal}));
  const vehicle = rowsOf(vehicles).find(row => String(row.id) === vehicleId);
  const error = vehicles.error || drivers.error;
  return <EnterpriseAction title={t('Создать рейс')} path="/distribution/trips" onClose={onClose} onSaved={onSaved}
    serialize={(values, requestKey) => ({...values, vehicleId: Number(vehicleId), driverId: Number(values.driverId), requestKey})}>
    {error && <p className="error" role="alert">{error.message}</p>}
    <Field label={t('Автомобиль')}><select required value={vehicleId} onChange={e => setVehicleId(e.target.value)}>
      <option value="">{t('Выберите')}</option>
      {rowsOf(vehicles).filter(row => row.active).map(row => <option value={row.id} key={row.id}>{row.plateNumber} · {row.model}</option>)}
    </select></Field>
    <OptionField key={vehicleId} name="driverId" label={t('Водитель')} options={rowsOf(drivers)
      .filter(row => row.active && row.branchId === vehicle?.branchId).map(row => [row.id, row.fullName])}/>
    <Field label={t('Дата')}><input name="date" type="date" required defaultValue={today()}/></Field>
    <Field label={t('Маршрут')}><input name="route" required maxLength={250}/></Field>
  </EnterpriseAction>;
}

// Переходы рейса повторяют DocumentStates["trip"]; сервер проверяет их сам и отвечает 409 с русским текстом.
const tripNext = {planned: ['loading', 'cancelled'], loading: ['in_progress', 'planned', 'cancelled'], in_progress: ['completed']};
const tripActions = {loading: t('Начать загрузку'), in_progress: t('Выезд'), completed: t('Завершить рейс'), planned: t('Вернуть в план'), cancelled: t('Отменить рейс')};
const tripStates = ['planned', 'loading', 'in_progress', 'completed', 'cancelled'];

// Состав рейса: отгрузки в рейсе и свободные отгрузки; состав меняется только до выезда (TripRules.LoadEditable).
function TripLoad({trip, can, onClose, onChanged, onDeliver}) {
  const editable = can.logistics && ['planned', 'loading'].includes(trip.status);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inTrip, retryInTrip] = useResource('trip-load:' + trip.id + ':' + version, async signal =>
    (await api('/distribution/shipments?' + new URLSearchParams({tripId: String(trip.id), pageSize: '100'}), {signal})).items);
  const [free, retryFree] = useResource('trip-free:' + trip.id + ':' + version + ':' + editable, async signal => editable
    ? (await api('/distribution/shipments?' + new URLSearchParams({status: 'posted', unassigned: 'true', pageSize: '100'}), {signal})).items : []);
  async function change(method, shipmentId) {
    setBusy(true); setError('');
    try { await api('/distribution/trips/' + trip.id + '/shipments/' + shipmentId, {method}); setVersion(v => v + 1); onChanged(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }
  const button = (label, run) => <button type="button" className="button secondary" disabled={busy} onClick={run}>{label}</button>;
  const base = [
    {key: 'number', label: t('Отгрузка'), render: row => <strong className="fz-nowrap">{row.number}</strong>},
    {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
    {key: 'weightKg', label: t('Вес, кг'), numeric: true, render: row => quantity(row.weightKg)}
  ];
  return <Dialog title={t('Состав рейса') + ': ' + trip.number} busy={busy} onClose={onClose}
    footer={<button type="button" className="button secondary" onClick={onClose}>{t('Закрыть')}</button>}>
    <p className="muted">{trip.route} · {dateText(trip.date)} · {t('Загрузка')} {quantity(trip.loadKg ?? 0)} / {quantity(trip.capacityKg ?? 0)} {t('кг')}</p>
    {error && <p className="error" role="alert">{error}</p>}
    <DataView state={inTrip} onRetry={retryInTrip} title={t('Отгрузки в рейсе')} empty={t('В рейсе нет отгрузок.')}
      columns={[...base, {key: 'status', label: t('Состояние'), render: row => shipmentBadge(row.status)},
        {key: 'actions', label: t('Действия'), render: row => rowActions(<>
          {editable && button(t('Убрать из рейса'), () => change('DELETE', row.id))}
          {can.logistics && trip.status === 'in_progress' && row.status === 'posted' && button(t('Подтвердить доставку'), () => onDeliver(row))}
        </>)}]}/>
    {editable && <DataView state={free} onRetry={retryFree} title={t('Отгрузки без рейса')} hint={t('Сервер проверит филиал, грузоподъёмность и температурный режим.')}
      empty={t('Свободных отгрузок нет.')}
      columns={[...base, {key: 'actions', label: t('Действия'), render: row => button(t('Добавить в рейс'), () => change('POST', row.id))}]}/>}
  </Dialog>;
}

export function LogisticsPage({roles = []}) {
  const can = erpAbilities(roles);
  const [tab, setTab] = useState('trips');
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState('');
  const [move, setMove] = useState(null);
  const [load, setLoad] = useState(null);
  const [delivering, setDelivering] = useState(null);
  const list = usePagedList('/distribution/trips', {filters: {status: filter}, map: ({trip, ...stats}) => ({...trip, ...stats})});
  return <><Tabs label={t('Логистика')} value={tab} onChange={setTab} tabs={[['trips', t('Рейсы')], ['fleet', t('Автопарк')]]}/>
    {tab === 'fleet' ? <Fleet writable={can.logistics}/> :
    <DataView state={list.state} onRetry={list.retry} paged={list} title={t('Рейсы')} searchPlaceholder={t('Номер рейса или маршрут')}
      hint={t('Планирование → загрузка → выезд → доставка каждой отгрузки → завершение рейса.')} empty={t('Рейсов пока нет.')}
      toolbar={<>{can.logistics && actionButton(t('Создать рейс'), () => setCreating(true))}
        <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(tripStates)}/></>}
      columns={[
        {key: 'number', label: t('Номер'), render: row => <strong className="fz-nowrap">{row.number}</strong>},
        {key: 'route', label: t('Маршрут')},
        {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
        {key: 'shipments', label: t('Доставки'), numeric: true, render: row => row.delivered + ' / ' + row.shipments},
        {key: 'loadKg', label: t('Загрузка, кг'), numeric: true, render: row => quantity(row.loadKg ?? 0) + ' / ' + quantity(row.capacityKg ?? 0)},
        {key: 'status', label: t('Состояние'), render: row => status(row.status)},
        {key: 'actions', label: t('Действия'), render: row => rowActions(<>
          {actionButton(t('Состав рейса'), () => setLoad(row))}
          {can.logistics && (tripNext[row.status] || []).map(target => <button key={target} type="button" className="button secondary"
            onClick={() => setMove({trip: row, target})}>{tripActions[target]}</button>)}
        </>)}
      ]}/>}
    {creating && <TripDraft onClose={() => setCreating(false)} onSaved={list.retry}/>}
    {load && <TripLoad trip={load} can={can} onClose={() => setLoad(null)} onChanged={list.retry}
      onDeliver={shipment => { setLoad(null); setDelivering(shipment); }}/>}
    {delivering && <DeliverDialog shipment={delivering} onClose={() => setDelivering(null)} onSaved={list.retry}/>}
    {move && <EnterpriseAction title={tripActions[move.target]} path={'/distribution/trips/' + move.trip.id + '/status'}
      onClose={() => setMove(null)} onSaved={list.retry}
      serialize={values => ({status: move.target, odometer: values.odometer ? Number(values.odometer) : null, note: values.note || null})}>
      <p>{move.trip.number} · {move.trip.route}</p>
      {['in_progress', 'completed'].includes(move.target) && <Field label={t('Показание одометра, км')}><input name="odometer" type="number" min="0" step="1" inputMode="numeric"/></Field>}
      {move.target === 'completed' && <p className="muted">{t('Рейс завершается, когда каждая отгрузка доставлена или возвращена.')}</p>}
      <Field label={t('Примечание')}><textarea name="note" maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}

export function MarketingPage({currency = 'TJS', roles = []}) {
  const can = erpAbilities(roles);
  const [creating, setCreating] = useState(false);
  const [branches] = useResource('campaign-branches', signal =>
    can.marketing ? api('/branches', {signal}) : Promise.resolve([]));
  const [state, retry] = useResource('marketing-campaigns', async signal =>
    (await api('/distribution/campaigns', {signal})).map(({campaign, ...stats}) => ({...campaign, ...stats})));
  return <><DataView state={state} onRetry={retry} title={t('Маркетинг')}
    toolbar={can.marketing && actionButton(t('Создать кампанию'), () => setCreating(true))}
    columns={[
      {key: 'name', label: t('Название')},
      {key: 'startDate', label: t('Период'), render: row => dateText(row.startDate) + ' — ' + dateText(row.endDate)},
      {key: 'budget', label: t('Бюджет'), numeric: true, render: row => money(row.budget) + ' ' + currency},
      {key: 'spent', label: t('Расходы'), numeric: true, render: row => money(row.spent) + ' ' + currency},
      {key: 'status', label: t('Состояние'), render: row => status(row.status)}
    ]}/>
    {creating && <EnterpriseAction title={t('Создать кампанию')} path="/distribution/campaigns"
      onClose={() => setCreating(false)} onSaved={retry} serialize={(values, requestKey) => ({
        ...values, branchId: Number(values.branchId), requestKey
      })}>
      <Field label={t('Название')}><input name="name" required maxLength={200}/></Field>
      <OptionField name="kind" label={t('Вид')} options={[
        ['promotion', t('Акция')], ['tasting', t('Дегустация')], ['merchandising', t('Мерчендайзинг')],
        ['brand_promotion', t('Продвижение бренда')], ['advertising', t('Реклама')]
      ]}/>
      <Field label={t('С')}><input name="startDate" type="date" required defaultValue={today()}/></Field>
      <Field label={t('По')}><input name="endDate" type="date" required defaultValue={today()}/></Field>
      {branches.status === 'error' && <p className="error" role="alert">{branches.error.message}</p>}
      <OptionField name="branchId" label={t('Филиал')}
        options={rowsOf(branches).filter(branch => branch.active).map(branch => [branch.id, branch.name])}/>
      <Field label={t('Бюджет')}><input name="budget" type="number" min="0" step="0.01" required/></Field>
    </EnterpriseAction>}
  </>;
}

// ---------- Склад (F-019) ----------

export function ProductsPage({roles = []}) {
  const can = erpAbilities(roles);
  const [creating, setCreating] = useState(false);
  const [activeOnly, setActiveOnly] = useState('');
  const list = usePagedList('/distribution/products', {sort: 'name_asc', filters: {active: activeOnly}});
  return <><DataView state={list.state} onRetry={list.retry} paged={list} title={t('Каталог товаров')} hint={t('Карточки товаров с брендом, категорией и условиями хранения.')}
    sortOptions={[['name_asc', t('Название А–Я')], ['name_desc', t('Название Я–А')], ['sku_asc', t('Артикул по возрастанию')], ['sku_desc', t('Артикул по убыванию')]]}
    toolbar={<>{can.manage && actionButton(t('Создать товар'), () => setCreating(true))}
      <FilterSelect label={t('Состояние')} value={activeOnly} onChange={setActiveOnly} options={[['true', t('Активен')], ['false', t('Отключён')]]}/></>}
    empty={t('Товаров пока нет. Карточки создаёт менеджер или администратор.')} searchPlaceholder={t('Артикул, название или штрихкод')}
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
    empty={below ? t('Товаров ниже минимального запаса нет.') : t('Остатков нет. Они появятся после проведения приёмки.')} rowKey={r => r.warehouseId + ':' + r.productId}
    searchPlaceholder={t('Товар или артикул')}
    sortOptions={[['product_asc', t('Товар А–Я')], ['product_desc', t('Товар Я–А')], ['available_asc', t('Сначала меньший остаток')], ['available_desc', t('Сначала больший остаток')]]}
    toolbar={<><WarehousePicker warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} all/>
      <label className="fz-inline-select"><input type="checkbox" checked={below} onChange={event => setBelow(event.target.checked)}/><span>{t('Ниже минимума')}</span></label></>}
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
    empty={horizon ? t('Партий с истекающим сроком нет.') : t('На выбранном складе партий нет.')} rowKey={r => r.balanceId} searchPlaceholder={t('Товар или партия')}
    toolbar={<><WarehousePicker warehouses={warehouses} value={chosen} onChange={setWarehouseId}/>
      <FilterSelect label={t('Срок годности')} value={horizon} onChange={setHorizon} all={t('Все партии')}
        options={[['0', t('Просроченные')], ['30', t('Истекают в 30 дней')], ['90', t('Истекают в 90 дней')]]}/></>}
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
    empty={t('Активных резервов нет.')} searchPlaceholder={t('Заказ, клиент, товар или партия')}
    toolbar={<WarehousePicker warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} all/>}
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
      empty={t('Документов этого вида нет.')} searchPlaceholder={t('Номер или основание')}
      sortOptions={[['id_desc', t('Сначала новые')], ['date_desc', t('По дате, новые')], ['date_asc', t('По дате, старые')]]}
      toolbar={<>{can.warehouse && actionButton(t('Новая инвентаризация'), () => setCounting(true))}
        <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(['draft', 'posted', 'in_transit', 'received', 'cancelled', 'reversed'])}/></>}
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
      <FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(['draft', 'ordered', 'partial', 'received', 'cancelled'])}/></>}
    empty={t('Заказов поставщикам пока нет.')} searchPlaceholder={t('Номер заказа или поставщик')}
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

export function BanksPage({canManageBanks}) {
  const [account, setAccount] = useState(null);
  const [state, retry] = useResource('bank-accounts', signal => api('/finance/bank-accounts', {signal}));
  return <><DataView state={state} onRetry={retry} title={t('Банковские счета')} hint={t('Остаток рассчитан сервером на сегодняшнюю дату по проведённым банковским операциям.')}
    empty={t('Банковских счетов пока нет. Счета открывает бухгалтер или администратор.')} searchPlaceholder={t('Банк, счёт или филиал')}
    columns={[
      {key: 'name', label: t('Счёт'), render: r => <><strong>{r.name}</strong><small className="fz-sub">{r.number}</small></>, search: r => r.name + ' ' + r.number},
      {key: 'bank', label: t('Банк')},
      {key: 'branch', label: t('Филиал')},
      {key: 'currency', label: t('Валюта')},
      {key: 'balance', label: t('Остаток'), numeric: true, render: r => <strong className="fz-money">{money(r.balance)} {r.currency}</strong>, search: () => ''},
      {key: 'active', label: t('Состояние'), render: r => r.active === false ? <Badge tone="muted">{t('Закрыт')}</Badge> : <Badge tone="ok">{t('Открыт')}</Badge>, search: () => ''},
      ...(canManageBanks ? [{key: 'actions', label: t('Действия'), render: row => row.active &&
        <button type="button" className="button secondary" aria-label={t('Провести банковскую операцию') + ': ' + row.name} title={t('Провести банковскую операцию')} onClick={() => setAccount(row)}>{t('Провести')}</button>}] : [])
    ]}/>
    {account && <EnterpriseAction title={t('Провести банковскую операцию')} path="/finance/bank-transactions"
      onClose={() => setAccount(null)} onSaved={retry}
      serialize={(values, requestKey) => ({...values, bankAccountId: account.id, requestKey})}>
      <p>{account.name} · {account.currency}</p>
      <OptionField name="kind" label={t('Вид')} options={[
        ['receipt', t('Поступление')], ['payment', t('Расход')], ['fee', t('Комиссия')]
      ]}/>
      <Field label={t('Дата')}><input name="date" type="date" required defaultValue={today()} max={today()}/></Field>
      <Field label={t('Сумма')}><input name="amount" type="number" required min="0.01" step="0.01"/></Field>
      <Field label={t('Назначение платежа')}><textarea name="description" required maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}

function PaymentCalendar({currency, writable}) {
  const [editing, setEditing] = useState(false);
  const [state, retry] = useResource('payment-calendar', async signal =>
    (await api('/finance/planned-payments', {signal})).map(({payment, overdue}) => ({...payment, overdue})));
  const [branches] = useResource('calendar-branches', signal =>
    writable ? api('/branches?active=true', {signal}) : Promise.resolve([]));
  return <><DataView state={state} onRetry={retry} title={t('Платёжный календарь')}
    toolbar={writable && actionButton(t('Запланировать платёж'), () => setEditing(true))}
    columns={[
      {key: 'date', label: t('Дата'), render: row => dateText(row.date)},
      {key: 'description', label: t('Назначение платежа')},
      {key: 'direction', label: t('Направление'), render: row => row.direction === 'inflow' ? t('Поступление') : t('Расход')},
      {key: 'amount', label: t('Сумма'), numeric: true, render: row => money(row.amount) + ' ' + currency},
      {key: 'status', label: t('Состояние'), render: row => row.overdue ? <Badge tone="danger">{t('Просрочен')}</Badge> : status(row.status)}
    ]}/>
    {editing && <EnterpriseAction title={t('Запланировать платёж')} path="/finance/planned-payments"
      onClose={() => setEditing(false)} onSaved={retry}
      serialize={(values, requestKey) => ({...values, branchId: Number(values.branchId), requestKey})}>
      {branches.status === 'error' && <p className="error" role="alert">{branches.error.message}</p>}
      <OptionField name="branchId" label={t('Филиал')} options={rowsOf(branches).map(row => [row.id, row.name])}/>
      <OptionField name="direction" label={t('Направление')} options={[['inflow', t('Поступление')], ['outflow', t('Расход')]]}/>
      <Field label={t('Дата')}><input name="date" type="date" required defaultValue={today()}/></Field>
      <Field label={t('Сумма')}><input name="amount" type="number" required min="0.01" step="0.01"/></Field>
      <Field label={t('Назначение платежа')}><textarea name="description" required maxLength={500}/></Field>
    </EnterpriseAction>}
  </>;
}

// V10.1 (M14): сценарии финансового плана. Прогноз строится сервером на фактическом остатке (IBalanceService)
// и плановых движениях; коэффициенты сценария ничего не проводят. Цвета — фиксированный порядок --scenario-N.
const scenarioColor = index => 'var(--scenario-' + (index % 3 + 1) + ')';
const scenarioDash = ['', '6 3', '2 3'];

function ScenarioPanel({currency, writable}) {
  const [days, setDays] = useState(30);
  const [editing, setEditing] = useState(null);
  const [state, retry] = useResource('scenarios:' + days, signal => api('/finance/scenarios/compare?days=' + days, {signal}));
  const data = state.data;
  const rows = data ? data.scenarios.map((p, index) => ({...p, index, id: p.scenario.id})) : [];
  const chart = rows.length ? rows[0].days.map((day, i) => Object.fromEntries([['date', day.date], ...rows.map(p => [p.scenario.code, Number(p.days[i].balance)]), ...rows.map(p => [p.scenario.code + 'Exact', p.days[i].balance])])) : [];
  const toolbar = <div className="fz-range">
    <label><span>{t('Горизонт')}</span><select aria-label={t('Горизонт')} value={days} onChange={e => setDays(Number(e.target.value))}>{[14, 30, 60, 90].map(n => <option key={n} value={n}>{n} {t('дн.')}</option>)}</select></label>
  </div>;
  return <>
    {data && <section className="panel chart-panel">
      <div className="panel-heading"><div><h2>{t('Прогноз остатка по сценариям')}</h2>
        <p>{t('Фактический остаток')}: {money(data.actual.total)} {currency}. {t('Сценарный прогноз, а не фактический остаток.')}</p></div></div>
      <div className="chart" role="img" aria-label={t('Прогноз остатка по сценариям')}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{width: 320, height: 240}}>
          <LineChart data={chart} margin={{top: 10, right: 15, bottom: 0, left: 15}}>
            <CartesianGrid vertical={false} stroke="var(--border)"/>
            <XAxis dataKey="date" tickFormatter={d => dateText(d).slice(0, 5)} tick={{fontSize: 12, fill: 'var(--muted)'}}/>
            <YAxis tickFormatter={n => Math.abs(n) >= 1000 ? n / 1000 + ' ' + t('тыс.') : n} tick={{fontSize: 12, fill: 'var(--muted)'}}/>
            <ReferenceLine y={0} stroke="var(--danger)" strokeDasharray="4 4"/>
            <Tooltip labelFormatter={dateText} formatter={(value, name, item) => [money(item.payload[name + 'Exact']) + ' ' + currency, rows.find(p => p.scenario.code === name)?.scenario.name ?? name]}
              contentStyle={{background: 'var(--panel)', color: 'var(--text)', borderColor: 'var(--border)', borderRadius: 10}}/>
            <Legend formatter={name => <span style={{color: 'var(--text)'}}>{rows.find(p => p.scenario.code === name)?.scenario.name ?? name}</span>}/>
            {rows.map(p => <Line key={p.scenario.code} type="monotone" dataKey={p.scenario.code} stroke={scenarioColor(p.index)} strokeWidth={2} strokeDasharray={scenarioDash[p.index % 3]} dot={false} activeDot={{r: 4}} isAnimationActive={false}/>)}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>}
    <DataView state={{...state, data: rows}} onRetry={retry} title={t('Сравнение сценариев')} toolbar={toolbar}
      hint={t('Коэффициенты применяются к плановым платежам и ожидаемым погашениям долгов. Проводки не создаются.')}
      empty={t('Сценарии не заданы.')}
      columns={[
        {key: 'name', label: t('Сценарий'), render: p => <strong><i className="fz-swatch" style={{background: scenarioColor(p.index)}} aria-hidden="true"/> {p.scenario.name}</strong>, search: p => p.scenario.name},
        {key: 'factors', label: t('Коэффициенты'), render: p => t('поступления') + ' ×' + p.scenario.inflowFactor + ', ' + t('расходы') + ' ×' + p.scenario.outflowFactor, search: () => ''},
        {key: 'inflow', label: t('Поступления'), numeric: true, render: p => money(p.inflow) + ' ' + currency, search: () => ''},
        {key: 'outflow', label: t('Расходы'), numeric: true, render: p => money(p.outflow) + ' ' + currency, search: () => ''},
        {key: 'closing', label: t('Остаток на конец'), numeric: true, render: p => <span className={String(p.closing).startsWith('-') ? 'fz-negative' : ''}>{money(p.closing)} {currency}</span>, search: () => ''},
        {key: 'minimum', label: t('Минимум'), numeric: true, render: p => <span className={String(p.minimum).startsWith('-') ? 'fz-negative' : ''}>{money(p.minimum)} {currency}</span>, search: () => ''},
        {key: 'gap', label: t('Кассовый разрыв'), render: p => p.firstGap ? <Badge tone="danger">{t('с')} {dateText(p.firstGap)}</Badge> : <Badge tone="ok">{t('Нет')}</Badge>, search: () => ''},
        ...(writable ? [{key: 'edit', label: t('Действия'), render: p => actionButton(t('Изменить'), () => setEditing(p.scenario)), search: () => ''}] : [])
      ]}/>
    {editing && <EnterpriseAction title={t('Коэффициенты сценария')} method="PUT" path={'/finance/scenarios/' + editing.id}
      onClose={() => setEditing(null)} onSaved={retry} serialize={values => ({...values, note: values.note || null})}>
      <Field label={t('Название')}><input name="name" required maxLength={120} defaultValue={editing.name}/></Field>
      <Field label={t('Коэффициент поступлений')}><input name="inflowFactor" type="number" required min="0" max="5" step="0.0001" defaultValue={editing.inflowFactor}/></Field>
      <Field label={t('Коэффициент расходов')}><input name="outflowFactor" type="number" required min="0" max="5" step="0.0001" defaultValue={editing.outflowFactor}/></Field>
      <Field label={t('Комментарий')}><textarea name="note" maxLength={500} defaultValue={editing.note || ''}/></Field>
    </EnterpriseAction>}
  </>;
}

export function BudgetsPage({currency = 'TJS', canManageTreasury}) {
  const [tab, setTab] = useState('budget');
  const [range, setRange] = useState({from: monthStart(), to: today()});
  const [state, retry] = useResource('plan-fact:' + range.from + ':' + range.to, signal => api('/finance/plan-fact?' + new URLSearchParams(range), {signal}));
  const toolbar = <div className="fz-range">
    <label><span>{t('С')}</span><input type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange({...range, from: e.target.value})}/></label>
    <label><span>{t('По')}</span><input type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange({...range, to: e.target.value})}/></label>
  </div>;
  return <><Tabs label={t('Бюджеты')} value={tab} onChange={setTab}
    tabs={[[ 'budget', t('План и факт по статьям')], ['calendar', t('Платёжный календарь')], ['scenarios', t('Сценарии')]]}/>
    {tab === 'scenarios' ? <ScenarioPanel currency={currency} writable={canManageTreasury}/> : tab === 'calendar' ? <PaymentCalendar currency={currency} writable={canManageTreasury}/> :
    <DataView state={state} onRetry={retry} title={t('План и факт по статьям')} toolbar={toolbar}
    hint={t('Факт включает проведённые кассовые и банковские операции по категории бюджета.')}
    empty={t('Бюджеты на выбранные месяцы не заданы.')} rowKey={r => r.month + ':' + r.categoryId + ':' + (r.branchId ?? '')}
    columns={[
      {key: 'month', label: t('Месяц'), render: r => dateText(r.month).slice(3)},
      {key: 'category', label: t('Статья'), render: r => <strong>{r.category}</strong>},
      {key: 'type', label: t('Направление'), render: r => r.type === 'income' ? t('Приход') : t('Расход'), search: r => r.type === 'income' ? t('Приход') : t('Расход')},
      {key: 'plan', label: t('План'), numeric: true, render: r => money(r.plan) + ' ' + currency, search: () => ''},
      {key: 'fact', label: t('Факт'), numeric: true, render: r => money(r.fact) + ' ' + currency, search: () => ''},
      {key: 'variance', label: t('Отклонение'), numeric: true, render: r => <span className={String(r.variance).startsWith('-') ? 'fz-negative' : 'fz-positive'}>{money(r.variance)}</span>, search: () => ''},
      {key: 'percent', label: t('Исполнение'), numeric: true, render: r => r.percent == null ? '—' : <span className="fz-meter"><i style={{width: Math.min(100, Number(r.percent)) + '%'}}/>{String(r.percent).replace('.', ',')}%</span>, search: () => ''}
    ]}/>}
  </>;
}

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
