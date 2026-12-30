# 25 вопросов комиссии

Пути даны от корня проекта. Сокращения: `API` = `backend/src/FaizaDistribution.Api`, `APP` = `backend/src/FaizaDistribution.Application`, `INF` = `backend/src/FaizaDistribution.Infrastructure`, `DOM` = `backend/src/FaizaDistribution.Domain`.

| № | Вопрос | Короткий ответ | Где доказательство |
|---|---|---|---|
| 1 | Из каких частей состоит система? | API на .NET, интерфейс на React, база PostgreSQL. Сервер разделён на слои. | `CLAUDE.md`, `backend/tests/FaizaDistribution.UnitTests/ArchitectureTests.cs` |
| 2 | Как вы следите за слоями? | Тест проверяет ссылки проектов и сборок. | `backend/tests/FaizaDistribution.UnitTests/ArchitectureTests.cs` |
| 3 | Почему деньги не float? | `decimal`, не больше двух знаков после запятой; сумма документа больше нуля. | `DOM/ValueObjects/Money.cs` |
| 4 | Как передаются суммы в браузер? | Строками, чтобы JavaScript не потерял точность. | `API/Middleware/RequestMiddleware.cs` (`DecimalStringConverter`) |
| 5 | Что будет, если два кассира проводят расход одновременно? | Транзакция уровня Serializable и блокировка строк; конфликт повторяется или возвращает 409. | `INF/Services/LedgerService.cs` |
| 6 | Как избежать взаимной блокировки? | Единый порядок: документ, касса, смена. В переводе кассы блокируются по возрастанию номера. | `INF/Services/LedgerService.cs`, `INF/Services/TransferService.cs` |
| 7 | Двойное нажатие создаст два документа? | Нет: у запроса есть ключ. Повтор возвращает тот же документ, другой запрос с этим ключом — конфликт. | `API/Controllers/OperationEndpoints.cs` |
| 8 | Можно ли изменить проведённый документ? | Нет, это запрещает триггер в базе. | `INF/Migrations/20261112060000_ImmutableLedger.cs` |
| 9 | Как тогда исправить ошибку? | Сторно: обратный документ на ту же сумму с причиной. | `APP/Services/ReversalRules.cs`, `API/Controllers/OperationEndpoints.cs` |
| 10 | Откуда берётся остаток кассы? | Вычисляется отдельным сервисом по проведённым операциям и начальным остаткам. | `INF/Services/BalanceService.cs` |
| 11 | Кто согласует крупный расход? | Бухгалтер или руководитель (также директор и финансовый директор); не автор документа. Порог задаёт организация. | `APP/Services/ApprovalRules.cs`, `API/Controllers/ApprovalEndpoints.cs` |
| 12 | Что если в кассе не та сумма при закрытии смены? | Нужна причина; расхождение сохраняется и ждёт решения, остаток не подгоняется. | `API/Controllers/ShiftEndpoints.cs` |
| 13 | Как хранятся пароли? | PBKDF2-SHA512, 600 000 итераций, случайная соль; не меньше 10 знаков с буквой и цифрой. | `INF/Identity/IdentityServices.cs` |
| 14 | Есть ли двухфакторный вход? | Да, одноразовые коды на 30 секунд (RFC 6238). В рабочей конфигурации он включён как обязательный для ролей из настройки; на демо-стенде не требуется. | `INF/Identity/TwoFactor.cs`, `API/appsettings.Production.json`, `API/Middleware/AccessMiddleware.cs` |
| 15 | Как защищён вход от подбора? | Ограничение частоты запросов и временная блокировка после неудачных кодов второго фактора. | `API/Configuration/RateLimitPolicies.cs`, `API/Controllers/AuthEndpoints.cs` |
| 16 | Если кнопку скрыть, но отправить запрос вручную? | Сервер всё равно проверит роль и доступ к кассе. | `API/Middleware/AccessMiddleware.cs`, `API/Controllers/OperationEndpoints.cs` |
| 17 | Видит ли кассир чужие кассы? | Нет: доступ к кассам назначается сотруднику, филиалы определяются по этим кассам. | `API/Authorization/BranchScope.cs` |
| 18 | Можно ли администратору проводить деньги? | В рабочей конфигурации включено разделение обязанностей: администратор без роли бухгалтера, кассира или руководителя не может менять финансовые данные. | `INF/Identity/FinancialDutyPolicy.cs`, `API/appsettings.Production.json` |
| 19 | Можно ли подчистить журнал действий? | Изменение и удаление записей запрещены триггером; дополнительно есть цепочка хэшей SHA-256. Это не защита от того, кто полностью управляет сервером базы. | `INF/Migrations/20261112060000_ImmutableLedger.cs`, `INF/Services/AuditSealer.cs` |
| 20 | Как устроен обмен с 1С? | 1С забирает события и подтверждает приём. **Настоящая 1С не проверялась.** | `API/Controllers/IntegrationEndpoints.cs`, `integrations/1c/README.md` |
| 21 | Может ли событие для 1С потеряться после проведения? | Оно создаётся триггером в той же транзакции: либо есть и документ, и событие, либо ничего. | `INF/Migrations/20261205163934_V1011IntegrationOutbox.cs` |
| 22 | Как 1С входит в систему? | Отдельный клиент с идентификатором и секретом и ограниченными правами; в базе хранится только хэш секрета. | `INF/Identity/IntegrationCredentials.cs`, `API/Authorization/IntegrationClientAuthentication.cs` |
| 23 | Опасна ли выгрузка CSV в Excel? | Ячейки, похожие на формулы, экранируются; выгрузка ограничена 10 000 строк. | `API/Controllers/ReportEndpoints.cs` |
| 24 | Что с резервными копиями? | Копии шифруются (AES-GCM). Восстановление проверялось в отдельную базу, на другом сервере — нет. | `INF/Services/BackupCrypto.cs`, `docs/v11/KNOWN_LIMITATIONS.md` |
| 25 | Какие слабые места у проекта? | Цели по скорости записи под нагрузкой не достигнуты; перевод на таджикский проверял ИИ, а не носитель; ИИ-помощник не проверен на настоящей модели; 1С не проверена. | `docs/v11/KNOWN_LIMITATIONS.md`, `integrations/1c/README.md` |

Если спрашивают то, чего вы не проверяли, так и отвечайте: «это не проверялось».
