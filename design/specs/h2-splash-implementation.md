# ТЗ v0.7 — H2 «Пульт в hero» + splash «Ось» (#73)

**Роль:** аналитик (`dev-team-workflow`, режим одного специалиста).
**Размер:** L — fullscreen-старт, единая компактная шапка на всех экранах, splash.
**Дата:** 08.12.2026. **База:** HEAD `0eeeb49` + core fullscreen phase 1 (working tree), app 0.229, design `3800eda`; **npm test 886/0, smoke 119/119**.
**Статус:** draft к скептику. Research fullscreen — **SPEC_FINAL**, не менять.
**Что изменилось в v0.7:** core phase 1 — `isFullscreen` hint, confirming 500 мс/content>0, fallback insets, stale/reopen/reload, `is-telegram` только initData; Web/Desktop live.

---

## 1. Финальные решения владельца

### 1.1. Вход — Launch Mode Fullscreen (финал)

**Primary:** BotFather → Main App → **Launch Mode = Fullscreen**. Живой тест iPhone: Main App открылся без большой шапки Telegram, только плавающие «Закрыть/∨/⋯» — это fullscreen. **Сработало.**

- `requestFullscreen()` автоматически **не вызываем** — ни на старте, ни по таймеру.
- `Telegram.WebApp.isFullscreen` — **hint**, не истина. Истина:
  - `contentSafeAreaInset.top > 0` → **fullscreen**;
  - `fullscreenChanged true` → **fullscreen** (fallback, если content 0);
  - hint true + content 0 → **confirming 500 мс**; за это время content не пришёл → **expanded**; content пришёл → fullscreen;
  - hint false → expanded.
- **Stale `isFullscreen` не доверяем**: после reload/reopen старый hint true + content0 даёт confirming→expanded, не H2.
- **Entry виден только в состоянии `expanded`** (не в confirming/pending/fullscreen): **32 visual / 44 hit**; клик — единственный request.
- Если API fullscreen нет — entry **скрыта**, поведение 0.229.
- `is-telegram` — только при `initData`; вендор SDK без `initData` не Telegram: нет H2/entry/классов.
- **Secondary entry уже работает:** welcome-кнопка бота — direct link `https://t.me/java_ur_bot/javatime?mode=fullscreen` + «Включить уведомления» (`remind:on`). **Не меняем.** Menu URL остаётся `APP_URL`. Primary — Launch Mode; secondary — welcome-кнопка; fallback — entry 32/44.
- Текущая 0.229 в fullscreen показывает старую шапку — **ожидаемо**: H2 ещё нет; это не дефект entry.

**Q-entry закрыт.** Entry-механизм: Launch Mode Fullscreen + fallback.

### 1.2. Выход

- В **compact 44** на `task/quiz` добавляется **chevron-down** = `exitFullscreen()`.
- Задачу и Mini App не закрывает; возвращает expanded.
- Аналогично на остальных compact-экранах без пульта (см. §4).
- На `home/lecture/progress` «Свернуть» — в пульте hero; compact там без exit.
- При API нет exit-кнопок нет.

### 1.3. Scope B

**B = во всём fullscreen нет legacy `.topbar` 53.** Это не «compact 44 на home».

| Группа | Экраны | Chrome | Content top | Gain |
|---|---|---|---|---|
| **Chrome-less H2** | `home`, `lecture`, `progress` | brandline 32 + пульт в hero | **`T`** = 105/93/66 | **+63** |
| **Compact 44** | `task`, `quiz`, `summary`, `result`, `block`, `practice`, `explanation`, `explanation-section`, `explanation-session`, остальные `explanation-*` | compact 44 (back/title/exit; condition на task) | **`T + 44`** = 149/137/110 | **+19** |

- **Нигде** в fullscreen не возвращается старая `.topbar` 53.
- На home/lecture/progress **нет compact 44**: brandline 32, затем hero/карточка/статистика, пульт внутри.
- На task/quiz/summary/result/practice/explanation — compact 44, без пульта и без theme/cloud.
- Разница `home 105` vs `task 149` — это **разные типы экранов**, а не «скачок chrome»: 53 не возвращается.
- H2 105 / gain 63 на home/lecture/progress **сохраняются**; compact-экраны дают 19.
- Pult-scroll на home принимаем: exit/theme/cloud уезжают с hero, остаются нативные контролы TG (принято владельцем).
- 4-я вкладка: оставляем 3, «Разбор» убрать (решение владельца).

### 1.4. Облако

- **Точку под облаком не делать.** Никакой отдельной точки/индикатора/бейджа.
- Используется существующий `cloud-badge`: иконка + цвет по `synced / saving / offline / error / initial`.
- Функциональность (загрузка, сохранение, ошибки, офлайн, тексты) **не меняется**.
- В пульте — status-слот 44×44 (не кнопка), 5 наложенных иконок, cross-fade 150 мс.
- Тема/облако доступны только в пульте `home/lecture/progress`; на compact-экранах их нет.

### 1.5. Deltas к макету (H3)

Финальная презентация и `hybrid-2.html` **superseded** там, где расходятся с ТЗ:

| # | Макет | ТЗ v0.5 | Статус |
|---|---|---|---|
| D1 | 4 вкладки, есть «Разбор» | **3 вкладки**: Курс/Практика/Прогресс | макет superseded; «Разбор» не реализуем |
| D2 | cloud-точка + label-точка | **точек нет**; только cloud-иконка и цвет | owner amendment |
| D3 | quiz compact с «Условием» | **quiz без «Условия»** (у квиза нет условия) | макет superseded |
| D4 | compact task/quiz без exit | **exit в compact** на task/quiz/summary/result/block/practice/explanation | owner decision |
| D5 | нижний floating `.h-exit-bottom` («Свернуть ⌄») | **убран**; exit в пульте или compact | макет superseded |
| D6 | H2 = 105 home, compact 149 task | **сохранено**: 105 pult / 149 compact | совпадает |
| D7 | entry в expanded не нарисован | primary Launch Mode Fullscreen; entry 32/44 — только fallback | owner final |
| D8 | pult label с точкой / 8.5 | label `УПРАВЛЕНИЕ`, **без точки**, 8.5/8 | owner/M9 |

### 1.6. Platform scope (M7)

- H2/compact **live на всех Telegram-платформах** (iOS, Android, Web K, Desktop), не mobile-only.
- Web/Desktop: live H2/compact; `confirming` закрывает stale так же, как mobile; no h-scroll/exit/0 ошибок.
- Визуальные пиксельные AC — 430/390/320; Web/Desktop — manual/live, не «smoke-only».
- PWA/browser: H2 нет; splash — expanded с `env(safe-area-inset-*)`; entry нет.
- `--topbar-h`/T на Web/Desktop — из `contentSafeAreaInset` (40–56), не 105.
- Splash top — design 105 (fullscreen) / 0 (expanded) / env (PWA), см. §8.2.

---

## 2. Scope

### 2.1. В скоупе

1. Fullscreen-механика по research: `isFullscreen`, инсеты `T/B`, entry fallback, exit, `fullscreenChanged/Failed`, старые клиенты.
2. **Compact 44** на всех fullscreen-экранах; пульт в hero на home/lecture/progress.
3. Entry fallback в expanded (32/44); primary — BotFather Launch Mode Fullscreen; menu/direct link/Worker не меняем.
4. Exit в compact (task/quiz/summary/result/block/practice/explanation) и в пульте (home/lecture/progress).
5. Theme/cloud: перенос/синхронизация без изменения логики; облако без точки.
6. Splash «Ось»: start/slow/exit, handoff, reduced motion, test skip.
7. Worker: **без изменений**; тест-регрессия, что меню-URL остался `APP_URL`; release без Worker.
8. Тесты/доки/версия 0.230.

### 2.2. Вне скоупа

- Новое меню/overflow/4-я вкладка (`Разбор` — артефакт макета; оставляем 3).
- Изменение логики облака/темы, сети, ретраев.
- Auto-request fullscreen, localStorage-режим, lock orientation.
- Перерисовка expanded-экранов, кроме entry.
- H2 в expanded (только fullscreen).
- Новые иконки/цвета; только sprite/токены.
- Серверные изменения; menu URL/Worker не меняем; welcome direct link не трогаем.

### 2.3. Что меняется

- Fullscreen стартует по Launch Mode; expanded — entry fallback.
- В fullscreen все экраны получают compact 44; home/lecture/progress — ещё пульт в hero.
- Home/lecture/progress — контент `T`; compact-экраны — `T+44`.
- Splash на launch/reload.
- Entry fallback в expanded.
- Exit в compact.
- Меню-URL Worker не меняется.

### 2.4. Что не меняется

- Облако: 5 состояний, тексты, сеть.
- Тема: auto/light/dark, localStorage, порядок.
- Навигация, 3 вкладки, док, данные, офлайн.
- Expanded-вёрстка, кроме entry.
- `.topbar` в expanded; в fullscreen он скрыт.

---

## 3. Термины и числа

| Термин | Значение |
|---|---|
| `T` | Верх compact/контента в fullscreen: `safeAreaInset.top + contentSafeAreaInset.top`. 430 = 105, 390 = 93, 320 SE = 66. |
| `B` | Нижний инсет: 430/390 = 34, 320 SE = 0, Android = 24. |
| **compact** | Глобальная шапка 44 в fullscreen на всех экранах. |
| **pult** | Строка `label + 3×44` внутри hero на home/lecture/progress. |
| **design frame** | PNG 430×932 / 390×844 / 320×932 с `T=105`; только ширина/эталон. |
| **actual frame** | Реальные инсеты: 105/93/66. |

### 3.1. Точные T / content / B

| Ширина | Устройство | safe top | content top | `T` chrome-less | compact content `T+44` | `B` |
|---|---|---|---|---|---|---|
| **430×932** | iPhone 14 Pro Max | 59 | 46 | **105** | **149** | 34 |
| **390×844** | iPhone 14/15 non-Pro | 47 | 46 | **93** | **137** | 34 |
| **320×568** | iPhone SE (1) | 20 | 46 | **66** | **110** | **0** |
| 360×800 | Android | 24 | 46 | **70** | **114** | 24 |
| Web K / Desktop | web / tdesktop | 0 | 56 / 40–56 | 56 / 40–56 | +44 | 0 |

- **home/lecture/progress**: контент с `T` (105/93/66); brandline 32 + hero/pult.
- **compact-экраны**: контент с `T+44` (149/137/110).
- `T` — верх brandline (pult-экраны) или compact (compact-экраны).
- 105 не хардкодить: только `--jq-top`.
- Для визуального сравнения с PNG тест форсит `--jq-top:105`, `--jq-bottom:34`.

### 3.2. Выигрыш

| Группа | Было (0.229) | Стало | Gain |
|---|---|---|---|
| home/lecture/progress 430 | 59+56+53 = 168 | **105** | **+63** |
| home/lecture/progress 390 | 47+56+53 = 156 | **93** | **+63** |
| home/lecture/progress 320 SE | 20+56+53 = 129 | **66** | **+63** |
| compact 430 | 168 | **149** | **+19** |
| compact 390 | 156 | **137** | **+19** |
| compact 320 SE | 129 | **110** | **+19** |

- H2 home/lecture/progress: **+63**.
- Compact-экраны: **+19**.
- Разница 105 vs 149 — разные экраны; legacy 53 не возвращается нигде.

---

## 4. Fullscreen chrome: единая модель

### 4.1. Все экраны

`html.is-h2` = Telegram + API + `isFullscreen === true` + экран из списка Scope B. На всех этих экранах:

- `.topbar` — `display:none`;
- **home/lecture/progress**: brandline 32 + pult в hero, контент с `T`;
- **task/quiz/summary/result/practice/explanation**: compact 44, контент с `T+44`;
- legacy 53 не возвращается нигде.

В expanded `is-h2` нет: `.topbar` как 0.229, H2/compact скрыты, entry fallback виден (если API).

### 4.2. Матрица

| Экран | Chrome | Pult в hero | Theme/cloud | Exit | Content |
|---|---|---|---|---|---|
| home | brandline 32 | да | в пульте | в пульте | `T` |
| lecture | brandline 32 | да, в first card | в пульте | в пульте | `T` |
| progress | brandline 32 | да, после stats | в пульте | в пульте | `T` |
| task | compact 44: back + title + exit; «Условие» только в editor | нет | нет | **в compact** | `T+44` |
| quiz | compact 44: back + title + exit | нет | нет | **в compact** | `T+44` |
| summary/result/block/practice/explanation* | compact 44: back/title + exit | нет | нет | **в compact** | `T+44` |

- На home/lecture/progress **compact нет**: brandline 32, pult в hero.
- На task/quiz/остальных — compact 44, без пульта/theme/cloud.
- Pult-scroll на home принимаем: exit/theme/cloud уезжают с hero; нативные контролы TG остаются (принято владельцем).

### 4.2.1. Fullscreen states

| State | Условие | H2 | `--jq-top` | Entry |
|---|---|---|---|---|
| `unsupported` | нет API/<8.0/нет initData | нет | 0 | hidden |
| `expanded` | hint false, или confirming истёк | нет | 0 | **visible** |
| `confirming` | hint true + content.top=0 | нет (старая шапка) | **0** | hidden |
| `pending-enter` | клик entry | нет | 0 | hidden |
| `fullscreen` | content.top>0 или fullscreenChanged true | да | fallback/`safe+content` | hidden |
| `pending-exit` | клик exit | да | T | hidden |

- `confirming`: 500 мс; `contentSafeAreaChanged`/`activated` с content>0 → `fullscreen`, таймер снять; истёк/ hint false → `expanded`; **request не вызывается**.
- `activated` **переоценивает confirming**: content>0 → fullscreen; `!isFullscreen` → expanded; иначе confirming продолжает ждать.
- `fullscreenChanged true` + content0 → fullscreen с fallback T; content>0 позже уточняет T.
- `isFullscreen` — hint; stale после reload/reopen не даёт H2.
- Entry виден только `expanded`; в confirming/pending/fullscreen — hidden.

### 4.3. Entry fallback (только expanded)

- 44 hit / 32 visual / icon 17 (существующий `chevron` спрайта, поворот 180° = вверх).
- В `.topbar__right` **перед** theme-btn.
- `aria-label="Развернуть на весь экран"`, title тот же.
- Без круга/фона/рамки; цвет `var(--text-2)`, active `var(--text)`.
- Виден только `isTelegram && supported && getFullscreenState()==='expanded'`; **не** `!isFullscreen` (в confirming он false, но entry не показываем).
- В fullscreen/confirming/pending entry нет; при API нет — `hidden`.
- Клик → один `requestFullscreen()`; pending ≤1500; `ALREADY` → H2; `UNSUPPORTED` → скрыть до reload + один toast; 0 `console.error`.
- **Editor:** в `.topbar.is-editor` theme и cloud скрыты (существующее правило); остаются entry 44 + «Условие» 76 + gap 10 = **130**, не 184. Entry не скрывать.

### 4.4. Exit

- В compact `task/quiz/summary/result/block/practice/explanation`: chevron-down 17, 44 hit/32 visual, без круга; `aria-label="Свернуть — выйти из fullscreen"`; клик → `exitFullscreen()`.
- В пульте home/lecture/progress: та же кнопка в кластере.
- **Не закрывает** задачу/Mini App; экран и `scrollY` сохраняются; splash не перезапускается.
- API нет — кнопки нет.
- Внешний exit — синк по `fullscreenChanged`.

---

## 5. Compact 44 и brandline: точные размеры

### 5.0. Brandline H2 (home/lecture/progress)

| Свойство | 430/390 | 320 |
|---|---|---|
| x | 16 | 12 |
| y | `T` | `T` |
| height | **32** | 32 |
| mark | 24×24, y = `T+4` | same |
| wordmark | `JAVA TIME`, mono 9 px, 600, .16em, `--text-3` | 8 px, .1em |
| gap | 8 | 8 |
| отступ до hero | 8 | 8 |

- Hero начинается с `T+40` (32 + 8).
- В expanded brandline скрыт; текущий `.topbar` brand остаётся.

### 5.1. Compact 44 (только не-pult)

| Свойство | 430 | 390 | 320 |
|---|---|---|---|
| position | `sticky`; `top: var(--jq-top)` (T); z-index 6; background `var(--bg)` | same | same |
| top | `T` | `T` | `T` |
| height | **44** | 44 | 44 |
| низ | линия 1 `var(--line)` через `box-shadow: inset 0 -1px 0` (border дал бы content 43) | same | same |
| padding-right | 8 | 8 | 8 |
| back | 44×44 | 44×44 | 44×44 |
| title | 13 px/1.2/600, ellipsis | same | same |
| gap | 4 | 4 | 4 |
| condition (task) | min-height 44, padding 0 10, radius 8, border 1 `var(--line-2)`, 10 px mono | same | same |
| exit | 44×44 | 44×44 | 44×44 |
| content | `T+44` | `T+44` | `T+44` |

### 5.2. Lecture/progress

- Brandline 32 (см. 5.0), затем существующая карточка/статистика; pult внутри.
- Compact 44 **нет**; content с `T`.
- Отдельного back в brandline нет; навигация — существующие действия карточек/дока и Telegram BackButton. Если нужен свой back — вне scope.

### 5.3. Task compact

- **Normal task:** back 44 (`Выйти`), title 13/600, exit 44; **no condition**; content `T+44`.
- **Editor (`is-code-mode`):** back 44 (`К задаче`), title, **condition 44**, exit 44; expanded topbar не меняем.
- At 320 editor: 44 + 4 + title + 4 + 75 + 4 + 44 + 8 = 183 + title; title ≈137; fits. Normal: 104 + title.
- Condition opens existing sheet (only editor); exit `exitFullscreen`; back does not close app.

### 5.4. Quiz compact

- back 44 (`requestExit`), title 13/600, exit 44; **no condition**, no theme/cloud.
- Closing confirmation remains; exit fullscreen does not close quiz.

### 5.5. Summary/result/block/practice/explanation compact

- back (if context) + title + exit 44; no theme/cloud/condition.
- Practice/explanation hub (nav tab) — title left, exit right, back hidden; content `T+44`.
- Все экраны — один compact; никакого возврата к старой `.topbar` в fullscreen.

---

## 6. Pult в hero (home/lecture/progress)

### 6.1. Hero H2 (home)

Hero начинается с `T+40` (brandline 32 + 8), сразу под brandline:

| Свойство | 430/390 | 320 |
|---|---|---|
| x | 16 | 12 |
| width | viewport − 32 | viewport − 24 |
| border | 1 `var(--line)`, radius 10 | same |
| padding | 14 | 11 |
| верхняя акцентная полоса | нет (H2) | нет |
| kicker | 9.5 px mono uppercase, `--text-3`, внутри hero | same |
| title | 25 px/1.1/−.035em/650 | 21 px |
| meta | 10 px mono/1.45 | same |
| meter | 4 px | 4 px |
| CTA | 44 px, radius 8 | same |
| pult | после CTA | после CTA |

В expanded home остаётся текущий hero/`.home-kicker`; H2-классы действуют только в `html.is-h2`. Lecture/progress используют существующие карточки; H2 добавляет brandline + pult (compact там нет).

### 6.2. Геометрия

| Свойство | Значение |
|---|---|
| структура | `.h2-pult` grid `1fr auto`, gap 8; padding-top 10; border-top 1 |
| контентная строка | **44** (label 44, cluster 44); total 55 |
| label | текст ровно `УПРАВЛЕНИЕ`; flex, height 44, align-items center, line-height 1; 8.5 px/1 mono uppercase .06em; 320 — 8 px; **без точки**; не кнопка |
| cluster | grid, `grid-auto-flow:column`, `grid-auto-columns:44px`, column-gap 8, height 44; width **148** |
| slot | 44×44; visual 32×32; icon 17×17; no circle; background transparent; border 0; radius 0 |
| порядок | label → theme → cloud → exit |
| cloud | status-слот 44, не кнопка; 5 иконок; no dot |
| exit | chevron-down 17, accent |

### 6.3. Точные горизонтали

| Ширина | hero inner x…right | inner width | cluster x…right | label max |
|---|---|---|---|---|
| **430** | 31…399 | 368 | **251…399** | **212** |
| **390** | 31…359 | 328 | **211…359** | **172** |
| **320** | 24…296 | 272 | **148…296** | **116** |

Центры кнопок x: 430 273/325/377; 390 233/285/337; 320 170/222/274. По y — центр строки.

### 6.4. Точки вставки

- **home**: pult внутри `.home-hero`, после CTA; brandline над hero; hero начинается с `T+40`.
- **lecture**: pult последним ребёнком `.lec-card--summary`, после текста/действий.
- **progress**: pult после `.progress-stats`, перед активностью.
- Pult — обычный поток, уезжает при скролле.

### 6.5. Гарантия выравнивания

- Только grid/flex с `align-items:center`; фиксированные 44 у label/cluster.
- `line-height:1` у label; `line-height:0` у кнопок; SVG `display:block`.
- Никаких absolute-точек; никакого `vertical-align`; cloud — status, не inline-block.
- Theme/cloud — grid-стеки 17×17 с opacity.
- Тест: bbox центров ±0.5, gaps 8 ±0.5, cluster right ±1, visual 32 ±0.5, hit 44 ±0.5.

---

## 7. Тема и облако

### 7.1. Тема

- 3 наложенные иконки `theme-auto/light/dark`, 17×17.
- `data-pref` на кнопке; активная opacity 1; cross-fade **150 мс**; цвета 180 мс; reduced 0.
- Клик — `cycleTheme()`; aria/`data-pref` синхронны с `.theme-btn` в expanded.
- В auto показывается auto, даже если эффективная тема dark.
- Логика/storage не меняются.

### 7.2. Облако

- 5 наложенных иконок `cloud-*`, 17×17; cross-fade 150.
- Цвета: `--ok / --accent / --muted / --bad / --faint`.
- **Нет точки**, нет бейджа/фона/рамки.
- Status-слот 44×44, не кнопка; `role="img"`, aria/title из существующих текстов.
- `setCloudBadge` обновляет и `#cloud-badge`, и `.h2-slot--cloud` (data-state/title/aria); сеть не меняется.
- Вне Telegram / без состояния — слот hidden; кластер 2×44.

---

## 8. Splash «Ось»

### 8.1. Когда

- На launch/reload только home; один раз; SPA-навигация не перезапускает; `pageshow.persisted` — скрыть.
- Skip: `?smoke`, `?css-baseline`, `?preview`, `?splash=off`, `/admin`, non-home start, **`history.state.screen` не home** (restore practice/explanation).
- Не ждёт облако; без фейкового прогресса/спиннера; не задерживает искусственно.

### 8.2. Геометрия

| Свойство | 430 | 390 | 320 |
|---|---|---|---|
| top | **105 design** fullscreen / **0 expanded** / `env(safe-top)` PWA | **105** / 0 / env | **105** / 0 / env |
| left/right | 24 | 22 | 20 |
| bottom | `max(env(safe-bottom), var(--jq-bottom,0), 34px)` = **34** | **34** | **34** |
| content width | 382 | 346 | 280 |
| mark `--mk` | **96** | **92** | **80** |
| mark x | 24 | 22 | 20 |
| axis left | 41.28 | 38.56 | 34.4 |
| axis right | 430 | 390 | 320 |
| axis height | 1.5 | 1.5 | 1.5 |
| axis y | mark top + .766×mk − .75 | same | same |
| title | 54/.94/−.048 | 50 | 38/−.038 |
| body margin-top | 30 | 30 | 30 |
| meta | 9.5 mono | same | same |
| top row | 9 mono, right, `JAVA TIME` + version | same | same |
| foot | 10 mono, `> java --time` + caret; status | same | same |

Тексты: `время` (`--text`) + `практиковать` (`--accent`); meta `Telegram Mini App · PWA · офлайн`; top row `JAVA TIME` + версия из footer; foot `> java --time` + `запуск` → `готовим интерфейс`.

**Стабильный top (BL2):** splash **не читает `--jq-top`** для своей раскладки. `--splash-top` задаётся классом/медиа: 105 fullscreen, 0 expanded, `env(safe-area-inset-top)` PWA. Поэтому первые 500 мс top не меняется, даже если `T` приходит асинхронно. App под splash — `visibility:hidden` до **T-события** (или cap **2.5 с**); layout считается, CLS не наблюдаем.

Вертикаль: top row → gap A 1.1 → hero mark → body margin30 → gap B 1 → foot; низ прижат к bottom. Full-bleed фон 0..screen.

### 8.3. Тайминг

| Фаза | Время | Движение |
|---|---|---|
| start | t0 next rAF | is-in; axis scaleX .3s delay 40 |
| mark | +120 | translateX(-9)→0, opacity .28s |
| lines | +240/+300 | translateY 115%→0 .3s |
| meta | +380 | fade/up .24 |
| foot | +420 | fade/up |
| slow | t0+600 без ready | hint→status 200; no spinner |
| T-stable | `contentSafeAreaChanged` / cap **2.5 с** | фиксируем target; top splash не меняется |
| exit | **ready && T-stable**, без минимума | is-out; app is-on |
| bg | 180 | fade |
| text | 160–200 | up/fade |
| mark | 300 + 30 | в активный brand |
| done | +320 | app visible; splash display:none |

**Никакого минимума 700 мс.** Если ready раньше T-stable — splash держим до T-stable (не двигая top); если T нет за **2.5 с** — используем текущий и выходим. App hidden до этого момента. Entrance может не доиграть. Slow только если ready нет к 600.

**Safety (M4):** если app-ready нет 8 с — splash скрывается без handoff, app показывается; без фейкового прогресса. `window.error`/`unhandledrejection` до ready — тот же выход. Один раз.

### 8.4. Handoff

Цель — **активный brand**, измеряется **после T-stable**:
- fullscreen home: brandline `.h2-brandline .brand-mark`, 24×24, x=16/16/12, y=`T+4`;
- expanded: текущий `.brand__logo`, 28×28, x=max(14,safe-left), y по topbar;
- PWA: старый brand 28;
- цель — `getBoundingClientRect`, не хардкод; T меняется — target пересчитывается до старта exit.

Знак splash (96/92/80) → цель: translate + scale 24/mk (или 28/mk) за 300 мс, cubic-bezier(.4,0,.2,1) delay 30. Фон 180; текст 160–200; hide 320; H2/expanded первый кадр без вспышки.

### 8.5. Reduced motion / a11y / тесты

- reduced: без transform/opacity; статичный финальный кадр; exit 0 по ready; caret не мигает.
- Splash — статическая разметка в `index.html`, z-index **90** (выше update-bar 80/toast 60), ниже нативных TG-контролов.
- `aria-hidden=true`, `role=presentation`, без фокуса; тапы блокируются; body scroll lock + restore; после exit scrollY прежний.
- Toasts/update-bar под splash не видны.
- Test hooks: `?splash=off|start|slow|exit`; `?h2=1&h2top=105&h2bottom=34`; только QA.

---

### 8.6. markAppReady / PWA / CLS

- `markAppReady()` в конце `render()` вызывает `splash.appReady()`; вызов идемпотентен.
- Если app-ready уже был до init splash — exit на следующем кадре (не ждём 700).
- Splash не ждёт cloud/theme; только app-ready + T-stable.
- PWA/browser: H2 нет; splash top `env(safe-area-inset-top)`, bottom `env`; handoff в старый brand 28; entry нет.
- App под splash `visibility:hidden`; после exit — visible; CLS ≤0.01; первые 500 мс top splash ±1 px.

## 9. Интеграция и релиз

### 9.1. Старт — Launch Mode

- Primary: BotFather → Main App → **Launch Mode = Fullscreen**. Это конфиг бота, не код и не Worker.
- Приложение **не** вызывает `requestFullscreen()` на старте. `isFullscreen` — истина.
- Если state `fullscreen` (content>0/`fullscreenChanged true`) → H2, entry hidden.
- Если state `expanded` → entry fallback; если API нет — entry hidden.
- Если state `confirming`/`pending-*` → H2/entry hidden, старая шапка; confirming истекает в expanded.
- Direct link/`?mode=fullscreen`/menu URL **не используем**; query не форсит H2.
- 0.229 в fullscreen показывает старую шапку — ожидаемо; H2 появляется только в 0.230.

### 9.2. Порядок инициализации / measurement

1. Inline-тема.
2. `setupTelegram()` (или чистая часть) до первого render: `html.is-telegram`, `html.is-tg-fullscreen`, `--jq-top/--jq-bottom`, BackButton. `T = safe + content` (не max).
3. Первый `render()` — compact/pult/class.
4. Splash start (static markup, stable top).
5. `markAppReady()` → `splash.appReady()` (idempotent).
6. `syncChromeH()`: измерить `.h2-compact` (44) или `.h2-brandline` (32), добавить `--jq-top`, записать `--topbar-h`; **не** мерить `.topbar` (он hidden).
7. На `contentSafeAreaChanged`/`viewportChanged`/resize — пересчитать `T`/`--topbar-h`; splash top не двигать; после T-stable — exit.

Если setup после render — app сдвигается под splash; splash top всё равно стабилен, но CLS под ним скрыт `visibility:hidden`.

**Fallback инсетов (core phase 1):**
- `T = safe.top + content.top`, только в **fullscreen**; `content.top === 0` → `safe.top + FULLSCREEN_CONTENT_FALLBACK[platform]`.
- fallback: **ios 46, android 46, web 56, webk 56, weba 59, tdesktop 46**.
- 430 iOS: 59+46 = **105**; Android 24+46 = **70**; web 0+56 = **56**; weba **59**; tdesktop **46**.
- `confirming`/`expanded`: `--jq-top = 0` (fallback не применяется).
- **Entry click, content 0**: `pending-enter` → `fullscreenChanged true` → `fullscreen` + fallback T (**105** на iOS 430), без ожидания content; content>0 позже уточняет T. H2 сразу.
- `is-telegram` — только при `initData`; vendor SDK без initData → `unsupported`, top0, entry hidden, request no-op.

### 9.3. Worker / release

- Worker **не меняем**: `setChatMenuButton` URL = `APP_URL`; welcome-кнопка = `FULLSCREEN_URL` + `remind:on`; текущие тесты `tests/worker.test.mjs` (1159–1160) остаются.
- **Secondary entry** (welcome direct link) уже работает; primary — Launch Mode; entry 32/44 — fallback.
- App test: `fullscreen` → H2, no request; `expanded` → entry; `confirming` → no H2/entry.
- **Release checklist M8:**
  1. Если Main App Launch Mode уже **Fullscreen** — вернуть **Compact** до релиза.
  2. Задеплоить 0.230; проверить expanded/entry fallback.
  3. Только потом включить **Launch Mode = Fullscreen**; проверить H2.
  4. Worker не деплоить. 0.229 в fullscreen со старой шапкой — ожидаемо.
- Rollback: app; Worker не трогали.

### 9.4. Модули

| Файл | Изменение |
|---|---|
| `index.html` | entry fallback; static splash; inline splash-skip; 3 nav |
| `js/telegram.js` | fullscreen state/insets/`is-h2`/entry/exit per research |
| `js/app.js` | setup before render; sync H2/compact; entry; splash app-ready |
| `js/app-shell.js` | theme/cloud sync; compact context; `syncChromeH` (`.h2-compact`/brandline, не `.topbar`) |
| `js/topbar.js` | compact 44 (только не-pult): back/title/condition/exit |
| `js/screens/home.js` | brandline, H2 hero/kicker, pult |
| `js/screens/lecture.js` | brandline, pult first card |
| `js/screens/progress.js` | brandline, pult after stats |
| `js/theme.js` | без логики |
| `js/cloud-setup.js` | обновлять оба cloud-слота; без сети |
| `js/splash.js` (новый) | start/slow/exit/handoff |
| `css/styles.css` | compact/pult/H2/splash/entry/reduced |
| `worker/src/index.js`, `tests/worker.test.mjs` | **без изменений**; regression URL=`APP_URL` |
| `tests/h2-splash.test.mjs` | разметка/классы/3 nav/no dot |
| `tests/smoke.mjs` | splash off, H2/entry hidden, no dot, 3 nav |
| `tools/css-baseline.mjs` | `?css-baseline=1`; splash skip; H2/compact hidden; 0 новых |
| `DESIGN.md`, docs, bump 0.230 | |

### 9.5. `--topbar-h` contract (H1)

В fullscreen `.topbar` скрыт, поэтому мерить его нельзя. Контракт:

| Переменная | Pult-экраны (home/lecture/progress) | Compact-экраны (task/quiz/summary/result/practice/explanation) |
|---|---|---|
| `--h2-content-top` | `T` = 105/93/66 | `T+44` = 149/137/110 |
| `--topbar-h` | **`T+32`** = 137/125/98 | **`T+44`** = 149/137/110 |
| scroll-margin | **8** (brandline не sticky) | **`T+44+8`** = 157/145/118 |
| источник | `.h2-brandline` offsetHeight 32 + `--jq-top` | `.h2-compact` offsetHeight 44 + `--jq-top` |

- `syncChromeH()`: `top = parseFloat(--jq-top)||0`; `h = compact.offsetHeight (44)` или `brandline.offsetHeight (32)`; set `--topbar-h = top+h`.
- ResizeObserver на `.h2-compact`/`.h2-brandline`; пересчёт на `contentSafeAreaChanged`, `fullscreenChanged`, resize.
- **Не** использовать `.topbar.offsetHeight`; в H2 он 0.
- **Summary — compact, не pult.** `.summary-screen` входит в compact-группу; readline top = **149/137/110**, не 137/125/98.
- Pult brandline не sticky: pult `scroll-margin = 8`, **не** `--topbar-h`; readline на pult нет.
- Потребители: `.task-view.is-code-mode` height (`--vvh - --topbar-h` compact), `.quiz-head` sticky `top` (compact 149/137/110), `.summary-screen .sum-readline` top (compact 149/137/110), `scroll-margin-top`: compact `--topbar-h + 8`, pult `8`. Никаких хардкодов 52/53/72.

### 9.6. Keyboard / auto-exit (H4)

- Источник `--vvh` — существующий `js/task-editor.js` (visualViewport, rAF); fallback `innerHeight`.
- Task editor area = `--vvh - --topbar-h`; compact topbar-h = 149/137/110.
- 390×844, keyboard 300: vvh≈544, area **407** (не 386).
- 320×568, keyboard 260: vvh≈308, area **198** (не 189).
- 360×800, keyboard 300: vvh≈500, area **386** (не 377).
- 320×480, keyboard 260: vvh≈220, area **110 <120** → один auto-exit за сессию редактирования.
- Условие: fullscreen + `body.is-code-mode` + фокус в `.code-editor` + area<120 после `visualViewport.resize`/focus; debounce 150; высота читается напрямую в rAF (не stale `--vvh`); один `exitFullscreen`; черновик/фокус сохранить; тоста нет; повторно в сессии не срабатывает.
- Quiz: текстового ввода/клавиатуры нет; auto-exit не применяется; `--topbar-h=149/137/110` для `.quiz-head`.
- Если позже появится input в quiz — тот же guard, отдельный AC.

### 9.7. CSS baseline / stuck splash / markAppReady

- `tools/css-baseline.mjs` открывает `?css-baseline=1`: splash skip **до первого paint**; H2/compact скрыты в expanded; `.topbar` 53; `npm run css:check` 0 новых. `?smoke` — то же + smoke 119+.
- Splash safety: 8 с без app-ready или `window.error`/`unhandledrejection` до ready → hide без handoff, app visible, один раз; без спиннера.
- `markAppReady()` → `splash.appReady()`; idempotent; если ready уже был — exit на следующем кадре; не ждёт cloud/theme.

---

## 10. Точные размеры: сводка

### 10.1. Compact

| Ширина | T | brandline mark x / y | pult content | compact content | task condition | task exit |
|---|---|---|---|---|---|---|
| 430 | 105 | 16 / T+4 (109) | **105** | **149** | 44 | 44 |
| 390 | 93 | 16 / 97 | **93** | **137** | 44 | 44 |
| 320 | 66 | 12 / 70 | **66** | **110** | 44 | 44 |

- Home/lecture/progress: brandline 32, mark y=`T+4`, hero `T+40`, pult внутри; content `T`.
- Task/quiz/others: compact 44, content `T+44`.
- Task condition/exit right 8.

### 10.2. Pult

| Ширина | hero inner | cluster | label max |
|---|---|---|---|
| 430 | 31…399 (368) | 251…399 (148) | **212** |
| 390 | 31…359 (328) | 211…359 (148) | **172** |
| 320 | 24…296 (272) | 148…296 (148) | 116 |

### 10.3. Splash / entry

- Splash: top 105 design/T; x 24/22/20; mark 96/92/80; title 54/50/38; bottom `max(env, --jq-bottom, 34)` = 34.
- Entry expanded: 32/44, icon 17, before theme; at 320 right cluster 128.

---

## 11. Критерии приёмки

`[T]` текст/юнит, `[H]` headless, `[S]` smoke, `[D]` устройство.

### AC-H2-01 (P1). Старт уже в fullscreen
**Given** Main App открыт с Launch Mode Fullscreen (или fullscreen включён снаружи), `isFullscreen=true`.
**When** старт.
**Then** H2 на home; entry скрыт; **ни одного** `web_app_request_fullscreen`; `console.error` 0. `[T]` `[D]`

### AC-H2-02 (P1). Fullscreen не сработал
**Given** state `expanded` (hint false или confirming истёк), даже если в URL есть `mode=fullscreen`.
**When** старт.
**Then** expanded: текущая `.topbar`, entry fallback 32/44 виден; H2 нет; автоматического запроса нет; клик entry → один request; `ALREADY` → H2; `UNSUPPORTED` → entry hidden + toast. `[T]` `[D]`

### AC-H2-03 (P1). Нет API
**Given** клиент <8.0 или нет методов.
**Then** entry hidden; H2 нет; вызовов нет; 0 ошибок; expanded 0.229; splash в expanded. `[T]` `[D]`

### AC-H2-04 (P1). Scope B: нет legacy topbar
**Given** fullscreen, каждый экран Scope B.
**Then** `.topbar` display:none на всех; home/lecture/progress — brandline 32, content `T` (105/93/66); task/quiz/others — compact 44, content `T+44` (149/137/110); pult только home/lecture/progress; возврата к 53/158 нет. `[T]` `[H]`

### AC-H2-05 (P1). Home chrome-less
**Given** fullscreen home.
**Then** brandline 32: только mark 24 (x16/16/12, y=T+4) + `JAVA TIME` 9/9/8; **в brandline нет** compact/back/theme/cloud/exit/topbar/точки; pult ниже в hero; hero `T+40` (145 на 430); content `T`=105. `[H]`

### AC-H2-06 (P1). Lecture/progress chrome-less
**Given** fullscreen lecture/progress.
**Then** brandline 32 (mark 24 y=T+4, wordmark), no compact; pult в first card (lecture) / после stats (progress); content `T` =93/66; no legacy topbar. `[H]`

### AC-H2-07 (P1). Task compact + exit
**Given** fullscreen task.
**Then** normal task compact 44: back 44, title, exit 44, **no condition**, content 149. Editor compact: back 44, title, **condition 44**, exit 44. Exit → `exitFullscreen`, задача не закрывается; back/condition — те же действия, что expanded; expanded topbar не меняем. `[H]` `[D]`

### AC-H2-08 (P1). Quiz compact + exit
**Given** fullscreen quiz.
**Then** compact 44: back 44, title, exit 44, no condition/theme/cloud; closing confirmation; exit не закрывает квиз; content 149. `[H]` `[D]`

### AC-H2-09 (P1). Summary/result/etc compact
**Given** fullscreen summary/result/block/practice/explanation*.
**Then** compact 44: back (если контекст) + title + exit; no theme/cloud/pult; content 149; exit не закрывает приложение. `[H]` `[D]`

### AC-H2-10 (P1). Нет возврата legacy 53
**Given** переходы home→lecture→task→summary→home в fullscreen.
**Then** home/lecture/progress content `T`; compact-экраны `T+44`; legacy `.topbar` нигде не появляется; entry не виден; разница 105↔149 — разные типы экранов, не возврат 53. `[H]` `[D]`

### AC-H2-11 (P1). Pult grid
**Given** home/lecture/progress, 430/390/320.
**Then** content row 44; label 44 с текстом ровно `УПРАВЛЕНИЕ`; cluster 148; gaps 8; centers y ±0.5; cluster right = hero content right ±1; no `.cloud-dot`; no circle (`background transparent`, `border 0`, `radius 0`). `[H]`

### AC-H2-12 (P1). Pult horizontal
**Then** inner 31…399 / 31…359 / 24…296; cluster 251…399 / 211…359 / 148…296; label 212/172/116; no h-scroll. `[H]`

### AC-H2-13 (P1). Pult placement
**Given** home/lecture/progress.
**Then** home pult after CTA in `.home-hero`; lecture last child `.lec-card--summary`; progress after `.progress-stats`; pult total 55 (10+1+44); scrolls with hero. `[H]`

### AC-H2-14 (P1). Тема
**Given** pult theme, pref auto/light/dark.
**Then** 3 stacked icons 17; active opacity1; cross-fade150; colors180; aria/data-pref sync expanded; storage same. `[T]` `[H]`

### AC-H2-15 (P1). Тема reduced
**Then** transitions 0; instant icon; no layout shift. `[H]`

### AC-H2-16 (P1). Облако 5 без точки
**Given** data-state 5.
**Then** одна иконка 17; colors ok/accent/muted/bad/faint; cross-fade150; aria/title; **no dot/badge/bg**; slot44; status not button. `[T]` `[H]`

### AC-H2-17 (P1). Облако функционально
**Then** `#cloud-badge` и `.h2-slot--cloud` синхронны; сеть/состояния не изменились; клика нет; hidden вне TG. `[T]` `[D]`

### AC-H2-18 (P1). Expanded не сломан
**Given** браузер/expanded.
**Then** `.topbar` 53, theme/cloud как 0.229; H2/compact hidden; entry hidden in browser, visible TG+API; `css:check` 0; smoke 119+. `[T]` `[S]`

### AC-H2-19 (P1). Entry 320
**Given** 320 expanded + editor.
**Then** entry44+theme44+cloud20+gaps=128; editor theme/cloud hidden → entry44 + condition76 + gap10 = **130** (не 184); no overlap; h-scroll 0; plan B hide entry only in editor ≤359.98. `[H]`

### AC-H2-20 (P1). Entry только expanded
**Given** fullscreen.
**Then** entry отсутствует (display:none); exit в compact/pult; outside API entry hidden; no duplicate. `[T]` `[H]`

### AC-H2-21 (P1). Splash skip
**Given** smoke/css-baseline/preview/off/non-home/**history.state.screen**.
**Then** splash display:none first frame; no timers; smoke 119+; css 0; no CLS. `[T]` `[S]`

### AC-H2-22 (P1). Splash geometry
**Given** launch home fullscreen/expanded, 430/390/320.
**Then** top **105 design** fullscreen / 0 expanded / `env(safe-top)` PWA; x 24/22/20; mark 96/92/80; axis; title; bottom `max(env, --jq-bottom, 34)` = **34** (Android jq-bottom24 → 34); no h-scroll; top не читает `--jq-top`. `[H]` `[D]`

### AC-H2-23 (P1). Splash timing
**Then** is-in next rAF; delays 40/120/240/300/380/420; slow at 600; exit = **ready && T-stable** (T event или cap 2.5 с), no minimum; top splash не меняется; no spinner. `[H]` `[D]`

### AC-H2-24 (P1). Splash slow
**Given** no ready at 600.
**Then** hint→status 200; slow once; ready+T-stable → exit. `[H]`

### AC-H2-25 (P1). Splash exit/handoff
**Given** ready, fullscreen home/expanded.
**Then** target измеряется после T-stable; exit 150–300; hide 320; mark to brandline mark 24 (x16/16/12, y=T+4) or expanded brand 28/PWA 28; first frame no flash; no re-run. `[H]` `[D]`

### AC-H2-26 (P1). Splash once
**Then** SPA no restart; bfcache hide; reload one. `[T]` `[H]`

### AC-H2-27 (P1). Splash reduced
**Then** no animations; static; exit 0; no fly. `[H]`

### AC-H2-28 (P1). Splash a11y/scroll
**Then** aria-hidden; no focus; taps blocked; scroll lock/restore; z90; update-bar/toast under. `[H]` `[D]`

### AC-H2-29 (P1). Splash theme/CLS
**Then** tokens; no white flash; version footer; app `visibility:hidden` под splash → CLS **≤0.01**; первые 500 мс top ±1 px. `[H]` `[D]`

### AC-H2-30 (P1). Worker: текущее поведение
**Given** `worker/src/index.js`, `tests/worker.test.mjs`.
**Then** menu URL = **`APP_URL`**; welcome-кнопка = `https://t.me/java_ur_bot/javatime?mode=fullscreen` + `remind:on`; текущие тесты 1159–1160 зелёные; **ничего не меняем**. `[T]`

### AC-H2-31 (P1). Entry: Launch Mode + fallback
**Given** Main App настроен Launch Mode = Fullscreen.
**Then** state `fullscreen` → H2 без request; `expanded` → entry 32/44; `confirming`/`pending-*` → H2/entry hidden; menu/direct link/Worker не меняются; no auto request. `[T]` `[D]`

### AC-H2-32 (P1). Нет нового меню/вкладки
**Then** нет ⋯/overflow; 3 вкладки (Курс/Практика/Прогресс); нет 4-й «Разбор». `[T]` `[H]`

### AC-H2-33 (P1). Автослой
**Then** `npm test` ≥886+new/0; smoke 119+new/0; css 0 new; 0 console.error; old clients 0.229. `[T]` `[S]`

### AC-H2-34 (P1). Device
**Given** iPhone 430/390/320 + Android, Launch Mode Fullscreen или fallback entry.
**Then** fullscreen; T 105/93/66; home/lecture/progress content 105/93/66 + pult; task/quiz/others content 149/137/110 + compact; exit/theme/cloud/splash; no h-scroll; 0 errors. `[D]`

### AC-H2-35 (P1). `--topbar-h`: compact
**Given** fullscreen compact task/quiz/summary/result/practice/explanation, 430/390/320.
**Then** `--topbar-h` = **149/137/110**; task editor height `vvh − topbar-h`; quiz-head `top` = 149/137/110; **summary readline `top` = 149/137/110**; scroll-margin = `topbar-h + 8` = **157/145/118**; `.topbar.offsetHeight` не используется (0). `[H]`

### AC-H2-35B (P1). `--topbar-h`: pult
**Given** fullscreen home/lecture/progress, 430/390/320.
**Then** `--topbar-h` = **137/125/98** (T+32); pult `scroll-margin = 8` (brandline не sticky); readline на pult нет; `.topbar.offsetHeight` не используется. `[H]`

### AC-H2-36 (P1). Keyboard / auto-exit
**Given** fullscreen, `.is-code-mode`, фокус в `.code-editor`, клавиатура.
**Then** 390×844 (vvh≈544) area **407**; 320×568 (308) **198**; 360×800 (500) **386**; 320×480 (220) **110<120** → ровно один `exitFullscreen` за сессию, draft/фокус сохранены, тоста нет; height читается из `visualViewport.height` в rAF; quiz (нет input) не авто-выходит. `[H]` `[D]`

### AC-H2-37 (P1). Splash stable top / CLS / safety
**Given** T приходит асинхронно; splash start.
**Then** top splash = 105 design (fullscreen) / 0 expanded / env PWA и не меняется первые 500 мс (±1); app hidden до T-события/cap 2.5 с; CLS ≤0.01; exit ждёт ready+T-stable; 8 с без ready → hide без handoff, app visible; `markAppReady` idempotent. `[H]` `[D]`

### AC-H2-38 (P1). Compact position
**Given** compact task/quiz, scroll.
**Then** compact `position:sticky`, `top: var(--jq-top)` = T (105/93/66), height 44, z6, bg `--bg`; content starts `T+44`; not `top:0`; не уходит под TG-контролы. `[H]`

### AC-H2-39 (P1). Baseline / deltas
**Given** `?css-baseline=1`, `?smoke`.
**Then** `tools/css-baseline.mjs` + `?css-baseline=1`: splash skip до paint; H2/compact hidden; `.topbar` 53; `css:check` 0 новых; 3 вкладки; нет cloud-dot; quiz без условия; `.h-exit-bottom` отсутствует. `[T]` `[S]`

### AC-H2-40 (P1). Web/Desktop
**Given** Telegram Web K/Desktop, `isFullscreen=true`.
**Then** H2/compact **live**; `T` из content 56/40–56 (fallback 56/59/46 при content0); confirming закрывает stale; нет h-скролла; exit; 0 ошибок; manual Web K/Desktop: открыть/выйти, кнопки; визуальные пиксели — только mobile 430/390/320. `[D]`

### AC-H2-41 (P1). Release: 0.230 → Launch Mode
**Given** 0.230 готов; если Launch Mode уже Fullscreen — вернули **Compact** до релиза.
**When** 0.230 live → проверка expanded/entry → включаем Launch Mode Fullscreen.
**Then** H2 сразу; no `requestFullscreen`; Worker не деплоился; 0.229 в fullscreen со старой шапкой — ожидаемо. `[D]` (release checklist)

### AC-H2-42 (P1, устройство). App не прыгает после exit
**Given** iPhone 430/390/320/Android, splash exit.
**Then** до exit app `visibility:hidden`; после скрытия splash H2/old chrome на месте; `scrollY` и bbox brand/hero не меняются >1 px за 100 мс после exit; повторного splash нет. `[D]`

### AC-H2-43 (P1). Stale hint / confirming / reload / reopen
**Given** stale `isFullscreen=true`, content.top=0.
**Then** state `confirming`, `--jq-top=0`, H2 нет, entry hidden, timer 500; content>0/`activated` → fullscreen (timer снят); истёк → expanded + entry; reload/reopen повторяет confirming→expanded, без auto request/H2. `[T]` `[H]` `[D]`

### AC-H2-44 (P1). Fallback insets / entry click content0
**Given** fullscreen, content.top=0.
**Then** `T = safe + fallback`: ios/android 46, web/webk 56, weba 59, tdesktop 46; 430 iOS = **105**, Android = **70**, web=56, weba=59, tdesktop=46; entry click content0 → fullscreen fallback **105**; content>0 wins; confirming/expanded top=0. `[T]` `[H]`

### AC-H2-45 (P1). Vendor SDK без initData
**Given** `window.Telegram.WebApp` есть, `initData=""`.
**Then** `isTelegram=false`, state `unsupported`, no `is-telegram`/`is-tg-fullscreen`, no H2/entry, `requestFullscreen()` no-op (0 calls), 0 ошибок. `[T]` `[D]`

---

## 12. Что проверяется каким слоем

| Слой | Что |
|---|---|
| Unit/text `tests/h2-splash.test.mjs` | brandline/pult + compact non-pult, 3 nav, no dot, 5 cloud, 3 theme, entry hidden browser/API, exit in compact, no 4th tab, splash skip, Worker URL=`APP_URL` |
| Headless `?h2=1&h2top=105&h2bottom=34&splash=off` | 430/390/320: brandline+pult content105; compact+content149; label212/172/116; topbar-h 137/149; editor 407/198; no h-scroll |
| Headless `?splash=start|slow|exit` | static frames, top/x/mark/title, handoff target, no overflow |
| Smoke `?smoke` | splash off, H2/entry hidden, no dot, 3 nav, 119+new |
| CSS baseline `?css-baseline=1` | splash off, H2 hidden, 0 new |
| Worker `tests/worker.test.mjs` | menu URL **`APP_URL`** (без mode) |
| Device | T, mode start, entry fallback, exit, task/summary compact, splash, theme/cloud, 320 |

---

## 13. Риски

| # | Severity | Риск | Что делать |
|---|---|---|---|
| R1 | **high** | Launch Mode не применился/клиент открыл expanded → H2 не на launch | Entry fallback; AC-H2-02/31; live smoke |
| R2 | **high** | Direct link не поддерживается клиентом/ботом — старт expanded | Entry fallback (A); B только после live; AC-H2-02 |
| R3 | **high** | Ошибочная трактовка Scope B как «compact на home» убивает H2 и +63 | В ТЗ/AC зафиксировано: pult-экраны 105, compact 149; QA проверяет оба |
| R4 | **high** | Exit только в compact; на pult-экранах exit в пульте, может уехать при скролле | AC-H2-07/13; native TG controls |
| R5 | **medium** | Разница 105 vs 149 воспринимается как «скачок» | Принято: разные типы экранов; legacy 53 не возвращается; AC-H2-10 |
| R6 | **medium** | 320: compact back+title+condition+exit | AC-H2-07; title ellipsis; 183+title |
| R7 | **medium** | Cloud status 3×44, но не кнопка | Решение: status; AC-H2-16 |
| R8 | **medium** | 4-я вкладка «Разбор» в макете | Решение: 3 вкладки; AC-H2-32 |
| R9 | **medium** | Splash exit сразу по ready обрезает entrance | Принять; AC-H2-23 |
| R10 | **medium** | Splash не skip → smoke/baseline red | AC-H2-21; test hooks |
| R11 | **medium** | CSS H2 протекает в expanded | scope `html.is-h2`; AC-H2-18 |
| R12 | **medium** | Два theme/cloud контрола рассинхрон | единый source; AC-H2-14/17 |
| R13 | **medium** | «Условие» не в editor / попало в normal task | Только editor; expanded не меняем; AC-H2-07 |
| R14 | **medium** | Pult scroll → exit/theme/cloud уезжают | Принято владельцем; native TG controls; принято владельцем |
| R15 | **medium** | Fullscreen enter/exit scroll jump | AC-H2-07/25; scrollY |
| R16 | **low** | Старый `.cloud-dot` остался в CSS | удалить/не использовать; AC-H2-16 |
| R17 | **low** | Версия в splash/hardcode | footer; AC-H2-29 |
| R18 | **low** | Новые иконки/hex | sprite/токены |
| R19 | **medium** | iOS/Android fullscreen отличается | AC-H2-34 |
| R20 | **low** | Splash без ready навсегда | 8 с safety/error; AC-H2-37 |
| R21 | **medium** | Entry fallback 320 в editor | AC-H2-19; plan B |
| R22 | **low** | Pult progress slot | Q2 |
| R23 | **high** | `--topbar-h` меряет скрытый `.topbar` → 0; ломает editor/quiz/readline | §9.5; AC-H2-35 |
| R24 | **high** | Клавиатура: старые 386/189/377 неверны для compact 149/137/110 | §9.6: 407/198/386; 320×480 110<120; AC-H2-36 |
| R25 | **high** | Splash читает async `--jq-top` → скачок/CLS | design-T 105; app hidden; T-stable; AC-H2-37 |
| R26 | **medium** | PWA `env()` не учтён в splash | §8.6; AC-H2-37 |
| R27 | **medium** | Web/Desktop не покрыт | §1.6; AC-H2-40 |
| R28 | **medium** | markAppReady вызван до splash init | idempotent `splash.appReady()`; AC-H2-37 |
| R29 | **high** | Stale `isFullscreen` доверяем → H2/entry в неверном состоянии | confirming 500/content; AC-H2-43 |
| R30 | **high** | content.top=0 → T=0/неверный top | fallback map; AC-H2-44 |
| R31 | **medium** | Vendor SDK без initData включает TG | `isTelegram`=initData; AC-H2-45 |

---

## 14. Открытые вопросы / blockers

| # | Вопрос | Адресат | Блокер? |
|---|---|---|---|
| Q1 | Splash safety 8 с/ошибка — ок? | владелец | нет |
| Q2 | Progress pult: после stats? | дизайнер | нет |
| Q3 | Entry icon chevron-up 17? | дизайнер | нет |
| Q4 | Practice/explanation hub compact без back? | дизайнер | нет |
| Q5 | Splash в expanded: handoff в старый brand 28? | владелец | нет |

**Рекомендации:** Q1 — 8 с. Q2 — после stats. Q3 — chevron-up. Q4 — title+exit. Q5 — да.

---

## 15. Что не делать

- Auto-request fullscreen, localStorage-режим, lock orientation.
- Закрывать задачу/Mini App по exit.
- Новое меню/⋯/4-я вкладка.
- Точка/бейдж/фон облака; менять сеть/состояния.
- Hardcode 105/34; `env()` вместо `--jq-*`.
- Новые иконки/hex; `transition-all`; анимации без reduced.
- Дублировать id/контролы; второй источник темы/облака.
- H2 в expanded; старый topbar в fullscreen.
- Splash на smoke/css-baseline/preview/non-home; fake progress; spinner.
- Менять menu URL/direct link/Worker; primary — Launch Mode Fullscreen.
- Менять research/decision/макеты.

---

## 16. Самопроверка

- [x] Вход: Launch Mode Fullscreen primary; `isFullscreen` hint; confirming 500/content; no auto; entry only expanded.
- [x] Выход: compact exit (task/quiz/other), pult exit; не close.
- [x] Scope B: no legacy 53; home/lecture/progress 105 + pult (+63); compact 149 (+19).
- [x] Облако без точки; 5 состояний; функционал не меняется.
- [x] Theme/cloud sync; no new menu; 3 tabs.
- [x] Splash: stable design top, T-stable, CLS, safety, markAppReady, PWA env.
- [x] Worker/menu/direct link **не меняются**; regression test.
- [x] 46 AC с числами и слоями; 31 риск; 5 вопросов (0 блокеров).
- [x] Точные 430/390/320 actual/design.
- [x] Выравнивание grid/центры без baseline.
- [x] Код не менялся, коммитов нет.

### Версия

- v0.7 / 08.12.2026 / аналитик / core phase1: isFullscreen hint, confirming 500/content, fallback insets, stale/reopen/reload, vendor no initData, Web/Desktop live.
- v0.6 / 08.12.2026 / аналитик / summary compact, pult scroll-margin 8, HEAD/secondary welcome, splash bottom, T-cap, baseline tool, task condition only editor, release checklist, L1–L3.
- v0.5 / 08.12.2026 / аналитик / финальный entry: Launch Mode Fullscreen, menu/direct/Worker убраны; Q-entry закрыт.
- v0.4 / 08.12.2026 / аналитик / BL1 A/B entry, BL2 stable splash top, H1 topbar-h, H2 label 212/172/116, H3 deltas, H4 keyboard, M1–M9.
- v0.3 / 08.12.2026 / Scope B fix: no legacy 53, 105 pult / 149 compact.
- v0.2 / 08.12.2026 / mode link, exit compact, cloud no dot.
- v0.1 / 08.12.2026 / первый draft.
