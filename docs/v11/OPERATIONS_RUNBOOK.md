# V11: эксплуатационный регламент (F-034, F-036)

Команды Compose даны для производственной схемы: `docker compose -p <имя> -f docker-compose.production.yml ...`
(далее `dc`). Секреты не выводить в консоль и не вставлять в тикеты.

## 1. Запуск и проверка

1. `dc ps` — `db` healthy, `migrate` и `provision-runtime` завершились с кодом 0, `api`/`frontend`/`proxy` запущены.
2. `/health/live` → 200; `/health/ready` → 200 `{"status":"ready"}`; 503 означает недоступную БД или
   неприменённые миграции (запустить `migrate`, затем перезапустить `api`).
3. Администратор: раздел «Безопасность/Система» (`/api/system/health`) — задержка БД, неприменённые миграции,
   почта, копии, незапечатанные события аудита, незакрытые смены прошлых дней.

## 2. Ежедневно

| Проверка | Как | Норма |
|---|---|---|
| Резервная копия | `/api/backups/status` или метрика `faiza_backup_last_success_timestamp_seconds` | последняя успешная копия моложе 24 ч, `faiza_backup_last_failed = 0` |
| Ошибки сервера | `faiza_unhandled_exceptions_total`, алерт `FaizaUnhandledExceptions` | рост — найти запрос по `X-Correlation-Id` в JSON-логах |
| Сверка кассы | `/api/reports/cash-reconciliation?cashboxId=&from=&to=` по каждой кассе | без расхождений |
| Целостность аудита | `/api/audit/integrity` | цепочка печатей цела |
| Незакрытые смены | `/api/system/health` → `unclosedShiftsFromPreviousDays` | 0 |
| Отказы доступа | алерт `FaizaAccessDeniedSpike`, журнал аудита `access_denied` | нет всплесков |

## 3. Еженедельно / ежемесячно

- Выгрузка копий вне тома (`docker compose cp api:/backups ./backups-export`) или `scripts/backup/backup-321.mjs`
  с вторым носителем; внешняя (off-host) копия — после настройки владельцем.
- Ежемесячно — учение по восстановлению `node scripts/backup/restore-verify.mjs`; записать `rtoMinutes`,
  `rpoHours` в журнал эксплуатации.
- Свободное место на дисках БД и копий (алерт `FaizaDiskSpaceLow`, нужен node_exporter).
- Аудит зависимостей (CI делает при каждом push): `dotnet list backend/FaizaDistribution.sln package --vulnerable
  --include-transitive`, `npm audit` в `frontend` и `tests/e2e`.

## 4. Типовые ситуации

### API недоступен

1. `dc ps`, `dc logs --tail=200 api` (ищите `CorrelationId`, исключения запуска).
2. «pending migrations» в Production — запустить `dc run --rm migrate`, затем `dc up -d api`.
3. Ошибка ключа Data Protection/JWT — проверить, что том `/keys` подключён и `JWT__KEY` задан; не создавать новый
   том ключей (2FA-коды и ссылки восстановления перестанут работать).
4. После перезапуска `api` Nginx сам перерезолвит имя (`resolver 127.0.0.11`); если UI отвечает 502 дольше 10 с —
   `dc restart frontend`.

### База недоступна / медленная

`dc logs db`, `pg_isready`; при 409 под нагрузкой — конфликты сериализации (алерт `FaizaConflictSpike`):
клиент повторяет запрос с тем же `RequestKey`, это штатно. Длительные блокировки — `pg_stat_activity`.

### Копия не создаётся

`/api/backups/status` → `error`; частые причины: нет места, неверный `Backups__EncryptionKey`, недоступен
`MirrorDirectory`. Исправить и запустить копию вручную из раздела «Резервные копии» (администратор).

### Высокая задержка

Алерты `FaizaReadLatencyHigh`/`FaizaWriteLatencyHigh`: найти маршрут по метке `route` в
`faiza_http_request_duration_seconds`, проверить план запроса и блокировки. Нагрузочные прогоны — только на
локальном стенде (`tests/load/README.md`).

## 5. Восстановление

1. Остановить запись: `dc stop api` (UI покажет недоступность).
2. Сохранить текущее состояние (копия тома БД или `pg_dump`), даже если база повреждена.
3. Восстановить копию в отдельную базу `faiza_..._recovered` утилитой `FaizaDistribution.Restore`
   (`FAIZA_BACKUP_KEY`, `FAIZA_RESTORE_DB`), выполнить проверки из `BACKUP_RECOVERY.md`, раздел 4.
4. Переключить строку подключения только после приёмки владельцем; записать фактические RPO/RTO и перечень
   операций, введённых после копии (их нужно провести повторно).

## 6. Чего нет

Дежурной смены, Grafana, централизованного сбора логов, HA и PITR в проекте нет; алерты — пример правил
Prometheus без настроенного Alertmanager.
