import {monthStart, today} from '../utils/format.js';

// Сколько фильтров отличается от значений по умолчанию: число видно, пока блок фильтров свёрнут.
export const periodChanged = route => route.from !== monthStart() || route.to !== today();
const filled = (route, names) => names.filter(name => route[name]).length;
export const periodFilterCount = route => Number(periodChanged(route));
export const operationFilterCount = route => filled(route, ['q', 'type', 'status', 'categoryId', 'counterpartyId']) + Number(route.sort !== 'date_desc');
export const auditFilterCount = route => Number(periodChanged(route)) + filled(route, ['userId', 'action', 'entity']) + Number(route.technical === 'true');
