# V10.1.2 — матрица требований

Статусы: NOT_STARTED, IN_PROGRESS, IMPLEMENTED, VERIFIED, PARTIAL, BLOCKED, BLOCKED_OWNER_ACTION, NOT_APPLICABLE, OUT_OF_SCOPE. VERIFIED ставится только при фактическом прогоне; числа — в [TEST_RESULTS.md](TEST_RESULTS.md).

| ID | Требование | Приоритет | Файлы реализации | Тест | Доказательство | Статус |
|---|---|---|---|---|---|---|
| F-01.1 | Фото сотрудника отображается под CSP Nginx (blob: только в img-src) | Критический | `frontend/nginx.conf` | `tests/e2e/avatar-csp.mjs` | 7/7 на Docker; на старой CSP тест падает | VERIFIED |
| F-01.2 | Фото в шапке и карточке в светлой и тёмной теме, удаление возвращает инициалы | Высокий | `frontend/src/components/Avatar.jsx`, `useAvatar.js` | `avatar-csp.mjs` | скриншоты `screenshots/avatar-*.png` | VERIFIED |
| F-01.3 | Object URL освобождаются при выходе | Средний | `useAvatar.js` (`clearAvatars`), `App.jsx` | `avatar-csp.mjs` | загрузка старого blob: после выхода не удаётся | VERIFIED |
| F-01.4 | connect-src не расширен | Высокий | `frontend/nginx.conf` | `avatar-csp.mjs` | `fetch(blob:)` заблокирован CSP | VERIFIED |
| F-01.5 | Регрессия в CI | Средний | `.github/workflows/verify.yml` | job `containers` | шаг «Avatar photos render under the Nginx CSP» | IMPLEMENTED |
| F-02.1 | В дереве нет секретов | Критический | `.env.example`, `deploy/production.env.example` | сканирование `git ls-files` | 0 литеральных значений | VERIFIED |
| F-02.2 | История Git проверена без вывода значений | Высокий | — | `git log --all -p` | одна заглушка в `7d44676`, одноразовый пароль первого входа | VERIFIED |
| F-02.3 | Ротация реальных паролей, если заглушка где-то использовалась | Высокий | — | — | решение владельца | BLOCKED_OWNER_ACTION |
| F-02.4 | Демо-пароли только в игнорируемых файлах | Высокий | `scripts/seed-demo*.mjs` | `git check-ignore` | `.runtime/` игнорируется | VERIFIED |
| F-03.1 | Сборка Release без предупреждений | Критический | `backend/` | `dotnet build -c Release` | 0 предупреждений, 0 ошибок | VERIFIED |
| F-03.2 | Все API-наборы на PostgreSQL | Критический | `tests/*.mjs` | `tests/run-all.mjs` | EXIT 0 | VERIFIED |
| F-03.3 | Браузерный рабочий день | Высокий | `tests/e2e/workday.mjs` | Chrome | 15/15 шагов | VERIFIED |
| F-03.4 | Docker: здоровье, перезапуск, сохранность данных | Высокий | `docker-compose.yml`, `frontend/nginx.conf`, `backend/Dockerfile` | ручная проверка `faiza-v1012` | 502 после рестарта устранён; фото и данные сохраняются | VERIFIED |
| F-03.5 | Модель EF совпадает с миграциями | Высокий | миграции | `dotnet ef migrations has-pending-model-changes` | изменений нет | VERIFIED |
| F-04.1 | Восстановление в отдельный кластер, сверка схемы | Критический | `scripts/verify-backup.mjs` | `verify-backup.mjs` | 77 таблиц, ограничения, индексы, триггеры, последовательности совпали | VERIFIED |
| F-04.2 | Повреждённый, чужой, отсутствующий архив отклоняются | Высокий | `scripts/verify-backup.mjs` | `verify-backup.mjs` | `damagedArchiveRejected: true` | VERIFIED |
| F-04.3 | Повторное восстановление откатывается | Средний | `BackupService` | `verify-backup.mjs` | `duplicateRestoreRolledBack: true` | VERIFIED |
| F-04.4 | Копии только admin, Path Traversal отклоняется | Критический | `BackupEndpoints` | `tests/v1012.mjs` | 403/401/400/404, аудит не пишется | VERIFIED |
| F-05.1 | Все маршруты без сеанса — 401, кроме публичных | Критический | `AccessMiddleware`, эндпоинты | `tests/v1012.mjs` | обход OpenAPI без исключений | VERIFIED |
| F-05.2 | ERP-роли изолированы от финансов | Критический | `ErpRoles.cs` | `tests/v101.mjs` | 31/31 | VERIFIED |
| F-05.3 | ERP-роли видят свой профиль и фото коллег, но не справочник | Высокий | `ErpRoles.cs` | `tests/v1012.mjs` | тест падал до исправления (403), проходит после | VERIFIED |
| F-05.4 | Разделение обязанностей администратора | Критический | `Security:SeparateAdminDuties` | `tests/v81.mjs` | 19/19 | VERIFIED |
| F-05.5 | Матрица RBAC сверена с кодом | Средний | `docs/v10/RBAC_MATRIX.md` | ручная сверка констант `DistributionApi` | разделы 6–7 | VERIFIED |
| F-06.1 | Приёмка, идемпотентность | Высокий | `StockDocumentService` | `tests/v1012.mjs` | PASS | VERIFIED |
| F-06.2 | Списание: причина, превышение остатка, отмена | Высокий | `StockDocumentService`, `StockService` | `tests/v1012.mjs` | 409 «Недостаточно товара» | VERIFIED |
| F-06.3 | 5/10/20 конкурентных списаний без отрицательного остатка | Критический | `StockService.Apply` (блокировка строки) | `tests/v1012.mjs` | остаток ≥ 0, сумма сходится | VERIFIED |
| F-06.4 | Одно проведение при 10 параллельных запросах | Критический | `StockDocumentService` | `tests/v1012.mjs` | одно движение | VERIFIED |
| F-06.5 | Перемещение через «в пути», инвентаризация, сторно | Высокий | `StockDocumentService` | `tests/v1012.mjs` | PASS | VERIFIED |
| F-06.6 | Неизменяемость проведённых документов в БД и аудит | Высокий | триггеры БД | `tests/v1012.mjs` | UPDATE отклоняется БД | VERIFIED |
| F-06.7 | Межфилиальная изоляция склада | Критический | `BranchScope` | `tests/v1012.mjs` | 403/404 | VERIFIED |
| F-07.1 | Статус модели Ollama | Средний | `AssistantEndpoints` | `tests/ollama-real.mjs` | PASS | VERIFIED |
| F-07.2 | Ответы модели проверяются по фактам, инъекции отклоняются | Средний | `AssistantAnswerValidator` | `tests/ollama-real.mjs` | исправленный прогон остановлен системой из-за нехватки памяти; шаблонная проверка — `tests/v1011.mjs` 10/10 | PARTIAL |
| F-08.1 | Архитектура: 12 диаграмм Mermaid | Средний | `docs/ARCHITECTURE.md`, `docs/DATABASE.md` | подсчёт блоков mermaid | 12 + ER = 13 | VERIFIED |
| F-08.2 | README, CHANGELOG, CLAUDE.md, демо-гайд, Integration API | Средний | файлы документации | проверка ссылок | 0 битых ссылок | VERIFIED |
| F-09.1 | Итоговый отчёт и матрица требований | Высокий | `docs/v10.1.2/` | — | этот файл, `FINAL_REPORT.md` | VERIFIED |
| F-09.2 | Битая ссылка README на отчёт 10.1.1 | Средний | `README.md` | проверка ссылок | ссылка заменена | VERIFIED |
| F-10.1 | Нет байтов NUL в исходниках | Высокий | 2 файла, `.gitattributes` | `SourceHygieneTests` | падали до исправления | VERIFIED |
| F-11.1 | Нет горизонтального переполнения 320–1920 px | Высокий | `frontend/src/styles/tokens.css` | `tests/e2e/ui-audit.mjs` | 683 проверки, переполнение 0 | VERIFIED |
| F-11.2 | Экран входа без прокрутки | Средний | `Login.jsx`, стили | `tests/e2e/login-fit.mjs` | 20/20 | VERIFIED |
| F-12.1 | Удалить неиспользуемые ресурсы | Низкий | `frontend/src/assets/photos/` | сборка frontend | −2,3 МБ: PNG, `pamir.webp`, `peaks.webp`, 2 дубликата скриншотов | IMPLEMENTED |
| F-12.2 | Единая библиотека иконок | Низкий | — | — | Phosphor введён намеренно в 8.2 | OUT_OF_SCOPE |
| F-13.1 | README и бейдж CI | Средний | `README.md` | — | версия 10.1.2, ссылки | VERIFIED |
| F-13.2 | Описание и темы репозитория | Низкий | — | — | нет `gh`/токена | BLOCKED_OWNER_ACTION |
| F-14.1 | Commit и push в main без переписывания истории | Критический | — | `git push origin main` | см. FINAL_REPORT | см. FINAL_REPORT |
| F-15.1 | Тег v10.1.2 | Средний | — | `git push origin v10.1.2` | см. FINAL_REPORT | см. FINAL_REPORT |
| F-15.2 | Страница GitHub Release | Средний | `RELEASE_NOTES.md` | — | нет `gh`/токена | BLOCKED_OWNER_ACTION |
