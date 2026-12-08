# Hybrid fullscreen prototypes — brief for designer

Дата: 2026-12-08. Issue: #73. Research: `design/specs/telegram-fullscreen-research.md` (SPEC_FINAL). Decision: `design/specs/telegram-fullscreen-decision.md`.

## Задача

Собрать **3 рабочих HTML-макета только гибридного fullscreen** + splash и презентацию для выбора.

**Расположение кнопок и композицию ты решаешь сам.** Ниже — только требования, ограничения и наработки. Не копируй существующие макеты один в один: покажи 3 разных, осмысленных гибридных раскладки.

Не менять приложение: `js/`, `css/styles.css`, `index.html`, тесты и Worker не трогать. Только `design/mockups/fullscreen-prototypes/`.

## Обязательно использовать

Skill `web-app-ux-ui-mobile-designer`: 390/430 основная, 320 floor, tap ≥44, safe-area, токены, состояния, dark priority.

## Наработки

- `design/specs/telegram-fullscreen-research.md` — что реально даёт fullscreen, инсеты, ограничения.
- `design/specs/telegram-fullscreen-decision.md` — гибрид и открытые вопросы.
- `docs/mockups/fullscreen-hybrid-430/index.html` — предыдущая гибридная схема; можно взять за референс, но не обязан.
- `docs/mockups/launch-splash-430/index.html` — splash с логотипом.
- `docs/logo-final.html` — финальный знак C «Курсор».

## База

- iPhone 14 Pro Max: **430×932**, safe top **59**, safe bottom **34**.
- Telegram floating controls: **46 px**; fullscreen free zone с **105 px**.
- Логотип: знак C «Курсор» без плитки, `#f89820` (dark), `#b45309` (light).
- Тёмная тема — эталон; светлая — sanity.
- 320 px — нижняя граница устойчивости, без горизонтального скролла.

## Гибрид — функциональные требования

- Home / lecture / progress: **нашей шапки нет**, content с 105 px.
- Task / editor / quiz: **компактная контекстная шапка 44 px** (back, title, «Условие»), content с 149 px.
- Логотип остаётся на главной; бренд не теряется.
- Тема и облако доступны на home.
- Без меню «⋯»: только прямые элементы.
- Облако — цветная статус-точка: synced/saving/offline/error/initial.
- «Свернуть» = `exitFullscreen` в expanded, **не** закрытие Mini App; если API нет — скрыть.
- В задаче — back/«Условие», не «Свернуть».

## Splash

- логотип + `Java Time`;
- крупно `время` белым, `практиковать` акцентом — как welcome;
- `> java --time`;
- состояния: старт, медленный старт (>600 мс, три точки), исчезновение;
- без искусственной задержки и фейкового прогресса;
- `prefers-reduced-motion`;
- один раз за launch/reload, не при навигации.

## 3 варианта гибрида

Три **разных подхода к управлению на home** — придумай сам. Например, но не обязательно: floating-кластер, компактная полоса, нижний dock, раздельные углы, edge-rail. Важно, чтобы варианты реально отличались композицией и поведением, а не только цветом.

Для каждого покажи:
- home/lecture;
- task/editor;
- splash;
- 430 и 320;
- состояния темы и облака;
- сколько px реально выигрывается относительно текущей шапки.

## Интерактив

- splash → home;
- тема auto/light/dark;
- 5 статусов облака;
- вход/выход fullscreen (симуляция);
- home ↔ lecture/task;
- task back/«Условие».

## Deliverables

`design/mockups/fullscreen-prototypes/`:
- `index.html` — презентация: гибрид-база, 3 варианта, измерения, плюсы/минусы, рекомендация;
- `hybrid-1.html`, `hybrid-2.html`, `hybrid-3.html` — рабочие;
- PNG dark 430 + 320 на каждый, light 390 sanity;
- `README.md` — что проверено, риски, рекомендация.

В отчёте: какой вариант рекомендуешь и почему; что не влезает на 320; где конфликтует с доком/тостом/hero; сколько px реально выигрывается.
