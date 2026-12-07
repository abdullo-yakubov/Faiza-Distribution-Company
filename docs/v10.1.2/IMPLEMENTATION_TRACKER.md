# V10.1.2 — журнал реализации

Исходный коммит `f15b796`. Резервная копия — `../faiza-v1012-baseline.bundle`. Подробные числа — [TEST_RESULTS.md](TEST_RESULTS.md).

| Этап | Задача | Что сделано | Файлы | Статус |
|---|---|---|---|---|
| A | Защита проекта | Git чистый, `main == origin/main`, bundle проверен, других сессий нет | — | VERIFIED |
| B | F-01 CSP и фото | `blob:` только в `img-src`; `clearAvatars()` при выходе; Playwright-регрессия на Docker-стенде, падает на старой CSP | `frontend/nginx.conf`, `frontend/src/hooks/useAvatar.js`, `frontend/src/app/App.jsx`, `tests/e2e/avatar-csp.mjs`, `.github/workflows/verify.yml` | VERIFIED |
| B | F-02 Секреты | Сканирование дерева и истории без вывода значений; шаблоны пусты; заглушка в `7d44676` — одноразовый пароль первого входа | `docs/v10.1.2/SECURITY_REPORT.md` | VERIFIED (+ информационное BLOCKED_OWNER_ACTION) |
| B | F-05 RBAC | Обход 280 маршрутов OpenAPI без сеанса; WMS и копии по ролям и филиалам; найдено и исправлено: ERP-роли не видели свой профиль и фото | `backend/src/FaizaDistribution.Api/Authorization/ErpRoles.cs`, `tests/v1012.mjs`, `docs/v10/RBAC_MATRIX.md` | VERIFIED |
| B | F-10 NUL | `'\0'` / `'\u0000'` вместо байта; `.gitattributes`; `SourceHygieneTests` (падали до исправления) | `OpeningEndpoints.cs`, `tests/security/cases.mjs`, `.gitattributes`, `SourceHygieneTests.cs` | VERIFIED |
| C | F-03 PostgreSQL/API/E2E | `run-all`, V8.1.1 с Mailpit, браузерный рабочий день, Docker-стенд с перезапуском; исправлен 502 Nginx после рестарта API и сборка образа за HTTP-прокси | `frontend/nginx.conf`, `backend/Dockerfile` | VERIFIED |
| C | F-04 Backup/restore | Сверка ограничений, индексов, триггеров, последовательностей; повреждённый/чужой/отсутствующий архив; Path Traversal и роли в API | `scripts/verify-backup.mjs`, `tests/v1012.mjs` | VERIFIED |
| C | F-06 WMS/ERP-тесты | 16 API-тестов: приёмка, списание, перемещение, инвентаризация, сторно, конкурентность 5/10/20, изоляция филиалов | `tests/v1012.mjs`, `tests/run-all.mjs`, `tasks/todo.md` | VERIFIED |
| C | F-07 Ollama | Исправлены зависание (второй API) и 423 (автоблокировка во время ответа модели). Повторный полный прогон остановлен системой из-за нехватки памяти; подтверждён только сценарий статуса модели | `tests/ollama-real.mjs` | PARTIAL |
| D | F-11 UI/UX | UI-аудит 683 проверки, 10 ширин 320–1920, обе темы; исправлено переполнение экрана входа на 320 px; `login-fit` 20/20 | `frontend/src/styles/tokens.css`, `tests/e2e/ui-audit.mjs`, `docs/v10.1.2/ui-audit/` | VERIFIED |
| D | F-12 Оптимизация | Удалён неиспользуемый PNG 1,8 МБ; console.log нет; две библиотеки иконок оставлены намеренно (Phosphor введён в 8.2) | `frontend/src/assets/photos/` | IMPLEMENTED (унификация иконок — OUT_OF_SCOPE) |
| E | F-08 Документация | ARCHITECTURE (12 диаграмм), DATABASE (ER), RBAC, Integration API, демо-гайд, CLAUDE.md, README, CHANGELOG | `docs/`, `README.md`, `CLAUDE.md`, `CHANGELOG.md` | VERIFIED (ссылки проверены скриптом) |
| E | F-09 Отчёт и матрица | `FINAL_REPORT.md`, `REQUIREMENTS_MATRIX.md`; битая ссылка README на `docs/v10.1.1/FINAL_REPORT.md` заменена | `docs/v10.1.2/` | VERIFIED |
| E | F-13 GitHub | README: версия, бейдж CI, ссылки на отчёты; оформление репозитория (описание, темы) — только через веб-интерфейс владельца | `README.md` | PARTIAL (описание/темы — BLOCKED_OWNER_ACTION) |
| G | F-14 Commit/push | Логические коммиты без `git add .`, обычный push в `main` | — | см. FINAL_REPORT |
| G | F-15 Release | Тег `v10.1.2` отправляется через git; страницу GitHub Release без `gh`/токена создать нельзя | `RELEASE_NOTES.md` | BLOCKED_OWNER_ACTION |
