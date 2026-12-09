# V11: руководство по развёртыванию (F-035, F-036)

Документ описывает то, что реально есть в репозитории. Промышленная эксплуатация требует решения владельца,
отдельной инфраструктуры и приёмки (см. `NOT_IMPLEMENTED.md`).

## 1. Варианты

| Вариант | Файл | Назначение |
|---|---|---|
| Локальная разработка | `npm run setup`, `npm run dev` (`scripts/*.mjs`) | API + Vite, база из `.runtime/local.json`; при занятых портах `FAIZA_API_PORT=5090 FAIZA_WEB_PORT=5190 npm run dev` |
| Локальный Docker-стенд | `docker-compose.yml` (проект `faiza-cash`) | UI :8085, API :5085, `.env` по `.env.example` |
| Производственная схема | `docker-compose.production.yml` + `deploy/Caddyfile` + `deploy/provision-runtime-role.sql` | HTTPS через Caddy, отдельные роли БД для миграций и для работы, внутренняя сеть БД |

## 2. Производственная схема (как устроен `docker-compose.production.yml`)

1. `db` — PostgreSQL 18.3; суперпользователь миграций `faiza_migrator` (`MIGRATION_DB_PASSWORD`), том
   `postgres-production`, сеть `data` (`internal: true`, без выхода наружу).
2. `migrate` — `FaizaDistribution.Migrator` (`backend/Dockerfile.migrator`) применяет миграции и завершается.
   API в Production **не стартует**, если есть неприменённые миграции.
3. `provision-runtime` — создаёт/обновляет роль `faiza_runtime` (`RUNTIME_DB_PASSWORD`) : только DML без DDL, `UPDATE/DELETE/TRUNCATE` на `AuditEvents`, `AuditSeals`, `Approvals` отозваны.
4. `api` — ASP.NET Core на :8080, `ASPNETCORE_ENVIRONMENT=Production`; тома `/keys` (Data Protection) и
   `/backups`; доверенный прокси — только Caddy (`ForwardedHeaders__KnownProxies__0=172.30.2.2`), `AllowedHosts`
   = `FAIZA_DOMAIN`; refresh-cookie `Secure`, `SameSite=Strict`; второй фактор `REQUIRE_TWO_FACTOR` (по умолчанию
   `true`).
5. `frontend` — Nginx со статикой и строгой CSP.
6. `proxy` — Caddy 2.10, порты 80/443, автоматический TLS для `FAIZA_DOMAIN`; наружу проксируется только
   `/api/*` и фронтенд. `/health*` и `/metrics` снаружи недоступны.

Обязательные переменные (Compose остановится с ошибкой без них): `MIGRATION_DB_PASSWORD`, `RUNTIME_DB_PASSWORD`,
`JWT__KEY`, `SEED__ADMINPASSWORD`, `FAIZA_DOMAIN`, `BACKUP_INTERVAL_HOURS`, `BACKUP_ENCRYPTION_KEY` (32 байта
Base64). Почта восстановления — `RECOVERY_SMTP_*`, `RECOVERY_FROM` (необязательно). Значения хранятся только в
окружении сервера/менеджере секретов, не в репозитории; `.env.example` содержит лишь заглушки (проверяется в CI).

## 3. Порядок выката

1. Проверить, что зелёные гейты CI (`.github/workflows/verify.yml`): сборка, xUnit, frontend test/build, аудит
   NuGet и npm, скан секретов (дерево и история), проверка модели EF, API-наборы на PostgreSQL, браузерный E2E,
   контейнерный стенд.
2. Сделать резервную копию и убедиться, что она восстанавливается (`docs/v11/BACKUP_RECOVERY.md`).
3. `docker compose -p <имя установки> -f docker-compose.production.yml build`.
4. `docker compose -p <имя> -f docker-compose.production.yml up -d` — `migrate` и `provision-runtime` выполняются до
   `api` (`depends_on: service_completed_successfully`).
5. Проверки во внутренней сети (например, `docker compose exec api` или с хоста мониторинга):
   - `GET /health/live` → `{"status":"ok"}` (процесс жив);
   - `GET /health/ready` → `{"status":"ready"}`, иначе 503 «База данных недоступна» / «Есть неприменённые миграции»;
   - `GET /health` → `{"status":"ok","utc":...}` или 503;
   - `GET /metrics` с заголовком `X-Metrics-Token` (если задан `Observability__Metrics__Token`, ≥ 32 символов) или
     сессией администратора; анонимно — 401, другой роли — 403.
6. Ручная проверка: вход, 2FA, `/api/system/health` (администратор), создание резервной копии, журнал аудита.

Имя проекта Compose: используйте то, под которым установка уже работает (`docker compose ls`), иначе будут
созданы новые пустые тома. **Никогда** не выполняйте `docker compose down -v` на рабочей установке: команда
удаляет базу, ключи и копии.

## 4. Наблюдаемость

- Логи: JSON в консоль и в файлы по дням (`Logs:Directory`); каждая строка запроса несёт `CorrelationId`,
  ответ — заголовок `X-Correlation-Id` (принимается от клиента в безопасном формате или генерируется).
- Метрики Prometheus: `/metrics` (запросы по шаблону маршрута, гистограмма длительности, необработанные
  исключения, доступность БД, возраст последней копии, процесс). Пример конфигурации и правил —
  `deploy/monitoring/prometheus.yml`, `deploy/monitoring/alerts.yml` (Prometheus 3.x; подключите его к внутренней
  сети и добавьте внутреннее имя API в `AllowedHosts`).
- Трассировка: OpenTelemetry OTLP выключена по умолчанию; `Observability__Otlp__Enabled=true`,
  `Observability__Otlp__Endpoint`, `Observability__Otlp__ServiceName`.
- Grafana-дашборды в репозитории не поставляются (NOT_IMPLEMENTED).

## 5. Откат

- Приложение: вернуть предыдущие образы `api`/`frontend` (тег или коммит) и перезапустить; данные не удаляются.
- Схема БД: миграции только вперёд. Откат схемы — восстановление из копии, сделанной перед выкатом, в отдельную
  базу `*_recovered` (`FaizaDistribution.Restore`), проверка и переключение строки подключения по решению владельца.
  Операции, проведённые после копии, теряются — оцените RPO до решения.
- Staging-окружение и защита ветки `main` настраиваются владельцем репозитория (BLOCKED_OWNER_ACTION).

## 6. Ограничения

Высокая доступность, репликация, WAL/PITR, внешнее хранилище копий, независимый хост восстановления, Grafana и
внешний сбор логов не реализованы и требуют инфраструктуры владельца.
