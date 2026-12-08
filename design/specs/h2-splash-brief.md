# H2 + Splash — финальная дизайн-задача

Дата: 2026-12-08. Issue: #73. База: H2 «Пульт в hero» принят владельцем.

## Задача

1. Доработать **H2**:
   - кнопки визуально меньше, но tap-target ≥44 px;
   - сохранить анимацию темы: cross-fade иконок 150 мс, как в приложении;
   - предложить 2–3 варианта размера/подачи кнопок, показать в презентации, выбрать лучший.
2. Сделать **splash заново по своему скиллу** — текущий владельцу не нравится. Логотип обязателен, остальное — на твоё усмотрение. Нужны 3 направления, затем recommendation.
3. Собрать **одну общую презентацию** H2 + splash для владельца.

Skill: `web-app-ux-ui-mobile-designer`. Только `design/mockups/fullscreen-prototypes/`; `js/`, `css/styles.css`, `index.html`, тесты, Worker не трогать.

## Входные файлы

- логотип: `docs/logo-final.html` (знак C «Курсор», без плитки, dark `#f89820`, light `#b45309`);
- welcome: `docs/welcome.png` (настроение, не копировать 1:1);
- H2: `design/mockups/fullscreen-prototypes/hybrid-2.html` и `hybrid-2-dark-430.png`;
- общий prototype: `prototype.css`, `prototype.js`;
- research: `design/specs/telegram-fullscreen-research.md`.

## H2 — требования

- home/lecture: content 105; task/editor: compact header 44, content 149.
- Тема/облако/«Свернуть» в hero; без «⋯».
- Облако статус-точкой.
- «Свернуть» = exitFullscreen в expanded.
- 430×932, 320 floor, dark priority, light sanity, tap ≥44.
- Кнопки могут выглядеть меньше (например 32–36 px визуально), но hit-area 44.
- Анимация темы: иконки auto/light/dark cross-fade 150 мс; при reduced motion — без.
- Показать состояния: auto/light/dark, cloud 5 статусов, splash, task, 320.

## Splash — свобода

- логотип C обязателен;
- текущий splash (`docs/mockups/launch-splash-430/index.html`) не нравится — не копировать;
- можно использовать `время / практиковать`, но не обязан;
- 3 разных направления;
- не задерживать приложение, без фейкового прогресса;
- launch/slow >600 мс/reduced motion;
- dark priority, light sanity.

## Deliverables

- `hybrid-2.html` обновлённый (лучший вариант кнопок);
- `hybrid-2-buttons-a/b/c.html` — варианты размера/подачи;
- `splash-1.html`, `splash-2.html`, `splash-3.html`;
- `index.html` — единая презентация H2 + splash;
- PNG 430/320 dark + light 390;
- README: рекомендация, что изменилось, риски 320, анимация темы.

В отчёте: какой вариант кнопок и splash рекомендуешь и почему.
