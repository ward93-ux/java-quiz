# H2 + Splash — план поставки по частям

Дата: 2026-12-08. Issue: #73. Цель — не ломать 0.229 и включать fullscreen только на релизе.

## Принцип

Каждая фаза — отдельный коммит/PR, свои тесты и smoke. Пока меню бота не переключено, пользователь видит текущий expanded-режим. Fullscreen-код активируется только при `mode=fullscreen`; entry-кнопка до релиза скрыта фича-флагом.

## Фазы

### 0. ТЗ и скептик
- аналитик: `design/specs/h2-splash-implementation.md`;
- скептик;
- фиксируем AC, числа, риски.
- Код не трогаем.

### 1. Fullscreen core — без визуальных изменений
- `js/telegram.js`: состояние expanded / pending / fullscreen / unsupported;
- `requestFullscreen`/`exitFullscreen` только из клика; guard 8.0+;
- `safeAreaInset + contentSafeAreaInset`;
- `--jq-top`/`--jq-bottom`, `html.is-tg-fullscreen`;
- обработка старта с `mode=fullscreen`;
- entry/exit пока не показываем (или hidden);
- тесты: state machine, insets, старые клиенты, smoke expanded без изменений.
- **Видимый эффект:** нет.

### 2. H2 home
- chrome-less home/lecture/progress;
- brandline + H2 C (32 visual / 44 hit), наши theme/cloud без точки;
- theme cross-fade 150 мс; cloud 5 состояний;
- exitFullscreen на «Свернуть»;
- только `html.is-tg-fullscreen`; expanded не меняется;
- тесты: headless fullscreen 390/320, bbox центра ±0.5, gaps ±0.5, right edge ±1; smoke.
- **Видимый эффект:** только при fullscreen/QA-флаге.

### 3. Scope B — без legacy 53 во всём fullscreen
- home/lecture/progress — chrome-less 105 + пульт; task/quiz/summary/result/practice/explanation — compact 44; **legacy 53 не используется нигде в fullscreen**;
- exit в task/quiz;
- entry fallback в expanded-шапке (пока hidden до релиза);
- тесты: все экраны, 320, клавиатура, back, quiz;
- smoke/css baseline зелёные.
- **Видимый эффект:** только при fullscreen.

### 4. Splash «Ось»
- `index.html` статическая разметка, без отдельного модуля;
- start/slow/exit; exit по app-ready, не по таймеру;
- handoff в brandline H2 или expanded brand;
- skip для smoke/css-baseline/preview; reduced motion;
- тесты TTI, отсутствие задержки, повторный запуск.
- **Видимый эффект:** только при fullscreen/Telegram launch.

### 5. Релиз и меню
- полный `npm test`, `npm run smoke`, `css:check`, headless 390/320, device;
- версия 0.230, docs/issue;
- **только теперь** Worker `setChatMenuButton` → `APP_URL?mode=fullscreen`;
- rollback: вернуть URL без параметра; данные не мигрируют;
- после релиза — Telegram-сообщение.

## Проверки на каждой фазе

- `npm test`;
- `npm run smoke`;
- `npm run css:check`;
- headless 390/320 для изменённых экранов;
- вручную: expanded не сломан;
- после fullscreen: theme/cloud/exit/back/клавиатура.

## Что не делать

- не менять меню до релиза;
- не делать splash с искусственной задержкой;
- не менять облако/прогресс/схему данных;
- не скрывать entry за «⋯»;
- не включать fullscreen для старых клиентов.
