import {canSee, homePage} from './access.js';

export const DAILY_LIMIT = 7;
// Разделы на каждый день по ролям; остальные разрешённые лежат в группе «Ещё».
export const dailySections = {
  admin: ['overview', 'operations', 'users', 'cashboxes', 'reports', 'audit', 'backups'],
  superadmin: ['overview', 'users', 'operations', 'accesscenter', 'security', 'audit', 'backups'],
  accountant: ['overview', 'operations', 'approvals', 'debts', 'counterparties', 'reports', 'shifts'],
  chief_accountant: ['overview', 'fincenter', 'approvals', 'operations', 'reports', 'debts', 'audit'],
  cashier: ['overview', 'operations', 'shifts', 'transfers', 'counterparties'],
  manager: ['overview', 'dashboard', 'approvals', 'branches', 'insights', 'reports', 'operations'],
  branch_manager: ['overview', 'branchcenter', 'approvalcenter', 'strategy', 'requests', 'dashboard', 'approvals'],
  auditor: ['overview', 'audit', 'operations', 'reports', 'dashboard'],
  storekeeper: ['stock', 'stockdocs', 'sales', 'purchases', 'warehouses', 'products'],
  sales_rep: ['sales', 'profiles', 'stock', 'catalog'],
  logistician: ['logistics', 'sales', 'stock'],
  marketer: ['marketing', 'profiles', 'catalog', 'equipment'],
  director: ['overview', 'executive', 'approvalcenter', 'strategy', 'orgchart', 'dashboard', 'reports'],
  cfo: ['overview', 'fincenter', 'approvalcenter', 'budgets', 'executive', 'reports', 'banks'],
  treasurer: ['overview', 'banks', 'fincenter', 'approvalcenter', 'budgets'],
  procurement_specialist: ['requests', 'purchases', 'stock', 'processes'],
  driver: ['mytrips'],
  hr: ['hr', 'orgchart']
};

export function dailyMenu(roles = [], permissions = null) {
  // Первый администратор имеет обе роли admin и superadmin: ежедневная работа — администраторская.
  const lists = Object.keys(dailySections)
    .filter(role => roles.includes(role) && !(role === 'superadmin' && roles.includes('admin')))
    .map(role => dailySections[role].filter(page => canSee(page, roles, permissions)));
  // Несколько ролей занимают места по очереди, чтобы вторая роль не осталась без своих разделов.
  const longest = Math.max(0, ...lists.map(list => list.length));
  const merged = [...new Set(Array.from({length: longest}, (_, i) => lists.map(list => list[i])).flat().filter(Boolean))].slice(0, DAILY_LIMIT);
  const home = homePage(roles, permissions);
  if (merged.includes(home) || !canSee(home, roles, permissions)) return merged;
  return [home, ...merged].slice(0, DAILY_LIMIT);
}
