# База данных

PostgreSQL 18, схема создаётся миграциями EF Core: **24 миграции**, последняя — `20261205180415_V1011ErpExtensions`. В V10.1.2 новых миграций нет; `dotnet ef migrations has-pending-model-changes` подтверждает, что модель и миграции совпадают. Деньги — `numeric(18,2)`, количества товара — `numeric(18,3)`. В схеме `public` 77 таблиц (вместе с `__EFMigrationsHistory`).

## Миграции

| Миграция | Содержание |
|---|---|
| `InitialLedger`, `ImmutableLedger` | Кассы, документы, аудит; триггеры неизменяемости проведённых документов и журнала аудита |
| `FinancialIntegrity`, `ShiftLifecycle`, `Branches`, `CashTransfers`, `TransferOperationLinksNullable` | Целостность сумм, смены, филиалы, межкассовые переводы |
| `SettlementsAndPayments`, `RepresentativeReceipts`, `ReceiptCashDocuments` | Задолженности и погашения, расписки торговых представителей, ПКО при приёме |
| `EmailRecoverySessions`, `TwoFactorAuthentication` | Восстановление пароля по почте, TOTP и резервные коды |
| `FinanceControls`, `V81SecurityApprovals` | Лимиты, согласования (maker-checker), сеансы, блокировка рабочего места, цепочка хешей аудита |
| `V10Distribution`, `V10Procurement`, `V10FinanceIntegration`, `V10SalesLogisticsMarketing`, `V10PaymentRequests` | ERP: каталог, склады, партии, остатки и журнал движений, закупки, банк, казначейство, продажи, логистика, маркетинг, заявки на оплату |
| `V10PartnerInteractions`, `V101BudgetScenarios` | CRM-взаимодействия, сценарии бюджета |
| `V1011IntegrationOutbox` | `IntegrationEvents`, последовательность `IntegrationEventSequence`, триггеры создания и неизменяемости событий |
| `V1011UserProfiles` | `Users.Position`, `Users.Phone`, таблица `UserAvatars` |
| `V1011ErpExtensions` | CRM-сегмент, канал, регион, адрес партнёра; склад-машина (`DistWarehouses.Kind`, `VehicleId`); режим продажи заказа; `DistTradeEquipment` |

## ER-диаграмма (ядро и расширения V10.1.1)

```mermaid
erDiagram
  Branches ||--o{ Cashboxes : "содержит"
  Currencies ||--o{ Cashboxes : "валюта"
  Cashboxes ||--o| Openings : "начальный остаток"
  Cashboxes ||--o{ Shifts : "смены"
  Cashboxes ||--o{ Operations : "документы"
  Shifts |o--o{ Operations : "проведены в"
  Categories ||--o{ Operations : "категория"
  Counterparties |o--o{ Operations : "контрагент"
  Transfers |o--o{ Operations : "расход и приход"
  Operations |o--o| Operations : "сторно"
  Operations ||--o{ IntegrationEvents : "событие outbox"
  Counterparties ||--o{ Settlements : "долги"
  Branches |o--o{ Settlements : "филиал"
  Settlements ||--o{ PaymentAllocations : "погашения"
  Operations ||--o{ PaymentAllocations : "платёж"
  Users ||--o{ RepresentativeReceipts : "представитель"
  RepresentativeReceipts |o--o| Operations : "ПКО при приёме"
  Users ||--o{ CashAccess : "доступ"
  Cashboxes ||--o{ CashAccess : "касса"
  Users ||--o{ UserRoles : "роли"
  Roles ||--o{ UserRoles : ""
  Users ||--o{ Sessions : "сеансы"
  Users ||--o{ RefreshTokens : "refresh"
  Users ||--o| UserAvatars : "фото профиля"
  Users |o--o{ AuditEvents : "автор"
  Branches ||--o{ DistWarehouses : "склады"
  DistVehicles |o--o| DistWarehouses : "склад-машина"
  DistWarehouses ||--o{ DistWarehouseZones : "зоны"
  DistWarehouseZones ||--o{ DistStorageLocations : "ячейки"
  DistProducts ||--o{ DistStockLots : "партии"
  DistStorageLocations ||--o{ DistStockBalances : "остатки"
  DistStockLots ||--o{ DistStockBalances : ""
  DistStockBalances ||--o{ DistStockMovements : "журнал"
  DistStockDocuments ||--o{ DistStockDocumentLines : "строки"
  Counterparties ||--o| DistPartnerProfiles : "профиль CRM"
  Counterparties ||--o{ DistSalesOrders : "заказы клиента"
  DistSalesOrders ||--o{ DistShipments : "отгрузки"
  Counterparties ||--o{ DistPurchaseOrders : "заказы поставщику"
  Branches ||--o{ DistTradeEquipment : "оборудование"
  Counterparties |o--o{ DistTradeEquipment : "установлено у клиента"
```

### Новые объекты V10.1.1, которых не было в прежней документации

| Объект | Поля и правила |
|---|---|
| `Users.Position`, `Users.Phone` | Должность (до 120 символов) и рабочий телефон (до 32, только цифры, пробел, `+ - ( )`); меняет сам сотрудник через `PUT /api/profile` |
| `UserAvatars` | `UserId` (PK, FK на `Users`), `ContentType` (`image/png`/`image/webp`), `Data` (до 300 КБ, метаданные вырезаны), `Sha256` (версия для кэша и ETag), `Width`, `Height` (32–1024), `UpdatedAt` |
| `DistTradeEquipment` | `Code` (уникален), `Kind` (холодильник, витрина, стеллаж…), `Model`, `SerialNumber`, `BranchId`, `CustomerId`, `Status` (`in_stock → installed → repair → in_stock → written_off`), `InstalledOn`, `Version` (оптимистическая блокировка) |
| `IntegrationEvents` | Событие проведения/сторно; `Sequence` присваивается публикатором один раз после фиксации |

## Гарантии на уровне базы

| Гарантия | Механизм |
|---|---|
| Журнал аудита только дополняется | Триггер `audit_immutable`, цепочка хешей `AuditSeals` |
| Проведённый документ не изменяется и не удаляется | Триггер `posted_immutable` |
| Один документ на один запрос | Уникальный индекс `(CreatedBy, RequestKey)` |
| Одна смена кассы на дату | Уникальный индекс `(CashboxId, Date)` |
| Одно сторно на документ | Уникальные индексы `ReversalOfId`, `ReversalId` |
| Оплата не больше долга | `CK_Settlements_Amounts` |
| Отменить можно только неоплаченный долг | `CK_Settlements_Status` |
| Утверждённый документ не утверждён его автором | Ограничение в `V81SecurityApprovals` |
| Проведённый складской документ и журнал движений неизменяемы | Триггеры `dist_stock_document_guard`, `dist_stock_line_guard`, `dist_movements_append_only` |
| Событие интеграции неизменяемо | Триггер `integration_event_immutable` (разрешена только однократная публикация) |
| Склад-машина одна на машину | Уникальный индекс по `DistWarehouses.VehicleId` |

Формула остатка кассы: начальный остаток с датой не позже отчётной плюс проведённые приходы минус проведённые расходы. Сторно и обе стороны перевода являются обычными проведёнными документами.

## Проверка сохранности при копировании

`scripts/verify-backup.mjs` выгружает базу `_test`, восстанавливает её во временный кластер PostgreSQL и сравнивает число строк и хеш содержимого каждой из 77 таблиц, а также ограничения, индексы, триггеры и текущие значения последовательностей. Повторное восстановление поверх данных откатывается целиком, повреждённый, чужой и отсутствующий архив отклоняются. Результаты V10.1.2 — [TEST_RESULTS](v10.1.2/TEST_RESULTS.md).
