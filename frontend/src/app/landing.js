import {canSee, expandRoles, homePage} from './access.js';

// Куда отправить сотрудника после входа или перезагрузки: имя страницы или null, если адрес остаётся как есть.
// Вызывается один раз на вход, когда известны серверные права, поэтому набранный позже запрещённый адрес даёт 403.
export function landingPage({page, roles = [], permissions = null, userChanged = false}) {
  // Ссылка из QR-кода переживает вход, в том числе под другим сотрудником.
  if (page === 'verify' && canSee('verify', roles, permissions)) return null;
  const home = homePage(roles, permissions);
  // Новый сотрудник не наследует раздел и фильтры прежнего.
  if (userChanged) return home;
  // Пустой адрес читается как overview, и маршрут по умолчанию сам записывает #/overview.
  if (page === 'overview' && !canSee('overview', roles, permissions)) return home;
  return null;
}

// Что видит роль на «Обзоре кассы»: стартовый экран кассира, бухгалтера или прежнюю аналитику.
export function startView(roles = []) {
  const all = expandRoles(roles);
  if (all.includes('admin')) return 'analytics';
  if (all.includes('accountant')) return 'accountant';
  return all.includes('cashier') ? 'cashier' : 'analytics';
}
