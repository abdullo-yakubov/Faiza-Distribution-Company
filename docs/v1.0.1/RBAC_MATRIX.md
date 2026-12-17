# RBAC matrix — V1.0.1

Источник истины: `backend/src/FaizaDistribution.Application/Services/PermissionRegistry.cs`. Таблицы ниже сгенерированы из него.

## Как проверяется доступ

1. По умолчанию запрещено: право есть, только если перечислено в реестре или получено действующим делегированием.
2. Эндпоинты V1.0.1 проверяют право реестра (`RequirePermission`). Эндпоинты, существовавшие раньше, сохраняют проверку по ролям (совместимость, решение D3); делегирование на них не действует.
3. Поверх права проверяются область данных (филиал, касса, склад, владелец), состояние документа и лимиты согласования.
4. Меню и кнопки на фронтенде строятся из `/api/auth/permissions`, но защитой не являются.

## Роли

| № | Код в БД | Каноническое имя | Название | Область | Ответственность |
|--:|---|---|---|---|---|
| 1 | `superadmin` | superadmin | Супер-администратор | company | Технические настройки, управление доступом, политики безопасности и восстановление. |
| 2 | `admin` | admin | Администратор | company | Учётные записи, назначение разрешённых ролей, справочники и настройки. |
| 3 | `director` | ceo | Директор | company | Показатели компании, стратегия, контроль структуры и согласования верхнего уровня. |
| 4 | `cfo` | cfo | Финансовый директор | company | Планирование, движение денег, контроль казначейства, бюджеты, риски и лимиты согласования. |
| 5 | `chief_accountant` | chief_accountant | Главный бухгалтер | company | Контроль учёта, отчётность, сверки, закрытие периодов и разрешённые исправления. |
| 6 | `accountant` | accountant | Бухгалтер | assigned | Назначенные учётные документы, сверка, дебиторская и кредиторская задолженность. |
| 7 | `cashier` | cashier | Кассир | assigned | Назначенные кассы, смены, приход и расход, сверка остатка. |
| 8 | `branch_manager` | branch_manager | Руководитель филиала | branch | Работа филиала, сотрудники, планы продаж, показатели и согласования в своём филиале. |
| 9 | `manager` | manager | Руководитель | branch | Назначенные процессы, клиенты, задачи, заказы и делегированные согласования. |
| 10 | `hr` | hr | Кадры | company | Личные карточки, назначения в структуре и кадровая аналитика. |
| 11 | `storekeeper` | storekeeper | Кладовщик | assigned | Остатки назначенного склада, приёмка, отбор, отгрузка и инвентаризация. |
| 12 | `sales_rep` | sales_rep | Торговый представитель | own | Закреплённые клиенты, заказы, визиты, планы и сбор оплаты. |
| 13 | `logistician` | logistician | Логист | branch | Маршруты, планирование доставки, назначение транспорта и контроль рейсов. |
| 14 | `marketer` | marketer | Маркетолог | branch | Кампании, акции, бюджеты и аналитика. |
| 15 | `auditor` | auditor | Аудитор | company | Только чтение разрешённых данных, доказательства аудита и отчёты. |
| 16 | `procurement_specialist` | procurement_specialist | Специалист по снабжению | branch | Поставщики, заявки на закупку, заказы поставщикам и контроль поставок. |
| 17 | `treasurer` | treasurer | Казначей | company | Банковские счета, движение денег и проведение уже согласованных платежей. |
| 18 | `driver` | driver | Водитель | own | Назначенные рейсы, адреса доставки, статусы и подтверждение доставки. |

Область: company — вся компания; branch — свои филиалы; assigned — назначенные кассы и склады; own — только свои записи.

Технические идентичности и интеграционные клиенты не входят в эти 18 ролей.

## Модуль × роль

### Центр руководителя (`executive`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read, export |
| `cfo` | read, export |
| `auditor` | read |

### Финансы (`finance`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read, export |
| `cfo` | read, create, update_draft, approve, reject, export, configure |
| `chief_accountant` | read, export |
| `accountant` | read, create, update_draft, delete_draft |
| `manager` | read |
| `auditor` | read, export |
| `treasurer` | read |

### Казначейство (`treasury`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read, approve, reject, configure, export |
| `chief_accountant` | read |
| `accountant` | read, create |
| `auditor` | read |
| `treasurer` | read, post, execute, export |

### Бухгалтерия (`accounting`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read |
| `chief_accountant` | read, create, update_draft, approve, reverse, post, export, configure |
| `accountant` | read, create, update_draft, post, export |
| `auditor` | read, export |

### Касса (`cash`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read |
| `chief_accountant` | read, reverse |
| `accountant` | read, create, post |
| `cashier` | read, create, update_draft, post |
| `manager` | read |
| `auditor` | read |

### Согласования (`approvals`)

| Роль | Действия |
|---|---|
| `director` | read, approve, reject, delegate |
| `cfo` | read, approve, reject, configure, delegate |
| `chief_accountant` | read, approve, reject, configure, delegate |
| `accountant` | read, approve, reject |
| `cashier` | read |
| `branch_manager` | read, approve, reject, delegate |
| `manager` | read, approve, reject, delegate |
| `auditor` | read |
| `treasurer` | read |

### Организационная структура (`organization`)

| Роль | Действия |
|---|---|
| `admin` | read, create, update_draft, delete_draft, assign, configure |
| `director` | read |
| `cfo` | read |
| `chief_accountant` | read |
| `accountant` | read |
| `cashier` | read |
| `branch_manager` | read |
| `manager` | read |
| `hr` | read, create, update_draft, assign |
| `storekeeper` | read |
| `sales_rep` | read |
| `logistician` | read |
| `marketer` | read |
| `auditor` | read |
| `procurement_specialist` | read |
| `treasurer` | read |

### Пользователи и доступ (`access`)

| Роль | Действия |
|---|---|
| `superadmin` | read, assign, configure, audit, export |
| `admin` | read, assign, audit, export |
| `director` | read |
| `auditor` | read |

### Цели и показатели (`strategy`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read, create, update_draft, approve, assign |
| `cfo` | read, create, update_draft |
| `accountant` | read |
| `branch_manager` | read, create, update_draft, assign |
| `manager` | read |
| `storekeeper` | read |
| `sales_rep` | read |
| `logistician` | read |
| `marketer` | read |
| `auditor` | read |
| `procurement_specialist` | read |

### Филиалы (`branches`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read, export |
| `cfo` | read |
| `chief_accountant` | read |
| `accountant` | read |
| `branch_manager` | read, update_draft, export |
| `manager` | read |
| `auditor` | read |

### Снабжение (`procurement`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read, approve, reject |
| `cfo` | read, approve, reject, configure |
| `accountant` | read |
| `branch_manager` | read, create, approve, reject |
| `manager` | read, create, update_draft, approve, reject |
| `storekeeper` | read, create, receive |
| `auditor` | read |
| `procurement_specialist` | read, create, update_draft, delete_draft, execute, export |

### Доставка (`delivery`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `manager` | read |
| `logistician` | read |
| `auditor` | read |
| `driver` | read, execute |

### Бизнес-процессы (`processes`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read |
| `chief_accountant` | read |
| `accountant` | read |
| `cashier` | read |
| `branch_manager` | read |
| `manager` | read |
| `storekeeper` | read |
| `logistician` | read |
| `auditor` | read |
| `procurement_specialist` | read |
| `treasurer` | read |

### Продажи (`sales`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read |
| `accountant` | read |
| `branch_manager` | read, approve |
| `manager` | read, create, update_draft, approve |
| `storekeeper` | read |
| `sales_rep` | read, create, update_draft |
| `auditor` | read |

### Склад (`warehouse`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `accountant` | read |
| `manager` | read |
| `storekeeper` | read, create, update_draft, post, execute |
| `logistician` | read |
| `auditor` | read |
| `procurement_specialist` | read |

### Логистика (`logistics`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `accountant` | read |
| `manager` | read |
| `logistician` | read, create, update_draft, execute, assign |
| `auditor` | read |

### Маркетинг (`marketing`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `manager` | read |
| `marketer` | read, create, update_draft, configure, export |
| `auditor` | read |

### Кадры (`hr`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `branch_manager` | read |
| `hr` | read, create, update_draft, export |

### Аудит (`audit`)

| Роль | Действия |
|---|---|
| `admin` | read |
| `director` | read |
| `cfo` | read |
| `chief_accountant` | read |
| `auditor` | read, export, audit |

### Система (`system`)

| Роль | Действия |
|---|---|
| `superadmin` | read, configure, execute, audit |
| `admin` | read, configure |

## Несовместимые сочетания ролей

«Блокирует» — новое назначение отклоняется с 409. Уже существующие сочетания не ломаются, а показываются как предупреждение.

| Роли | Действие | Причина |
|---|---|---|
| `treasurer` + `cashier` | блокирует | Один сотрудник не может и вести кассу, и проводить казначейские платежи. |
| `treasurer` + `accountant` | блокирует | Тот, кто готовит платёж, не должен его проводить. |
| `treasurer` + `cfo` | блокирует | Тот, кто согласует платежи, не должен их проводить. |
| `treasurer` + `procurement_specialist` | блокирует | Тот, кто выбирает поставщика, не должен платить ему. |
| `procurement_specialist` + `storekeeper` | блокирует | Тот, кто заказывает товар, не должен принимать его на склад. |
| `procurement_specialist` + `manager` | предупреждает | Заявитель закупки и согласующий совмещены в одном лице. |
| `cashier` + `accountant` | предупреждает | Кассовые операции и их учёт выполняет один сотрудник. |
| `admin` + `accountant` | предупреждает | Администрирование доступа совмещено с финансовыми операциями. |
| `admin` + `cashier` | предупреждает | Администрирование доступа совмещено с кассовыми операциями. |
| `driver` + `storekeeper` | предупреждает | Отгрузка со склада и доставка выполняются одним сотрудником. |
| `auditor` + любая из: accountant, cashier, manager, chief_accountant, storekeeper, procurement_specialist, treasurer | предупреждает (кроме director и cfo) | Аудитор не должен проверять собственные операции. |

## Дополнительные правила

- Роли своей учётной записи расширяет только супер-администратор.
- Делегируются только права `read`, `approve`, `reject` (кроме модулей access, system, audit), только собственные, не себе, не более чем на 90 дней, с основанием. Получатель не получает область шире, чем у делегирующего. Отзыв и истечение действуют со следующего запроса.
- Заявка на закупку согласуется только при настроенном лимите «authority»: без лимита согласовать не может никто. Автор не согласует свою заявку.
- Казначей проводит только уже согласованные платежи и не может их согласовать или отклонить.
- `FinancialDutyPolicy` не менялась: администратор не получает финансовые операции только потому, что он администратор.
