# Fullscreen prototypes — brief for designer

Дата: 2026-12-08. Issue: #73. Research: `design/specs/telegram-fullscreen-research.md` (SPEC_FINAL). Решение: `design/specs/telegram-fullscreen-decision.md`.

## Задача

Собрать **3 рабочих HTML-макета** fullscreen-режима Telegram Mini App + splash, с состояниями и интерактивом, и презентацию для выбора.

Не менять приложение: `js/`, `css/styles.css`, `index.html`, тесты и Worker не трогать. Только `design/mockups/fullscreen-prototypes/`.

## Обязательно использовать

Skill `web-app-ux-ui-mobile-designer`: 390/430 основная, 320 floor, tap ≥44, safe-area, токены, состояния, dark priority.

## База

- iPhone 14 Pro Max: **430×932**, safe top **59**, safe bottom **34**.
- Telegram floating controls: **46 px**.
- Fullscreen free zone начинается с **105 px**.
- Логотип: финальный знак C «Курсор» из `docs/logo-final.html`, без плитки, `#f89820` (dark), `#b45309` (light).
- Тёмная тема — эталон; светлая — sanity.

## Splash

- логотип + `Java Time`;
- крупно `время` белым, `практиковать` акцентом — как welcome;
- `> java --time`;
- состояния: старт, медленный старт (>600 мс, три точки), исчезновение;
- никакой искусственной задержки, без фейкового прогресса;
- `prefers-reduced-motion`;
- splash один раз за launch/reload, не при навигации.

## Три варианта

### A — Safe header
- наша шапка остаётся;
- тема/облако/логотип в шапке;
- content с 158 px;
- выигрыш ≈10 px.
- Сделать home + task, splash, состояния.

### B — Chrome-less
- шапки нет;
- плавающие: логотип/бренд, тема, облако, «Свернуть»;
- content с 105 px, выигрыш ≈63 px;
- в задаче тоже chrome-less: нужны floating back/«Условие», если без шапки;
- показать риск для 320/редактора.

### C — Hybrid
- home/lecture chrome-less: логотип + `JAVA TIME` слева, тема/облако/«Свернуть» плавающие справа; content с 105 px, +63;
- task/editor: компактная шапка 44 px (back, title, «Условие»); content с 149 px, +9;
- quiz/result — компактная шапка;
- без меню «⋯»: тема/облако/выход прямыми кнопками;
- облако — цветная статус-точка (synced/saving/offline/error/initial);
- «Свернуть» = `exitFullscreen` в expanded, **не** закрытие Mini App; если API нет — скрыть.

## Интерактив в макетах

- splash → home (кнопка/таймер);
- переключение темы auto/light/dark;
- статусы облака (переключатель);
- вход/выход fullscreen (симуляция);
- home ↔ lecture/task;
- task back/condition;
- 390/430 и 320 адаптив;
- все состояния доступны без кода приложения.

## Deliverables

`design/mockups/fullscreen-prototypes/`:
- `index.html` — презентация: три варианта, один baseline, измерения, плюсы/минусы, рекомендация;
- `variant-a.html`, `variant-b.html`, `variant-c.html` — рабочие;
- PNG dark 430 + 320 на каждый, light 390 sanity;
- `README.md` — что проверено, риски, рекомендация.

В отчёте: какой вариант рекомендуешь и почему; что не влезает на 320; где теряются тема/облако/логотип/контекст; сколько px реально выигрывается.
