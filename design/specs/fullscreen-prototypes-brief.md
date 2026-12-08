# Hybrid fullscreen prototypes — brief for designer

Дата: 2026-12-08. Issue: #73. Research: `design/specs/telegram-fullscreen-research.md` (SPEC_FINAL). Решение: `design/specs/telegram-fullscreen-decision.md`.

## Задача

Собрать **3 рабочих HTML-макета только гибридного fullscreen** + splash, с интерактивом и состояниями, и презентацию для выбора.

Не менять приложение: `js/`, `css/styles.css`, `index.html`, тесты и Worker не трогать. Только `design/mockups/fullscreen-prototypes/`.

## Обязательно использовать

Skill `web-app-ux-ui-mobile-designer`: 390/430 основная, 320 floor, tap ≥44, safe-area, токены, состояния, dark priority.

## База

- iPhone 14 Pro Max: **430×932**, safe top **59**, safe bottom **34**.
- Telegram floating controls: **46 px**.
- Fullscreen free zone начинается с **105 px**.
- Логотип: финальный знак C «Курсор» из `docs/logo-final.html`, без плитки, `#f89820` (dark), `#b45309` (light).
- Тёмная тема — эталон; светлая — sanity.

## Гибрид — общая база

- Home / lecture / progress: **нашей шапки нет**, content с 105 px.
- Task / editor / quiz: **компактная контекстная шапка 44 px** (back, title, «Условие»), content с 149 px.
- Логотип остаётся на главной.
- Тема и облако доступны на home.
- «Свернуть» = `exitFullscreen` в expanded, **не** закрытие Mini App; если API нет — скрыть.
- Без меню «⋯»: только прямые элементы.
- Облако — цветная статус-точка: synced/saving/offline/error/initial.

## Splash

- логотип + `Java Time`;
- крупно `время` белым, `практиковать` акцентом — как welcome;
- `> java --time`;
- состояния: старт, медленный старт (>600 мс, три точки), исчезновение;
- без искусственной задержки и фейкового прогресса;
- `prefers-reduced-motion`;
- один раз за launch/reload, не при навигации.

## 3 варианта гибрида (различаются управлением на home)

### H1 — Floating corner
- логотип + `JAVA TIME` сверху слева;
- тема, облако, «Свернуть» — плавающий кластер справа сверху;
- content с 105 px; выигрыш **+63 px vs expanded / +53 vs A**;
- риск: кнопки лежат поверх верхней части hero.

### H2 — Compact control strip
- логотип, тема, облако, «Свернуть» в одной компактной полосе **44 px** под safe area;
- content с 149 px; выигрыш **≈9 px vs A**;
- безопаснее, ничего не перекрывает, но теряет большую часть выигрыша;
- задача: та же компактная шапка 44.

### H3 — Bottom dock
- логотип сверху слева;
- тема, облако, «Свернуть» — плавающая панель внизу, в thumb zone;
- content с 105 px; выигрыш **+63 px**;
- риск: конфликт с нижним доком/тостами и home indicator; проверить 320.

Все три сохраняют: splash, task compact header, back/«Условие», cloud states, theme toggle, 430/320.

## Интерактив в макетах

- splash → home (кнопка/таймер);
- переключение темы auto/light/dark;
- статусы облака (переключатель);
- вход/выход fullscreen (симуляция);
- home ↔ lecture/task;
- task back/«Условие»;
- 390/430 и 320 адаптив.

## Deliverables

`design/mockups/fullscreen-prototypes/`:
- `index.html` — презентация: гибрид-база, H1/H2/H3, измерения, плюсы/минусы, рекомендация;
- `hybrid-h1.html`, `hybrid-h2.html`, `hybrid-h3.html` — рабочие;
- PNG dark 430 + 320 на каждый, light 390 sanity;
- `README.md` — что проверено, риски, рекомендация.

В отчёте: какой hybrid-вариант рекомендуешь и почему; что не влезает на 320; где конфликтует с доком/тостом/hero; сколько px реально выигрывается.
