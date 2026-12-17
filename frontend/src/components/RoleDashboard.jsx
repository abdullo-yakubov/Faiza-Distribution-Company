import React, {useEffect, useState} from 'react';
import {api} from '../services/api.js';
import {canSee} from '../app/access.js';
import {money, dateText, today} from '../utils/format.js';
import {t} from '../i18n/index.js';

// V11 (F-022): стартовые показатели девяти ролей. Каждое число берётся из существующего API с серверными правами
// и областью видимости (кассы, филиалы, «свои заказы» торгового представителя); ничего не рассчитывается и не придумывается.
// Показатель, к которому у роли нет доступа или который сервер не вернул, показывается прочерком с причиной.
// Дата события по времени Душанбе (сервер хранит UTC).
const localDate = value => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Dushanbe'}).format(new Date(value));
const total = path => (get, signal) => get(path, signal).then(r => r.total);
const D = '/distribution';
const paged = (path, params = {}) => total(path + '?' + new URLSearchParams({page: '1', pageSize: '1', ...params}));
const dashboard = pick => (get, signal) => get('/dashboard', signal).then(pick);
const alerts = pick => (get, signal) => get(D + '/stock/alerts', signal).then(pick);

const tiles = {
  users: [t('Сотрудники'), 'users', paged('/users')],
  employees: [t('Сотрудники'), 'hr', paged('/users')],
  paymentsToExecute: [t('Согласованные платежи'), 'banks', paged('/finance/payment-requests', {status: 'approved'})],
  paymentsToApprove: [t('Платежи на согласовании'), 'approvalcenter', paged('/finance/payment-requests', {status: 'pending_approval'})],
  purchaseRequests: [t('Заявки на согласовании'), 'requests', (get, signal) => get('/procurement/requests?status=pending', signal).then(r => r.items.length)],
  myTrips: [t('Мои незавершённые рейсы'), 'mytrips', (get, signal) => get(D + '/my-trips', signal).then(rows => rows.filter(x => !['completed', 'cancelled'].includes(x.status)).length)],
  backup: [t('Последняя резервная копия'), 'backups', (get, signal) => get('/backups/status', signal)
    .then(s => s.lastSuccessfulAt ? dateText(localDate(s.lastSuccessfulAt)) : t('Ещё не выполнялась'))],
  warnings: [t('Требуют внимания'), 'dashboard', dashboard(d => d.warnings?.length ?? 0)],
  approvals: [t('Ждут согласования'), 'approvals', paged('/approvals', {status: 'pending_approval'})],
  overdue: [t('Просроченный долг'), 'debts', dashboard(d => d.canViewDebts ? money(d.overdue) + ' TJS' : null)],
  balance: [t('Остаток в доступных кассах'), 'operations', dashboard(d => money(d.totalBalance) + ' TJS')],
  openShifts: [t('Открытые смены'), 'shifts', dashboard(d => d.openShifts?.length ?? 0)],
  todayIncome: [t('Приход сегодня'), 'operations', dashboard(d => money(d.periodTotals?.todayIncome ?? 0) + ' TJS')],
  auditToday: [t('Событий журнала сегодня'), 'audit', paged('/audit', {from: today(), to: today()})],
  draftOrders: [t('Заказы-черновики'), 'sales', paged(D + '/sales-orders', {status: 'draft'})],
  confirmedOrders: [t('Подтверждены, ждут резерва'), 'sales', paged(D + '/sales-orders', {status: 'confirmed'})],
  toShip: [t('Зарезервированы, ждут отгрузки'), 'sales', paged(D + '/sales-orders', {status: 'reserved'})],
  inDelivery: [t('Отгрузки в доставке'), 'sales', paged(D + '/shipments', {status: 'posted'})],
  noTrip: [t('Отгрузки без рейса'), 'logistics', paged(D + '/shipments', {status: 'posted', unassigned: 'true'})],
  crm: [t('Шаги CRM на неделю'), 'profiles', (get, signal) => get(D + '/interactions/next-actions', signal).then(rows => rows.length)],
  expired: [t('Просроченные партии'), 'stock', alerts(a => a.expiredLots)],
  expiring: [t('Партии с истекающим сроком'), 'stock', alerts(a => a.expiringLots)],
  belowMin: [t('Товары ниже минимума'), 'stock', paged(D + '/stock', {belowMinimum: 'true'})],
  stockDrafts: [t('Складские черновики'), 'stockdocs', alerts(a => a.draftDocuments)],
  toReceive: [t('Закупки ждут приёмки'), 'purchases', paged(D + '/purchase-orders', {status: 'ordered'})],
  plannedTrips: [t('Рейсы в плане'), 'logistics', paged(D + '/trips', {status: 'planned'})],
  activeTrips: [t('Рейсы в пути'), 'logistics', paged(D + '/trips', {status: 'in_progress'})],
  campaigns: [t('Активные кампании'), 'marketing', (get, signal) => get(D + '/campaigns?status=active', signal).then(rows => rows.length)],
  plannedCampaigns: [t('Кампании в плане'), 'marketing', (get, signal) => get(D + '/campaigns?status=planned', signal).then(rows => rows.length)],
  equipment: [t('Оборудование у клиентов'), 'equipment', (get, signal) => get(D + '/equipment', signal).then(r => (r.items || []).filter(x => x.status === 'installed').length)]
};

// Порядок — по важности для начала рабочего дня роли.
export const roleTiles = {
  admin: ['users', 'backup', 'warnings'],
  accountant: ['approvals', 'overdue', 'openShifts', 'balance'],
  cashier: ['openShifts', 'balance', 'todayIncome', 'approvals'],
  manager: ['approvals', 'balance', 'overdue', 'draftOrders'],
  auditor: ['auditToday', 'warnings', 'approvals'],
  storekeeper: ['toShip', 'toReceive', 'expired', 'expiring', 'belowMin', 'stockDrafts'],
  sales_rep: ['draftOrders', 'confirmedOrders', 'inDelivery', 'crm'],
  logistician: ['noTrip', 'plannedTrips', 'activeTrips', 'inDelivery'],
  marketer: ['campaigns', 'plannedCampaigns', 'equipment', 'crm'],
  superadmin: ['users', 'backup', 'warnings'],
  director: ['approvals', 'balance', 'overdue', 'auditToday'],
  chief_accountant: ['approvals', 'overdue', 'openShifts', 'balance'],
  branch_manager: ['approvals', 'balance', 'overdue', 'draftOrders'],
  hr: ['employees'],
  cfo: ['paymentsToApprove', 'purchaseRequests', 'overdue', 'balance'],
  treasurer: ['paymentsToExecute', 'paymentsToApprove'],
  procurement_specialist: ['purchaseRequests', 'toReceive', 'belowMin'],
  driver: ['myTrips']
};

// Панель руководителя: продажи, доставка, склад и согласования теми же плитками.
export const operationTiles = ['draftOrders', 'toShip', 'inDelivery', 'activeTrips', 'belowMin', 'expired', 'expiring', 'approvals'];

export function RoleDashboard({roles = [], onGo}) {
  return <TileStrip wanted={[...new Set(roles.flatMap(role => roleTiles[role] || []))]} roles={roles} onGo={onGo} label={t('Показатели на сегодня')}/>;
}

export function TileStrip({wanted, roles = [], onGo, label: title}) {
  const keys = wanted.filter(key => canSee(tiles[key][1], roles)).slice(0, 8);
  const [values, setValues] = useState({});
  const signature = keys.join(',');
  useEffect(() => {
    const controller = new AbortController();
    const cache = new Map();
    // Один запрос на адрес: несколько плиток читают одну сводку /dashboard или /stock/alerts.
    const get = (path, signal) => { if (!cache.has(path)) cache.set(path, api(path, {signal, background: true})); return cache.get(path); };
    setValues({});
    for (const key of keys) {
      tiles[key][2](get, controller.signal)
        .then(value => { if (!controller.signal.aborted) setValues(v => ({...v, [key]: {value}})); })
        .catch(error => { if (!controller.signal.aborted) setValues(v => ({...v, [key]: {error: error.status === 403 ? t('Недостаточно прав') : error.message}})); });
    }
    return () => controller.abort();
    // keys определяются ролями; signature — их устойчивое представление.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  if (!keys.length) return null;
  return <section className="fz-kpis fz-role-kpis" aria-label={title}>
    {keys.map(key => {
      const [label, page] = tiles[key];
      const item = values[key];
      const shown = !item ? '…' : item.error || item.value == null ? '—' : item.value;
      return <a key={key} className="fz-kpi fz-kpi-link" href={'#/' + page} title={item?.error || undefined}
        aria-busy={!item} onClick={event => { event.preventDefault(); onGo(page); }}>
        <span>{label}</span>
        <strong>{shown}</strong>
        {item?.error && <small>{item.error}</small>}
      </a>;
    })}
  </section>;
}
