import React from 'react';
import {BadgeCheck, Boxes, Building2, ClipboardCheck, ClipboardList, FileSearch, Gauge, Landmark, Megaphone, Package, PiggyBank, ReceiptText, ShieldCheck, ShoppingCart, Truck, Users, Wallet, Warehouse} from './icons.jsx';
import {canSee} from '../app/access.js';
import {RoleDashboard} from './RoleDashboard.jsx';
import {t} from '../i18n/index.js';

// Рабочая зона каждой роли: чем сотрудник отвечает и куда идёт в первую очередь. Ссылки фильтруются правами (canSee),
// сервер проверяет доступ повторно. Порядок задач — порядок типичного рабочего дня.
const focus = {
  admin: [t('Администратор'), t('Пользователи, доступ к кассам, резервные копии и безопасность системы.'),
    [['users', t('Сотрудники и доступ'), Users], ['security', t('Безопасность и сеансы'), ShieldCheck], ['backups', t('Резервные копии'), ClipboardCheck], ['audit', t('Журнал действий'), FileSearch]]],
  accountant: [t('Бухгалтер'), t('Документы, согласования, задолженности и отчётность по филиалам.'),
    [['operations', t('Кассовые документы'), ReceiptText], ['approvals', t('Согласование'), BadgeCheck], ['debts', t('Задолженности'), PiggyBank], ['reports', t('Отчёты'), ClipboardList]]],
  cashier: [t('Кассир'), t('Смена, приход и расход по документам, передача наличных.'),
    [['shifts', t('Кассовая смена'), Wallet], ['operations', t('Кассовые документы'), ReceiptText], ['transfers', t('Передача наличных'), Landmark]]],
  manager: [t('Руководитель'), t('Показатели филиалов, согласование крупных расходов и прогнозы.'),
    [['dashboard', t('Показатели'), Gauge], ['approvals', t('Согласование'), BadgeCheck], ['branches', t('Филиалы'), Building2], ['insights', t('Аналитика и прогнозы'), FileSearch]]],
  auditor: [t('Аудитор'), t('Проверка документов и журнала действий без права изменения.'),
    [['audit', t('Журнал действий'), FileSearch], ['operations', t('Кассовые документы'), ReceiptText], ['reports', t('Отчёты'), ClipboardList]]],
  storekeeper: [t('Кладовщик'), t('Приёмка, перемещение, остатки и сроки годности партий (FEFO).'),
    [['stock', t('Остатки и партии'), Boxes], ['stockdocs', t('Складские документы'), ClipboardCheck], ['purchases', t('Приёмка закупок'), Package], ['warehouses', t('Склады'), Warehouse]]],
  sales_rep: [t('Торговый представитель'), t('Торговые точки, заказы (Pre-selling) и продажи с машины (Van Selling).'),
    [['sales', t('Заказы и продажи'), ShoppingCart], ['profiles', t('Клиенты и торговые точки'), Users], ['stock', t('Остатки'), Boxes]]],
  logistician: [t('Логист'), t('Рейсы, отгрузки и подтверждение доставки.'),
    [['logistics', t('Рейсы и доставка'), Truck], ['sales', t('Отгрузки'), ShoppingCart], ['stock', t('Остатки'), Boxes]]],
  marketer: [t('Маркетолог'), t('Кампании, бюджеты, торговое оборудование и выкладка.'),
    [['marketing', t('Кампании и бюджеты'), Megaphone], ['profiles', t('Клиенты и сегменты'), Users], ['catalog', t('Бренды и товары'), Package]]],
  superadmin: [t('Супер-администратор'), t('Доступ, политики безопасности, состояние системы и восстановление.'),
    [['accesscenter', t('Роли и доступ'), ShieldCheck], ['users', t('Сотрудники и доступ'), Users], ['security', t('Безопасность и сеансы'), ShieldCheck], ['backups', t('Резервные копии'), ClipboardCheck]]],
  director: [t('Директор'), t('Показатели компании, цели, структура и согласования верхнего уровня.'),
    [['executive', t('Центр руководителя'), Gauge], ['approvalcenter', t('Центр согласований'), BadgeCheck], ['strategy', t('Цели и показатели'), ClipboardList], ['orgchart', t('Структура компании'), Building2]]],
  cfo: [t('Финансовый директор'), t('Движение денег, бюджеты, риски и лимиты согласования.'),
    [['fincenter', t('Финансовый центр'), Landmark], ['approvalcenter', t('Центр согласований'), BadgeCheck], ['budgets', t('Бюджеты'), PiggyBank], ['executive', t('Центр руководителя'), Gauge]]],
  chief_accountant: [t('Главный бухгалтер'), t('Контроль учёта, сверки, закрытие периодов и разрешённые исправления.'),
    [['fincenter', t('Финансовый центр'), Landmark], ['approvals', t('Согласование'), BadgeCheck], ['reports', t('Отчёты'), ClipboardList], ['audit', t('Журнал действий'), FileSearch]]],
  branch_manager: [t('Руководитель филиала'), t('Работа филиала, сотрудники, планы продаж и согласования.'),
    [['branchcenter', t('Управление филиалами'), Building2], ['approvalcenter', t('Центр согласований'), BadgeCheck], ['strategy', t('Цели и показатели'), ClipboardList], ['requests', t('Заявки на закупку'), Package]]],
  hr: [t('Кадры'), t('Личные карточки и назначения в структуре компании.'),
    [['hr', t('Сотрудники'), Users], ['orgchart', t('Структура компании'), Building2]]],
  procurement_specialist: [t('Специалист по снабжению'), t('Заявки на закупку, заказы поставщикам и контроль поставок.'),
    [['requests', t('Заявки на закупку'), ClipboardList], ['purchases', t('Заказы поставщикам'), ShoppingCart], ['stock', t('Остатки'), Boxes], ['processes', t('Бизнес-процессы'), ClipboardCheck]]],
  treasurer: [t('Казначей'), t('Банковские счета и проведение согласованных платежей.'),
    [['banks', t('Банковские счета'), Landmark], ['fincenter', t('Финансовый центр'), Gauge], ['approvalcenter', t('Центр согласований'), BadgeCheck]]],
  driver: [t('Водитель'), t('Ваши рейсы, адреса доставки и подтверждение получения.'),
    [['mytrips', t('Мои рейсы'), Truck]]],
};

export function RoleFocus({roles = [], permissions = null, onGo}) {
  const own = roles.filter(role => focus[role]);
  if (!own.length) return null;
  const seen = new Set();
  const tasks = own.flatMap(role => focus[role][2]).filter(([page]) => canSee(page, roles, permissions) && !seen.has(page) && seen.add(page)).slice(0, 6);
  return <><section className="fz-role-focus" aria-labelledby="role-focus-title">
    <div className="fz-role-focus-text">
      <h2 id="role-focus-title">{own.map(role => focus[role][0]).join(', ')}</h2>
      <p>{own.map(role => focus[role][1]).join(' ')}</p>
    </div>
    <nav aria-label={t('Ваши основные разделы')}><ul>
      {tasks.map(([page, label, Icon]) => <li key={page}>
        <a href={'#/' + page} onClick={event => { event.preventDefault(); onGo(page); }}><Icon size={18} aria-hidden="true"/>{label}</a>
      </li>)}
    </ul></nav>
  </section>
  <RoleDashboard roles={roles} onGo={onGo}/></>;
}
