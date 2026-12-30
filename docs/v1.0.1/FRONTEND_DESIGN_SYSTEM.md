# Frontend design system — V1.0.1

React 19 + Vite, JSX. Существующие стили сохранены, новое наслоено поверх.

## Палитра «Premium Navy & Royal Blue»

Задаётся в `frontend/src/styles/tokens.css` (с этапа 1.1; раньше — `faiza-navy.css`).

| Токен | Светлая | Тёмная |
|---|---|---|
| `--navy` | `#0B1930` | `#0B1930` |
| `--primary` | `#2563EB` | `#2563EB` |
| `--bg` | `#F5F7FB` | `#0B1220` |
| `--success` | `#137A38` | `#4ADE80` |
| `--warning` | `#A14F05` | `#FBBF24` |
| `--danger` | `#C21F1F` | `#FF8F97` |

Success, warning и danger из ТЗ (`#16A34A`, `#D97706`, `#DC2626`) в светлой теме затемнены: как цвет текста первые два дают около 3,2–3,3:1 и не проходят WCAG AA (4,5:1). Контраст проверяет `frontend/tests/contrast.test.js`.

Тема light / dark / system переключается атрибутом `data-theme`.

## Tailwind CSS 4

`styles/tailwind.css`: только `theme.css` и `utilities.css`, без Preflight, префикс `tw:`, всё в cascade layers — старый CSS без слоёв всегда имеет приоритет. Цвета `@theme inline` ссылаются на токены выше. Имена классов пишутся целиком (без склейки строк), иначе сканер их не найдёт. Массового переписывания CSS нет.

## Компоненты (`components/kit.jsx`)

| Компонент | Назначение |
|---|---|
| `Module`, `Panel` | каркас страницы и блока |
| `useResource`, `Resource` | загрузка: skeleton, ошибка с повтором, пустое состояние |
| `KpiGrid`, `KpiCard` | показатели (значения не анимируются) |
| `DataTable`, `Status` | таблица с подписью для скринридера, статус |
| `Tabs` (Radix), `Hint` (Radix Tooltip) | вкладки и подсказки с клавиатурой |
| `ExpandableCard`, `FormDialog` | раскрывающаяся карточка, форма в диалоге |
| `Guard` | скрывает действие без права (только удобство, не защита) |

Диалоги, тосты и подтверждения переиспользованы из существующих компонентов.

## Движение

Motion с ленивой загрузкой функций (`components/motionFeatures.js`); простые эффекты — на CSS. Анимируются transform и opacity, учитывается `prefers-reduced-motion`.

## Зависимости

| Пакет | Версия | Лицензия | Зачем |
|---|---|---|---|
| tailwindcss, @tailwindcss/vite | 4.3.5 (dev) | MIT | утилиты для новых компонентов |
| motion | 15.0.2 | MIT | согласованные переходы |
| @radix-ui/react-tabs | 1.2.4 | MIT | доступные вкладки |
| @radix-ui/react-tooltip | 1.4.4 | MIT | доступные подсказки |

Phosphor Icons и Recharts уже были в проекте. TypeScript, shadcn/ui, TanStack Table/Virtual и Zod не добавлялись: объём новых таблиц и форм этого не требует.

## Производительность

Новые модули загружаются лениво. Замеры до и после — в `HANDOFF.md`.
