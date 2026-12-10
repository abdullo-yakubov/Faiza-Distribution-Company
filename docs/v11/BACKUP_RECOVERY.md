# V11: резервное копирование и восстановление (F-030, F-031)

Требования — `MASTER_TECHNICAL_SPECIFICATION.md` (F-030, F-031). Пилотные цели: **RPO ≤ 24 ч, RTO ≤ 2 ч**;
производственные цели согласует владелец.

## 1. Механизмы, которые уже есть в коде

| Механизм | Где | Что делает |
|---|---|---|
| Резервная копия из API | `BackupService` (`Infrastructure/Services`), `/api/backups*` (только admin) | `pg_dump --format=custom` в согласованном снимке, файлы `cash-*.dump` в `Backups:Directory` (в Compose — том `/backups`), шифрование `Backups:EncryptionKey` (32 байта Base64), статус в `status.json` |
| Расписание | `Backups:IntervalHours` (в production Compose обязателен) | автоматические копии; 0 — выключено |
| Хранение | `Backups:RetentionDays` (по умолчанию 30), `ArchiveRetentionDays` | удаление/архивирование старых копий |
| Вторая копия | `Backups:MirrorDirectory` | каждая зашифрованная копия дублируется в другой каталог (другой диск/сетевой ресурс) |
| Проверка восстановления в API | `ConnectionStrings:RestoreTest` | проверочное восстановление в отдельную базу `*_restore` |
| Утилита восстановления | `backend/src/FaizaDistribution.Restore` | восстанавливает `cash-*.dump` (в т.ч. зашифрованный, ключ `FAIZA_BACKUP_KEY`) только в базу с именем `faiza_..._restore` или `faiza_..._recovered` |
| Изолированная проверка | `scripts/verify-backup.mjs` | поднимает временный кластер `initdb`, сверяет данные, ограничения, индексы, триггеры и последовательности до и после восстановления |
| Метрики | `/metrics`: `faiza_backup_last_success_timestamp_seconds`, `faiza_backup_last_failed` | алерты `FaizaBackupMissing/NeverSucceeded/Failed` в `deploy/monitoring/alerts.yml` |

## 2. Скрипты 3-2-1 (V11)

`scripts/backup/` — без зависимостей, Node 22 + клиентские утилиты PostgreSQL 18 (`PG_BIN`/`FAIZA_PG_BIN`).

### `backup-321.mjs` — три копии

| Копия | Настройка | Примечание |
|---|---|---|
| 1. Основная | `FAIZA_BACKUP_PRIMARY_DIR` (по умолчанию `.runtime/backups/321/primary`) | `pg_dump -Fc` из `FAIZA_BACKUP_DB` или `.runtime/local.json`; либо `--from=<файл>` для готового дампа |
| 2. Второй носитель | `FAIZA_BACKUP_SECOND_DIR` | копия пересчитывается по SHA-256; если каталог на том же устройстве, выводится предупреждение и копия не считается независимой |
| 3. Вне хоста | `FAIZA_BACKUP_REMOTE` (имя удалённого ресурса rclone, напр. `faiza-offsite:bucket/prod`) | выгрузка через `rclone copyto`, затем `rclone hashsum sha256 --download` и сверка; учётные данные только в конфигурации rclone, в репозитории их нет |

- Шифрование: `FAIZA_BACKUP_KEY_FILE` — файл с 32-байтным ключом (hex или Base64), AES-256-GCM (формат `FZB1`).
  Скрипт отказывается работать, если ключ лежит внутри каталога копий. Ключ хранится отдельно от копий
  (менеджер паролей/сейф владельца); без ключа копии не расшифровать.
- Для каждой копии пишутся `<файл>.manifest.json` (размер, SHA-256, время, источник) и `<файл>.sha256`
  (формат `sha256sum -c`).
- Хранение: `--keep-days` / `FAIZA_BACKUP_KEEP_DAYS` (14); самая новая копия не удаляется никогда.
- Журнал: `<каталог>/../backup-log.jsonl`; секреты в сообщениях маскируются (`redact`).
- Коды выхода: 0 — успех; 1 — сбой любой копии; 2 — `--strict` и схема 3-2-1 не выполнена полностью.

Пример (значения — заглушки):

```bash
export FAIZA_BACKUP_DB="Host=127.0.0.1;Port=5432;Database=faiza_<name>;Username=<user>;Password=<from secret store>"
export FAIZA_BACKUP_KEY_FILE=/secure/faiza-backup.key        # вне каталогов копий
export FAIZA_BACKUP_SECOND_DIR=/mnt/backup-disk/faiza
export FAIZA_BACKUP_REMOTE=faiza-offsite:faiza-backups/prod   # rclone remote, настраивается владельцем
node scripts/backup/backup-321.mjs --strict
```

Связка с API: копии API (`cash-*.dump` из тома `/backups`) уже зашифрованы ключом `Backups:EncryptionKey`;
их можно разнести скриптом `--from=<cash-...dump>` (без `FAIZA_BACKUP_KEY_FILE`, чтобы не шифровать дважды) и
восстанавливать утилитой `FaizaDistribution.Restore`. `restore-verify.mjs` проверяет копии, сделанные самим
`backup-321.mjs` (открытые или формата `FZB1`).

Расписание: cron/systemd timer или Планировщик заданий Windows, например ежедневно в 02:30 по Душанбе;
ошибка запуска (код ≠ 0) должна попадать в мониторинг/почту владельца.

### `restore-verify.mjs` — учение по восстановлению с замером RTO/RPO

1. Сверка SHA-256 с манифестом (подменённая или повреждённая копия не восстанавливается).
2. Расшифровка во временный каталог.
3. `pg_restore --list` (архив читается) и восстановление `--single-transaction` в **изолированную** цель:
   по умолчанию временный кластер `initdb` на случайном порту (удаляется после проверки, `--keep` — оставить);
   либо `FAIZA_RESTORE_DB` — существующая **пустая** база с именем `*_restore`.
4. Проверки: история миграций не пуста, есть триггеры неизменяемости `Operations`/`AuditEvents`, считаются
   `Users`, `Operations`, `AuditEvents` (выводятся только количества).
5. Замер: `rtoMinutes` — от начала учения до проверенной восстановленной базы; `rpoHours` — возраст копии в момент
   учения. Результат пишется в `restore-log.jsonl`; код 3 — цели RPO/RTO не выполнены.

RTO в скрипте не включает запуск API, переключение DNS/прокси и приёмку пользователями: для полного RTO
прибавьте эти шаги (см. `OPERATIONS_RUNBOOK.md`).

На этой Windows-машине `initdb`/`postgres` запускаются через обёртку `ComSpec` (см. `CLAUDE.md`).

### Тесты

`node --test scripts/backup/lib.test.mjs` — парсинг строки подключения, маскирование секретов, шифрование и
отказ при неверном ключе или изменённом файле, манифесты, хранение, RPO. Запускаются в CI (job `build`).

## 3. Статус и доказательства

| Пункт | Статус | Доказательство / причина |
|---|---|---|
| Копия 1 + 2 (локально, второй каталог) | IMPLEMENTED | скрипты и unit-тесты (5/5 зелёные 2026-12-09); `Backups:MirrorDirectory` в API |
| Контрольные суммы, манифесты, шифрование, хранение, журнал | IMPLEMENTED | `scripts/backup/lib.mjs`, unit-тесты |
| Восстановление в изолированную БД с замером RTO/RPO | IMPLEMENTED, **не запускалось в этой сессии** | запуск требует PostgreSQL-утилит и обёртки ComSpec; на машине работали параллельные агенты (ограничение ОЗУ). Существующая изолированная проверка — `scripts/verify-backup.mjs` |
| Фактические RTO/RPO | NOT_MEASURED | значения появятся после первого прогона `restore-verify.mjs`; ничего не выдумано |
| Копия 3 вне хоста | **BLOCKED_OWNER_ACTION** | нужен внешний ресурс (S3-совместимое хранилище/SFTP/другой хост), отдельные учётные данные rclone, решение владельца о неизменяемом хранении (object lock) и о размещении ключа |
| Восстановление на независимом хосте | BLOCKED_OWNER_ACTION | нужен второй хост/среда |
| WAL-архив, PITR, pgBackRest, репликация | NOT_IMPLEMENTED | не требуется при RPO 24 ч; рассмотреть при ужесточении целей |

## 4. Что проверить при приёмке восстановления

Документы и проводки, остатки касс (`/api/reports/cash-reconciliation?cashboxId=&from=&to=` по каждой кассе),
связи, пользователи и роли (RBAC), журнал аудита и печати (`/api/audit/integrity`), история миграций, ключи
Data Protection (том `/keys` — без него не расшифруются секреты 2FA (`TwoFactor`) и ссылки восстановления
пароля), работа API (`/health/ready`).
