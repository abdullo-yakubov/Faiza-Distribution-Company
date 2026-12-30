import {api, ApiError} from '../services/api.js';
import {usersPageContract} from '../services/contracts.js';
import {operationParams} from '../utils/route.js';
import {t} from '../i18n/index.js';

// Данные открытой страницы. selfLoading — разделы, которые запрашивают свои данные сами.
export async function loadPage({route, allowed, refs, classicOverview, selfLoading, signal}) {
  if (route.page === 'notfound') throw new ApiError(t('Страница не найдена.'), 404, {}, 'not_found_page');
  if (!allowed) throw new ApiError(t('Этот раздел недоступен для вашей роли.'), 403, {}, 'forbidden_page');
  // Стартовые экраны кассира и бухгалтера тоже загружают себя сами.
  if (route.page === 'overview' && !classicOverview) return {};
  if (['overview', 'operations', 'reports'].includes(route.page)) {
    if (!route.box) return {emptyCashbox: true};
    const base = new URLSearchParams({cashboxId: route.box, from: route.from, to: route.to});
    if (route.page === 'operations') {
      const filter = operationParams(route); filter.set('page', route.index); filter.set('pageSize', 15);
      return {rows: await api('/operations?' + filter, {signal})};
    }
    const [summary, points, distribution] = await Promise.all([api('/summary?' + base, {signal}), api('/analytics?' + base, {signal}), api('/category-summary?' + base, {signal})]);
    if (route.page === 'reports') {
      base.set('page', route.index); base.set('pageSize', 15);
      return {summary, points, distribution, book: await api('/reports/cashbook?' + base, {signal})};
    }
    base.set('pageSize', 6); base.set('sort', 'date_desc');
    return {summary, points, distribution, rows: await api('/operations?' + base, {signal})};
  }
  if (selfLoading.includes(route.page)) return {};
  if (route.page === 'branches') return await api('/branches', {signal});
  if (['transfers', 'shifts'].includes(route.page)) return {boxes: refs.boxes};
  if (route.page === 'debts') return {parties: refs.parties, boxes: refs.boxes};
  if (route.page === 'representatives') return {users: refs.representatives, parties: refs.parties, boxes: refs.boxes};
  if (route.page === 'users') return usersPageContract(await api('/users?' + new URLSearchParams({page: route.index, pageSize: 15, ...(route.q ? {q: route.q} : {})}), {signal}));
  if (route.page === 'audit') {
    const filter = new URLSearchParams({page: route.index, pageSize: 15, from: route.from + 'T00:00:00+05:00', to: route.to + 'T23:59:59.9999999+05:00', includeTechnical: route.technical});
    for (const name of ['action', 'entity', 'userId']) if (route[name]) filter.set(name, route[name]);
    return {events: await api('/audit?' + filter, {signal}), options: refs.auditOptions};
  }
  if (route.page === 'backups') return await api('/backups', {signal});
  if (route.page === 'settings') return refs.org;
  if (route.page === 'cashboxes') return refs.boxes;
  return await api('/' + route.page + (route.q ? '?q=' + encodeURIComponent(route.q) : ''), {signal});
}
