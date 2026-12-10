// Какие разделы показывать роли. Это только навигация: каждое действие заново проверяет сервер
// (роли в [Authorize], доступ к кассе в ICashboxAccess). F-016: источник истины — GET /api/auth/permissions
// (PermissionCatalog.cs, роли читаются из базы). Локальная матрица ниже — лишь запасной вариант на время
// загрузки ответа сервера; если ответ получен, интерфейс показывает ровно то, что разрешил сервер.
export const roles = ['admin', 'accountant', 'cashier', 'manager', 'auditor', 'storekeeper', 'sales_rep', 'logistician', 'marketer', 'superadmin', 'director', 'chief_accountant', 'branch_manager', 'hr'];
// ERP-роли V10.1: сервер открывает им только разделы дистрибуции (ErpRoles.cs, AccessMiddleware).
export const erpRoles = ['storekeeper', 'sales_rep', 'logistician', 'marketer'];
// Роль «Кадры» тоже без финансового доступа: сервер открывает ей только справочник сотрудников и профиль.
export const erpOnly = (userRoles = []) => userRoles.length > 0 && userRoles.every(role => erpRoles.includes(role) || role === 'hr');

const A = 'admin', B = 'accountant', C = 'cashier', M = 'manager', U = 'auditor';
// Склад, торговля, логистика, маркетинг — права в DistributionApi.cs (CatalogReaders, StockReaders и т. д.).
const K = 'storekeeper', S = 'sales_rep', L = 'logistician', R = 'marketer';
export const sectionRoles = {
  overview: [A, B, C, M, U],
  dashboard: [A, B, M, U],
  operations: [A, B, C, M, U],
  approvals: [B, C, M, U], // GET /api/approvals: Approvers + cashier + auditor (ApprovalEndpoints.cs)
  shifts: [A, B, C, M, U],
  transfers: [A, B, C, M, U],
  debts: [A, B, M, U],
  reports: [A, B, M, U],
  branches: [A, B, M],
  company: [A, B, C, M, U],
  partners: [A, B, C, M, U],
  representatives: [A, B, C, M, U],
  cashboxes: [A, B, C, M, U],
  counterparties: [A, B, C, M, U],
  categories: [A, B, C, M, U],
  audit: [A, B, M, U],
  users: [A],
  hr: [A, 'hr', 'director', 'branch_manager'],
  backups: [A],
  settings: [A],
  security: [A, B, C, M, U, K, S, L, R, 'hr'],
  // V10: финансы — FinanceReaders (FinanceSupport.cs), склад и торговля — Readers (DistributionApi.cs),
  // аналитика — любой сотрудник: сервер сам ограничивает выборку доступными кассами и филиалами.
  banks: [A, B, M, U],
  budgets: [A, B, M, U],
  catalog: [A, B, M, U, K, S, L, R],
  profiles: [A, B, M, U, S, R],
  purchases: [A, B, M, U, K],
  sales: [A, B, M, U, S, K, L],
  logistics: [A, B, M, U, L],
  marketing: [A, B, M, U, R],
  equipment: [A, B, M, U, R, S], // EquipmentReaders (EquipmentEndpoints.cs)
  products: [A, B, M, U, K, S, L, R],
  stock: [A, B, M, U, K, S, L],
  stockdocs: [A, B, M, U, K, L],
  warehouses: [A, B, M, U, K, S, L],
  insights: [A, B, C, M, U]
};

// Ответ сервера пригоден, только если он описывает те же роли, что и текущий профиль.
const serverView = (permissions, userRoles) => Boolean(permissions && Array.isArray(permissions.sections) && Array.isArray(permissions.roles)
  && permissions.roles.length === userRoles.length && userRoles.every(role => permissions.roles.includes(role)));

// V11: составные роли включают базовые (как RoleRules.Expand на сервере); нужно для запасной матрицы.
const implied = {superadmin: ['admin'], chief_accountant: ['accountant'], branch_manager: ['manager'], director: ['auditor']};
export const expandRoles = (userRoles = []) => [...new Set(userRoles.flatMap(role => [role, ...(implied[role] || [])]))];

export function canSee(page, userRoles = [], permissions = null) {
  if (serverView(permissions, userRoles)) return permissions.sections.includes(page);
  const allowed = sectionRoles[page];
  return Boolean(allowed && expandRoles(userRoles).some(role => allowed.includes(role)));
}

// Права на действия в интерфейсе; сервер проверяет их повторно.
// separated — Security:SeparateAdminDuties: администратор без финансовой роли не изменяет финансовые данные
// (сервер отвечает 403 separation_of_duties), поэтому такие кнопки ему не показываются.
export function abilities(userRoles = [], separated = false, permissions = null) {
  if (serverView(permissions, userRoles) && permissions.abilities) {
    const a = permissions.abilities;
    return {admin: a.admin === true, accountant: a.accountant === true, financeManage: a.financeManage === true, writeDocuments: a.writeDocuments === true,
      collect: a.collect === true, approve: a.approve === true, audit: a.audit === true, readOnly: a.readOnly === true};
  }
  const has = role => expandRoles(userRoles).includes(role);
  const admin = has(A), accountant = admin || has(B);
  const financeBlocked = separated && admin && !has(B) && !has(C) && !has(M);
  return {
    admin,
    accountant,
    financeManage: accountant && !financeBlocked,
    writeDocuments: (accountant || has(C)) && !financeBlocked,
    collect: (accountant || has(M)) && !financeBlocked,
    approve: has(B) || has(M) || has('director'),
    audit: accountant || has(M) || has(U),
    readOnly: !admin && !has(B) && !has(C) && !has(M) && has(U)
  };
}

// Первый раздел, доступный роли: туда ведёт «Главная» и возврат после 403.
export function homePage(userRoles = [], permissions = null) {
  return ['overview', 'dashboard', 'operations', 'sales', 'stock', 'logistics', 'marketing', 'hr', 'security'].find(page => canSee(page, userRoles, permissions)) || 'security';
}
