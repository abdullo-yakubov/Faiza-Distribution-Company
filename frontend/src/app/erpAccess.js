// V11 (F-017): действия ERP-ролей в интерфейсе. Группы повторяют DistributionApi.cs; сервер проверяет каждое действие повторно,
// поэтому здесь только решение, показывать ли кнопку. Финансовые действия (расходы кампаний и автопарка) сюда не входят.
const writers = ['admin', 'manager'];
const any = (roles, list) => roles.some(role => list.includes(role));

// manage — Writers: каталог, закупки (создание и отправка), профили партнёров.
// sales — SalesWriters и CrmWriters: заказ, подтверждение, резерв, отмена, журнал CRM.
// warehouse — ShipmentWriters и StockWriters: отгрузка, возврат, складские документы, приёмка.
// logistics — DeliveryWriters и LogisticsWriters: рейсы и подтверждение доставки.
// marketing — MarketingWriters: кампании и торговое оборудование.
export function erpAbilities(roles = []) {
  return {
    manage: any(roles, writers),
    sales: any(roles, [...writers, 'sales_rep']),
    warehouse: any(roles, [...writers, 'storekeeper']),
    logistics: any(roles, [...writers, 'logistician']),
    marketing: any(roles, [...writers, 'marketer'])
  };
}
