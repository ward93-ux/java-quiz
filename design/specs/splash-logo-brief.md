# Splash — brief for logo designer

Дата: 2026-12-08. Issue: #73. Splash выделен из UX-задачи H2.

## Задача

Сделать **3 концепта splash-экрана** для Java Time и рабочую анимацию/HTML. Это бренд-задача: логотип, знак, композиция, движение. Не UI-раскладка управления.

Skill: **`web-logo-designer`**. Только `design/mockups/splash-logo/`; `js/`, `css/styles.css`, `index.html`, тесты, Worker не трогать.

## Входные файлы

- `docs/logo-final.html` — финальный знак C «Курсор»; без плитки, dark `#f89820`, light `#b45309`.
- `docs/welcome.png` — настроение welcome; не копировать 1:1.
- `docs/bot-avatar.png` — знак на янтарном поле.
- `design/mockups/fullscreen-prototypes/hybrid-2.html` — H2, чтобы splash сочетался; не менять его.

## Требования

- iPhone 14 Pro Max 430×932; safe top 59, bottom 34; Telegram floating 46; fullscreen free zone 105.
- Dark priority; light sanity 390.
- 3 **разных** направления splash: композиция, типографика, движение.
- Логотип C обязателен; можно `Java Time`, `время / практиковать`, `> java --time`.
- Состояния: start, slow >600 мс, exit/fade, reduced motion.
- Никакой искусственной задержки, фейкового прогресса, спиннера.
- Splash один раз за launch/reload, не при навигации.
- Анимация: только transform/opacity; 150–300 мс; `prefers-reduced-motion`.
- Не делать «загрузочный экран на 2 секунды»; splash живёт до готовности интерфейса.

## Deliverables

`design/mockups/splash-logo/`:
- `splash-1.html`, `splash-2.html`, `splash-3.html` — рабочие;
- `index.html` — презентация трёх концептов;
- PNG dark 430, dark 320, light 390;
- `README.md` — идея, тайминги, reduced motion, рекомендация.

В отчёте: какой концепт рекомендуешь и почему; как он стыкуется с H2.
