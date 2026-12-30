import {lazy} from 'react';
import {t} from '../i18n/index.js';

// Разделы загружаются по требованию: первый экран не ждёт кода администрирования и отчётов.
const named = (load, name) => lazy(() => load().then(m => ({default: m[name]})));
export const BackupsPage = named(() => import('../pages/BackupsPage.jsx'), 'BackupsPage');
export const TransfersPage = named(() => import('../pages/TransfersPage.jsx'), 'TransfersPage');
export const DebtsPage = named(() => import('../pages/DebtsPage.jsx'), 'DebtsPage');
export const RepresentativesPage = named(() => import('../pages/RepresentativesPage.jsx'), 'RepresentativesPage');
export const DashboardPage = named(() => import('../pages/DashboardPage.jsx'), 'DashboardPage');
export const ActivityPage = named(() => import('../pages/ActivityPage.jsx'), 'ActivityPage');
export const BranchesPage = named(() => import('../pages/BranchesPage.jsx'), 'BranchesPage');
export const ApprovalsPage = named(() => import('../pages/ApprovalsPage.jsx'), 'ApprovalsPage');
export const AuditPage = named(() => import('../pages/AuditPage'), 'AuditPage');
export const HrPage = named(() => import('../pages/HrPage'), 'HrPage');
export const UsersPage = named(() => import('../pages/UsersPage'), 'UsersPage');
export const SecurityPage = named(() => import('../pages/SecurityPage.jsx'), 'SecurityPage');
export const ReportsPage = named(() => import('../pages/ReportsPage'), 'ReportsPage');
export const ShiftsPage = named(() => import('../pages/ShiftsPage.jsx'), 'ShiftsPage');
export const CompanyPage = named(() => import('../pages/CompanyPage.jsx'), 'CompanyPage');
export const PartnersPage = named(() => import('../pages/PartnersPage.jsx'), 'PartnersPage');
export const InsightsPage = named(() => import('../pages/InsightsPage.jsx'), 'InsightsPage');
export const ExchangePage = named(() => import('../pages/ExchangePage.jsx'), 'ExchangePage');
export const VerifyPage = named(() => import('../pages/VerifyPage.jsx'), 'VerifyPage');
export const AccountantStart = named(() => import('../pages/AccountantStart.jsx'), 'AccountantStart');
export const CashierStart = named(() => import('../pages/CashierStart.jsx'), 'CashierStart');

const enterprise = name => named(() => import('../pages/EnterprisePages.jsx'), name);
export const EnterprisePage = {banks: enterprise('BanksPage'), budgets: enterprise('BudgetsPage'), catalog: enterprise('CatalogPage'), purchases: enterprise('PurchasesPage'), products: enterprise('ProductsPage'), stock: enterprise('StockPage'), stockdocs: enterprise('StockDocumentsPage'), warehouses: enterprise('WarehousesPage'), sales: enterprise('SalesPage'), logistics: enterprise('LogisticsPage'), marketing: enterprise('MarketingPage'), equipment: enterprise('EquipmentPage'), profiles: enterprise('PartnerProfilesPage')};

// V1.0.1: management modules, each in its own chunk.
export const ModulePage = {
  workspace: lazy(() => import('../pages/modules/Workspace.jsx')), executive: lazy(() => import('../pages/modules/Executive.jsx')),
  fincenter: lazy(() => import('../pages/modules/FinanceCenter.jsx')), approvalcenter: lazy(() => import('../pages/modules/ApprovalCenter.jsx')),
  strategy: lazy(() => import('../pages/modules/Strategy.jsx')), processes: lazy(() => import('../pages/modules/Processes.jsx')),
  orgchart: lazy(() => import('../pages/modules/Organization.jsx')), branchcenter: lazy(() => import('../pages/modules/BranchCenter.jsx')),
  accesscenter: lazy(() => import('../pages/modules/AccessCenter.jsx')), requests: lazy(() => import('../pages/modules/PurchaseRequests.jsx')),
  mytrips: lazy(() => import('../pages/modules/MyTrips.jsx'))};

// Разделы, которые запрашивают данные сами: общий загрузчик страницы для них ничего не делает.
export const selfLoading = ['dashboard', 'activity', 'approvals', 'security', 'company', 'partners', 'insights', 'hr', 'exchange', 'verify', ...Object.keys(EnterprisePage), ...Object.keys(ModulePage)];

export const subtitles = {exchange: t('Состояние обмена, переданные документы и ответы 1С.'), verify: t('Подлинность документа по QR-коду.'), workspace:t('Ваше место в структуре, задачи и доступные действия.'),executive:t('Сводные показатели компании по проведённым данным.'),fincenter:t('Остатки, движение денег, бюджеты и платежи.'),approvalcenter:t('Заявки на решение, история и временное делегирование.'),strategy:t('Цели компании и фактическое выполнение показателей.'),processes:t('Связанные документы, ответственные, сроки и отклонения.'),orgchart:t('Подразделения, должности и подчинённость сотрудников.'),branchcenter:t('Показатели филиалов в пределах вашего доступа.'),accesscenter:t('Роли, действующие права, конфликты и история назначений.'),requests:t('Заявки на закупку: согласование, заказ поставщику и приёмка.'),mytrips:t('Назначенные вам рейсы и подтверждение доставки.'),banks:t('Банковские счета филиалов и остатки по ним.'),budgets:t('Исполнение бюджета: план, факт и отклонение по статьям.'),catalog:t('Бренды и производители, которых представляет компания.'),purchases:t('Заказы поставщикам и их приёмка на склад.'),products:t('Каталог товаров дистрибуции.'),stock:t('Остатки по складам, резерв, товары в пути и партии.'),stockdocs:t('Приёмка, перемещение, списание и инвентаризация.'),warehouses:t('Склады филиалов и их зоны хранения.'),insights:t('Сигналы и прогнозы по проведённым данным с объяснением метода.'),overview:t('Остатки и движение наличных по проведённым документам.'),dashboard:t('Показатели по кассам, филиалам и задолженностям.'),operations:t('Черновики и проведённые кассовые документы.'),approvals:t('Двойной контроль: документы, ожидающие решения второго сотрудника.'),shifts:t('Открытие, закрытие и история кассовых смен.'),transfers:t('Перемещение наличных между кассами и филиалами.'),debts:t('Контрагенты, основания и частичные оплаты.'),branches:t('Филиалы, кассы и доступы сотрудников.'),company:t('Проверенные сведения о компании, инфраструктуре и контактах.'),partners:t('Реестр производителей, брендов, клиентов и торговых партнёров.'),representatives:t('Деньги торговых точек: от представителя до кассы.'),reports:t('Движение денег, категории и учебная кассовая книга.'),cashboxes:t('Доступные кассы и текущие остатки.'),counterparties:t('Клиенты, поставщики и сотрудники.'),categories:t('Категории прихода и расхода.'),audit:t('Кто, когда и какое действие выполнил.'),users:t('Сотрудники, роли и доступ к кассам.'),backups:t('Создание и проверка целостности копий базы данных.'),settings:t('Параметры организации.'),security:t('Двухфакторный вход, пароль, сеансы и история входов.')};
