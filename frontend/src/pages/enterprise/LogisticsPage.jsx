import React, {useState} from 'react';
import {api} from '../../services/api.js';
import {dateText, today} from '../../utils/format.js';
import {DataView, useResource, Tabs, quantity} from '../../components/DataView.jsx';
import {EnterpriseAction, OptionField} from '../../components/EnterpriseAction.jsx';
import {Field} from '../../components/ui.jsx';
import {Dialog} from '../../components/Dialog.jsx';
import {usePagedList} from '../../hooks/usePagedList.js';
import {erpAbilities} from '../../app/erpAccess.js';
import {t} from '../../i18n/index.js';
import {rowsOf, actionButton, active, status, statusOptions, shipmentBadge, FilterSelect, rowActions, Filters, activeFilters, emptyStep} from './shared.jsx';
import {DeliverDialog} from './DeliverDialog.jsx';

// ---------- Логистика ----------

function Fleet({writable}) {
  const [creating, setCreating] = useState(false);
  const [state, retry] = useResource('fleet-vehicles', signal => api('/distribution/vehicles', {signal}));
  const [branches] = useResource('fleet-branches', signal =>
    writable ? api('/branches?active=true', {signal}) : Promise.resolve([]));
  return <><DataView state={state} onRetry={retry} title={t('Автопарк')}
    empty={writable ? emptyStep(t('Автомобилей пока нет.'), t('Добавить автомобиль'), () => setCreating(true)) : t('Автомобилей пока нет.')}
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
      hint={t('Планирование → загрузка → выезд → доставка каждой отгрузки → завершение рейса.')} empty={filter ? emptyStep(t('По выбранным фильтрам записей нет.'), t('Сбросить фильтры'), () => setFilter(''))
        : can.logistics ? emptyStep(t('Рейсов пока нет.'), t('Создать рейс'), () => setCreating(true)) : t('Рейсов пока нет.')}
      toolbar={<>{can.logistics && actionButton(t('Создать рейс'), () => setCreating(true))}
        <Filters count={activeFilters(filter)}><FilterSelect label={t('Состояние')} value={filter} onChange={setFilter} options={statusOptions(tripStates)}/></Filters></>}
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
