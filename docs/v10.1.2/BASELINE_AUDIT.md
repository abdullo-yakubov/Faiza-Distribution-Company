# V10.1.2 — исходное состояние (06.12.2026)

## Git

| Параметр | Значение |
|---|---|
| Ветка | `main` |
| Исходный коммит | `f15b796e5f37c53e4da7aece012fe29a95e1f7da` («stop»), совпадает с `origin/main` (`git rev-list --left-right --count main...origin/main` → `0 0`) |
| Рабочее дерево | Чистое (`git status --porcelain` — 0 строк) |
| Рабочие копии | Одна (`git worktree list`) |
| Другие сессии агентов | Нет (ListAgents) |
| Теги | `v10.1.0`, `v8.1-diploma-stable`, `agent-02-v2.0.0`; тега `v10.1.2` нет |
| Резервная копия | `../faiza-v1012-baseline.bundle` (вне репозитория, `git bundle verify` — okay). Незакоммиченных изменений не было, поэтому bundle сохраняет состояние полностью |

## Инструменты

| Инструмент | Версия |
|---|---|
| .NET SDK | 10.0.404 (`global.json`: 10.0.203, `rollForward: latestFeature`) |
| Node.js / npm | 22.22.0 |
| Docker / Compose | 29.9.3 / v5.7.1 |
| PostgreSQL | 18.3, отдельный кластер на 127.0.0.1:55432 (`.runtime/postgres.json`) |
| Ollama | 127.0.0.1:11434, модели `qwen-local:4b`, `qwen-coding:4b` |
| GitHub CLI | не установлен |

## Базы данных

| База | Назначение | Используется тестами |
|---|---|---|
| `faiza_distribution` | разработка | нет |
| `faiza_distribution_test` | API-наборы: схема `public` пересоздаётся | да, под замком `.runtime/database-tests.lock` |
| `faiza_distribution_restore` | проверка восстановления копий | да |

Проверено: имя тестовой базы обязано соответствовать `^faiza_[a-z0-9]+_test$` (`tests/support/v81-harness.mjs`), замок создаётся с флагом `wx` и не даёт запустить два набора одновременно (подтверждено: попытка запустить `v1012.mjs` во время `ollama-real.mjs` была отклонена).

## Подтверждённые дефекты на входе

| ID | Дефект | Где |
|---|---|---|
| F-01 | CSP Nginx `img-src 'self' data:` блокирует фото, показываемые через `URL.createObjectURL` (blob:); Avatar молча показывал инициалы | `frontend/nginx.conf` |
| F-01 | Кэш object URL фото не очищался при выходе из системы | `frontend/src/hooks/useAvatar.js` |
| F-10 | Настоящий байт NUL в `OpeningEndpoints.cs` и `tests/security/cases.mjs` — Git считал файлы двоичными, diff скрывал изменения | 2 файла |
| F-09 | README ссылается на отсутствующий `docs/v10.1.1/FINAL_REPORT.md` | `README.md` |
| F-06 | Нет API-тестов складских документов WMS (`tasks/todo.md`: «Add Agent 03 API/WMS integration tests») | `tests/` |

## Дефекты, найденные в ходе работы V10.1.2

| Дефект | Как обнаружен |
|---|---|
| Nginx разрешал имя `api` один раз при старте: после `docker compose restart` API получал новый IP-адрес и фронтенд отвечал 502 до перезапуска Nginx | Проверка перезапуска контейнеров |
| Сборка образа API падала в сетях с прозрачным HTTP-прокси провайдера (индексы APT подменялись, «File has unexpected size») | `docker compose build` |
| ERP-роли (кладовщик, торговый представитель, логист, маркетолог) получали 403 `erp_scope` на `/api/profile` и фото коллег — профиль и фото V10.1.1 им были недоступны | Сверка `ErpRoles.Allows` при обновлении матрицы RBAC |
| `ollama-real.mjs`: после упавшего сценария второй экземпляр API оставался запущенным, процесс теста зависал; медленные ответы модели (до 181 с) приводили к штатной блокировке сеанса (423) | Прогон на реальной модели |
| `verify-backup.mjs` зависал на Windows: `postgres.exe` наследовал каналы вывода `pg_ctl` | Прогон проверки восстановления |

## Результаты на входе (до изменений)

`dotnet build -c Release`: 0 ошибок, 0 предупреждений. xUnit: 216/216. Frontend: 20/20.
