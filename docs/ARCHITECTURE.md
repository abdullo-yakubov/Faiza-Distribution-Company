# Архитектура FAIZA Distribution Company 10.1.2

Модульный монолит. Правила учёта лежат в Application, хранение и интеграции — в Infrastructure, HTTP — в Api. Зависимости направлены к Domain. Документ описывает фактическое состояние исходного кода на 06.12.2026 (V10.1.2).

## Слои и проекты

| Проект | Назначение |
|---|---|
| `FaizaDistribution.Domain` | Сущности (`Entities/`, по классу на файл), `Money`, `Quantity`. Без зависимостей |
| `FaizaDistribution.Application` | DTO (`DTOs/`), интерфейсы сервисов, чистые правила (`BalanceRules`, `ShiftRules`, `SettlementRules`, `ReversalRules`), `Texts` (RU/TG для PDF/CSV), `MoneyWords`, проверки `AvatarImage` и `AssistantAnswerValidator` |
| `FaizaDistribution.Infrastructure` | `CashDb` (EF Core + Npgsql), 24 миграции, `LedgerService`, `BalanceService`, `TransferService`, складские `StockService`/`StockDocumentService`, `BackupService`/`BackupCrypto`, `PdfReport` (QuestPDF), 2FA, ИИ-ассистент (`AssistantService`) |
| `FaizaDistribution.Api` | Minimal API: эндпоинты — partial-методы `ApiEndpoints` (`Controllers/*Endpoints.cs`) и группа `/api/distribution`; middleware ошибок, заголовков, CSRF, доступа и лимитов |
| `FaizaDistribution.Migrator` | Применяет миграции в Production (API в Production с ожидающими миграциями не запускается) |
| `FaizaDistribution.Restore` | Утилита восстановления копии в отдельную базу |
| `frontend` | React 19 + Vite 7, JSX, hash-маршрутизация, Recharts, иконки Lucide и Phosphor, темы light/dark, языки RU/TG/EN |

## 1. Общая архитектура

```mermaid
flowchart LR
  U[Браузер: React 19, RU/TG/EN] -->|JSON, JWT, HttpOnly refresh cookie, X-Faiza-Request| N[Nginx :8085 / Caddy :443]
  N -->|/api/*| A[Api: Minimal API + middleware]
  A --> P[Application: правила, DTO, интерфейсы]
  A --> I[Infrastructure: EF Core, Ledger, Balance, Stock, Backup, PDF, Assistant]
  I --> P
  P --> D[Domain: сущности, Money]
  I --> DB[(PostgreSQL 18)]
  MG[Migrator] --> DB
  I -->|pg_dump / pg_restore| R[(База *_restore)]
  I -->|HTTP JSON, structured output| O[Ollama: локальная LLM, необязательно]
  EXT[Внешняя учётная система] -->|/api/integration/v1: admin, accountant; чтение — auditor| A
```

| Компонент | Назначение |
|---|---|
| `IBalanceService` | Единственный источник остатков для API, панели, кассовой книги, CSV и PDF |
| `ILedgerService` | Проведение документа в транзакции Serializable, нумерация, сторно |
| `ITransferService` | Межкассовый перевод: два документа, блокировки обеих касс и смен, одна транзакция |
| `ICashboxAccess`, `BranchScope` | Доступ сотрудника к кассам и филиалам; филиалы выводятся из назначенных касс |
| `StockService`, `StockDocumentService` | Остатки по ячейке/партии/состоянию, журнал движений, складские документы |
| `BackupService`, `BackupCrypto` | Копии `pg_dump`, AES-256-GCM, проверка восстановления только в базу `*_restore` |
| `AssistantService`, `AssistantAnswerValidator` | Факты считаются в C#, модель только формулирует; ответ сверяется с фактами |
| `CashDb.SaveChangesAsync` | Технический аудит каждого изменения (`data_*`) |

Новые сценарии с деньгами оформляются сервисом в Application/Infrastructure, а не кодом в эндпоинте: [ADR-0001](adr/0001-scenarii-vne-endpointov.md).

## Варианты использования (9 ролей)

```mermaid
flowchart LR
  AD((admin)) --> a1[Филиалы, кассы, начальный остаток]
  AD --> a2[Сотрудники, доступ, безопасность, копии]
  BU((accountant)) --> b1[Документы, сторно, банк, казначейство]
  BU --> b2[Задолженности и оплаты, отчёты]
  KA((cashier)) --> k1[Смена, приход, расход, перевод, приём денег представителя]
  RU((manager)) --> r1[Расписки, задолженности, ERP: закупки, продажи, склады]
  AU((auditor)) --> u1[Журнал, отчёты — только чтение]
  SK((storekeeper)) --> s1[Склады, ячейки, складские документы, отгрузка]
  SR((sales_rep)) --> s2[Свои заказы клиентов, CRM]
  LG((logistician)) --> l1[Автопарк, рейсы, доставка]
  MK((marketer)) --> m1[Кампании, торговое оборудование]
```

Полная матрица по фактическим политикам эндпоинтов — [RBAC_MATRIX](v10/RBAC_MATRIX.md).

## 2. Аутентификация JWT

```mermaid
sequenceDiagram
  participant B as Браузер
  participant A as API
  participant D as PostgreSQL
  B->>A: POST /api/auth/login (логин, пароль, код 2FA)
  A->>D: Сотрудник, счётчик неудачных попыток, блокировка
  A->>A: PBKDF2 (и для неизвестного логина), TOTP или резервный код
  A->>D: Сеанс (Sessions), хеш refresh-токена, аудит
  A-->>B: JWT 15 мин + HttpOnly cookie 7 дней
  B->>A: Запрос с JWT и X-Faiza-Request
  A->>D: AccessMiddleware: версия сеанса, активность, роли, блокировка рабочего места
  B->>A: POST /api/auth/refresh
  A->>D: Старый токен отозван, выдан новый (ротация)
  Note over A,D: Повторное использование старого refresh-токена отзывает все сеансы сотрудника
```

## 3. Проведение финансовой операции

```mermaid
sequenceDiagram
  participant A as API
  participant L as LedgerService
  participant D as PostgreSQL
  A->>L: Post(id, ожидаемая версия, RequestKey)
  L->>D: BEGIN SERIALIZABLE; FOR UPDATE: документ → касса → смена
  L->>L: Доступ к кассе, версия, открытая смена на дату, лимит, остаток ≥ 0 на каждую дату
  L->>D: Номер, статус posted, аудит; триггер создаёт IntegrationEvent
  L->>D: COMMIT
  Note over L,D: 40001/40P01 → 409; любая ошибка откатывает документ, номер, аудит и событие
```

## 4. Межкассовый перевод

```mermaid
sequenceDiagram
  participant C as Кассир
  participant T as TransferService
  participant D as PostgreSQL
  C->>T: Перевод (касса-источник, касса-получатель, сумма, RequestKey)
  T->>D: BEGIN SERIALIZABLE; блокировка касс и смен по возрастанию Id
  T->>T: Остаток источника на дату, лимит получателя, открытые смены
  T->>D: РКО в источнике + ПКО в получателе, Transfer, аудит
  T->>D: COMMIT (оба документа или ни одного)
  Note over T,D: Стороны перевода нельзя сторнировать по отдельности — оформляется обратный перевод
```

## 5. Сторнирование

```mermaid
flowchart TD
  S[Запрос сторно с причиной] --> C{Документ проведён, не сторно,<br/>не сторона перевода?}
  C -- нет --> E[409]
  C -- да --> R[Новый документ противоположного типа:<br/>та же касса, сумма, категория, контрагент]
  R --> P[Проведение через LedgerService]
  P --> A[Погашения долга, сделанные платежом, отменяются]
  A --> U[Уникальные индексы ReversalOfId / ReversalId:<br/>одно сторно на документ]
```

## 6. Частичное погашение задолженности

```mermaid
sequenceDiagram
  participant B as Бухгалтер
  participant S as Settlement / Allocation
  participant D as PostgreSQL
  B->>S: Платёж (ПКО/РКО или банк) с распределением на долг
  S->>D: Блокировка задолженности
  S->>S: Сумма > 0 и ≤ остатка долга (защита от переплаты)
  S->>D: PaymentAllocation, Paid += сумма, статус partial/paid (SettlementRules.StatusFor)
  Note over S,D: CK_Settlements_Amounts в базе не даёт Paid > Amount даже при гонке
```

## 7. Integration Outbox

```mermaid
sequenceDiagram
  participant L as LedgerService
  participant D as PostgreSQL
  participant P as Публикатор
  participant X as Внешняя система
  L->>D: Проведение/сторно Operations (в транзакции)
  D->>D: Триггер operations_integration_event → IntegrationEvents (Sequence = NULL)
  P->>D: После фиксации: Sequence = nextval, PublishedAt (единственный разрешённый UPDATE)
  X->>D: GET /api/integration/v1/events?after=курсор
  Note over D: Событие неизменяемо (триггер integration_event_immutable); курсор по Sequence не пропускает поздно зафиксированные документы
```

## 8. Резервное копирование и восстановление

```mermaid
flowchart LR
  ADM[admin] -->|POST /api/backups| B[BackupService]
  B -->|pg_dump -Fc| F[(cash-*.dump + манифест SHA-256)]
  F -->|AES-256-GCM, если задан ключ| F
  ADM -->|POST /api/backups/id/verify| V[pg_restore --list, контрольная сумма]
  ADM -->|POST /api/backups/id/restore-test| T{Имя базы оканчивается на _restore<br/>и отличается от рабочей?}
  T -- нет --> X[409, восстановление остановлено]
  T -- да --> RS[pg_restore --single-transaction в *_restore]
  RS --> CMP[Сверка числа строк и итогов]
```

Идентификатор копии проверяется регулярным выражением `^cash-[a-zA-Z0-9-]+$`, поэтому `..`, `/`, `\` и `%00` не доходят до файловой системы. Все действия с копиями — только `admin`, с лимитом частоты и аудитом.

## 9. WMS и ERP

```mermaid
flowchart LR
  PO[Заказ поставщику] -->|приёмка| GR[Поступление: партия, ячейка]
  GR --> SB[(DistStockBalances:<br/>ячейка × партия × состояние)]
  SD[Складские документы:<br/>оприходование, перемещение, списание,<br/>инвентаризация, смена состояния] -->|проведение, FOR UPDATE остатка| SB
  SB --> SM[(DistStockMovements:<br/>журнал только дополняется)]
  SO[Заказ клиента: pre_selling / van_selling] -->|резерв FEFO| SB
  SO -->|отгрузка| SH[Shipment] --> SB
  SH --> AR[Дебиторская задолженность]
  GR --> AP[Кредиторская задолженность]
  TR[Рейс доставки] --> SH
  VW[Склад-машина Kind=vehicle] --- SO
```

Остаток не уходит в минус (проверка под блокировкой строки остатка), проведённый документ и журнал движений защищены триггерами, исправление — сторнирующим документом. Сверка `/api/distribution/stock/reconciliation` сравнивает остатки с суммой журнала.

## 10. AI Analytics

```mermaid
sequenceDiagram
  participant U as Сотрудник
  participant A as AssistantService
  participant D as PostgreSQL
  participant O as Ollama
  U->>A: POST /api/assistant/ask (вопрос)
  A->>A: Классификатор намерения; отказ для prompt injection и посторонних тем
  A->>D: Факты в C# с учётом ролей и филиалов (factId, валюта, период)
  A->>O: Факты + вопрос, format = JSON-схема, think=false, таймаут
  O-->>A: {"sentences":[{"text","factIds"}]}
  A->>A: AssistantAnswerValidator: числа, знак, валюта, филиал, период, причинность
  A-->>U: Ответ модели или детерминированный шаблон (недоступность, таймаут, нарушение)
  Note over A,O: Модель не выполняет SQL, не проводит документы и не видит секретов
```

## 11. Docker и развёртывание

```mermaid
flowchart TB
  subgraph dev [docker-compose.yml — проект faiza-cash]
    FE[frontend: Nginx :8085 → 80] -->|/api, resolver 127.0.0.11| API[api :5085 → 8080]
    API --> DB[(db: postgres 18.3, порт не публикуется)]
    RDB[restore-db: создаёт faiza_cash_restore] --> DB
  end
  subgraph prod [docker-compose.production.yml]
    CA[proxy: Caddy :80/:443, HTTPS] --> FE2[frontend]
    CA --> API2[api]
    MIG[migrate: Migrator] --> DB2[(db, сеть data)]
    PROV[provision-runtime: роль без прав DDL] --> DB2
    API2 --> DB2
  end
```

## Порты и окружения

| Окружение | Интерфейс | API | Примечание |
|---|---|---|---|
| `npm run dev` | 127.0.0.1:5173 | localhost:5080 | Порты меняются `FAIZA_WEB_PORT` / `FAIZA_API_PORT` (на машине разработки заняты, используются 5190 / 5090) |
| API-тесты `tests/*.mjs` | — | 127.0.0.1:5081 | База `<имя>_test`, общий замок `.runtime/database-tests.lock` |
| Браузерный сценарий `tests/e2e/workday.mjs` | 127.0.0.1:5183 | 127.0.0.1:5081 | Vite + API из Debug-сборки |
| Docker Compose (dev) | http://localhost:8085 | http://localhost:5085 | Только loopback, база наружу не публикуется |
| Production | https://`FAIZA_DOMAIN` | через Caddy `/api/*` | Открыты только 80/443 |

## CI/CD

`.github/workflows/verify.yml`: сборка и xUnit, frontend-тесты и сборка, аудит NuGet и npm, `dotnet ef migrations has-pending-model-changes`, сканирование секретов (gitleaks), API-наборы на PostgreSQL (включая `v1012.mjs`), браузерный сценарий рабочего дня, контейнеры (health, заголовки, CSP, отображение фото под CSP Nginx — `tests/e2e/avatar-csp.mjs`).
