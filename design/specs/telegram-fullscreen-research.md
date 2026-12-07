# Research v1.3 — Telegram fullscreen (#73)

**Роль:** аналитик (`dev-team-workflow`, режим одного специалиста).
**Тип документа:** исследование и решение по UX/технике, **не ТЗ на код**.
**Дата:** 08.12.2026.
**Ревью:** v1.0 → SPEC_RETURN (blocker 1, high 5, medium 9, low 4); v1.1 → SPEC_RETURN (high 2, medium 10, low 5); v1.2 → **SPEC_RETURN (high 1, medium 2, low 3)**. v1.3 закрывает F1–F6; что осталось — §15.
**Версия проекта:** 0.229, HEAD `8850a7d` (исследование начато на 0.228 / `e7ca8c7`; на 0.229 перепроверены ссылки и тесты).
**Issue:** [#73](https://github.com/ward93-ux/java-quiz/issues/73), смежное [#67](https://github.com/ward93-ux/java-quiz/issues/67).
**Ветка workflow:** research → гейт 1 → скептик → гейт 2 → отдельная задача на код.

---

## 0. Решение коротко

1. **Fullscreen не является лекарством от двойной шапки.** Telegram в fullscreen убирает свою шапку, но заменяет её плавающей полосой управления высотой **46 px** (iOS/Android, подтверждено исходниками клиентов). Если наша шапка (53 px) остаётся, выигрыш по вертикали — **≈10 px** (может быть 0 или −2 px при короткой шапке TG), а не 150. Если нашу шапку скрыть, максимум — **≈63 px**. Числа 150 px не существует ни в одном варианте: 150 — это сумма «шапка TG + наша шапка», но над контентом всё равно остаётся плавающая полоса TG.
2. **Вход — только явная кнопка, без auto-request.** На Telegram Web (Web K) `requestFullscreen()` реализован через браузерный Fullscreen API и требует пользовательского жеста; автозапрос на загрузке там падает в `UNSUPPORTED`. Кнопка решает и жест, и «страшно/неожиданно», и обратимость.
3. **Наша шапка в fullscreen остаётся.** Плавающие кнопки Telegram (свернуть/закрыть) на Android **закрывают/сворачивают мини-приложение**, а не выходят из fullscreen; на iOS «minimize» уводит приложение в док. Без нашей кнопки выхода пользователь остаётся в fullscreen без явного выхода. Поэтому в этой итерации шапку не скрываем.
4. **Инсеты считаются как сумма:** `top = safeAreaInset.top + contentSafeAreaInset.top` в fullscreen, `0` в expanded. Текущие `56 px` и `max(safe, content)` — неверны. Это закрывает #67: контентный инсет не приходил потому, что в expanded он **законно равен 0**.
5. **Двойная шапка решается минимально:** в Telegram скрываем **только текст** бренда (`Java Time`), знак остаётся; высота ряда не меняется. Полноценный chrome-less fullscreen (скрыть нашу шапку и получить 63 px) — отдельная дизайн-задача, не в этой реализации.
6. **150 px — это стоимость двойного хрома, а не требование.** Вопрос к владельцу: принимаем ли **≈10 px (2–18)** как результат fullscreen? Если нет — нужен отдельный дизайн chrome-less режима (≈63 px) или отказ от fullscreen. Нельзя обещать «вернуть 150 px»: столько не вернёт ни один вариант.
7. **Пререквизит перед кодом:** CSS-эталон уже красный (28 расхождений на 0.229, drift 0.228, не #73). Переснять `design/baseline/css.json` отдельной задачей с ревью диффа; после этого AC — **0 НОВЫХ отличий**, а не «0 отличий» на текущем эталоне. Иначе `css:check` не сможет поймать регрессию #73.

**Что делать:** сначала переснять CSS-эталон (отдельная задача), затем кнопка-переключатель в шапке, корректные инсеты, состояния по событиям, fallback для старых клиентов, тесты.
**Что не делать:** auto-request, скрытие нашей шапки, `56 px`, `max()`, браузерный Fullscreen API, лок-ориентация, хранение режима в localStorage.

---

## 1. Проблема и текущее поведение

### 1.1. Что видит пользователь

На телефоне приложение открыто в Telegram. Сверху одновременно:

- шапка Telegram: закрыть/назад, название бота «Java Time», «⋯»;
- наша шапка: знак + `Java Time`, кнопка темы, облако (на вложенных экранах — `←` и контекст).

Две полосы занимают верх. Приложение разворачивается только до `expanded` (bottom sheet на всю высоту), но не в fullscreen. Кнопки «на весь экран» нет.

### 1.2. Что делает код

| Место | Что делает | Следствие |
|---|---|---|
| `js/telegram.js:56` | `app.expand()` | разворачивает sheet, не fullscreen |
| `js/telegram.js:35` | `isExpanded \|\| isFullscreen` | fullscreen только читается |
| `js/telegram.js:45` | `classList.toggle("is-tg-fullscreen", app.isFullscreen)` | класс есть, но `requestFullscreen()` нигде не вызывается |
| `js/telegram.js:65` | слушает `fullscreenChanged` | обработчик есть, перехода нет |
| `js/telegram.js:40–41` | ставит `--jq-top`, `--jq-bottom` | **переменные нигде в CSS не используются** |
| `js/telegram.js:57` | `disableVerticalSwipes()` | вертикальные свайпы уже отключены |
| `js/cloud-setup.js:44–49` | `setupTelegram()` только при `isTelegram()` | вне Telegram и при пустом `initData` шапка/события не настраиваются |
| `js/vendor/telegram-web-app.js` | SDK `@twa-dev/sdk 8.0.2` | `requestFullscreen()` есть, но при версии < 8.0 пишет `console.error` и кидает исключение |
| `css/styles.css:295` | `body.is-telegram.is-tg-fullscreen .topbar { padding-top: calc(56px + env(safe-area-inset-top)); }` | мёртвое правило; если включится — даст неверный отступ |
| `css/styles.css:194` | `.topbar { padding: env(safe-area-inset-top) 0 0; }` | `env()` — не инсеты Telegram |
| `css/styles.css:1536` | `body.is-telegram .update-bar { top: calc(8px + env(safe-area-inset-top)); }` | та же проблема `env()` |
| `css/styles.css:1554` | нижний док: `env(safe-area-inset-bottom)` | в fullscreen нижний инсет TG не учитывается |
| `js/app-shell.js:76` | `ResizeObserver` на `.topbar` → `--topbar-h` | высота шапки пересчитается, если менять padding |

### 1.3. Почему fullscreen не открывается

Причин две, и обе в коде:

1. `requestFullscreen()` не вызывается вообще — приложение никогда не просит клиент перейти в режим.
2. Если добавить вызов «в лоб», на клиентах < 8.0 сработает защита SDK: `console.error('[Telegram.WebApp] Method requestFullscreen is not supported in version ...')` + `throw Error('WebAppMethodUnsupported')`. Это нарушает требование «нет ошибок в консоли TG». Нужен явный `isVersionAtLeast('8.0')`-гейт.

### 1.4. Термины: expanded / fullsize / fullscreen

В issue и в коде термины смешаны. Дальше используем строго:

| Термин | Что это | Шапка Telegram | Наша шапка |
|---|---|---|---|
| **expanded** | bottom sheet развёрнут на максимум доступной высоты (`isExpanded`) | остаётся | остаётся |
| **fullsize** | режим запуска main/side-menu мини-аппа на всю высоту (`webViewResultUrl.fullsize`) | остаётся | остаётся |
| **fullscreen** | Bot API 8.0: `requestFullscreen()`, приложение на весь экран | **нет** большой шапки, но есть плавающие кнопки поверх страницы | остаётся (если не скрыть) |

Именно **fullscreen** из Bot API 8.0 не работает. `expanded` уже работает.

### 1.5. Смежное #67: откуда взялись 56 px

В #67 зафиксировано: «в fullscreen шапка TG закрывает верх, `contentSafeAreaInset` не используется, пробовали — TG цифру не отдавал, поэтому 56 px фиксированные».

Разбор:

- `contentSafeAreaInset` — это **не** высота шапки Telegram. Это зона контента, свободная от **перекрывающего** UI Telegram **внутри webview**.
- В expanded/fullsize webview начинается **ниже** шапки TG, поэтому `contentSafeAreaInset.top = 0`. Если #67 проверяли в expanded (а fullscreen тогда ещё не был включён), это и есть объяснение: «цифра» не нужна, потому что перекрытия нет. Если же проверяли в fullscreen и получали 0 — это уже баг клиента или гонка событий, а не норма.
- В fullscreen webview начинается от верхней кромки экрана, и клиент отдаёт `contentSafeAreaInset.top = 46` (iOS/Android), а `safeAreaInset.top` = статус-бар. Складывать их нужно.
- Поэтому 56 px — не «универсальная высота шапки TG», а случайное число между 46 и 105. Оно и давало «то мало, то много».

Дополнительно: SDK 8.0.2 сам запрашивает `safe_area` и `content_safe_area` при инициализации (`telegram-web-app.js:3103–3104`), поэтому значения приходят **событием**, а не синхронно с загрузкой страницы. Читать `app.contentSafeAreaInset` сразу после `ready()` можно, но нельзя считать первое чтение истиной в последней инстанции — нужен обработчик `contentSafeAreaChanged`.

Подробная арифметика — §2.5.

### 1.6. Что уже есть в репозитории

- `--jq-top` / `--jq-bottom` — заготовка, но не подключена к CSS.
- `is-tg-fullscreen` — класс переключается, но единственное правило с ним (56 px) неверно.
- `is-tg-expanded` — класс ставится, но в CSS не используется.
- `is-compact` (scroll > 48) — класс ставится в `js/app-shell.js:57`, в CSS не используется.
- `fullscreenChanged` — слушается, но состояние не меняется, потому что вход не инициируется.
- `disableVerticalSwipes()` — уже вызывается; для fullscreen это скорее хорошо (нет случайного сворачивания), но означает, что выход должен быть явным.
- `setClosingConfirmation(state.screen === "quiz")` — подтверждение закрытия в квизе уже есть; fullscreen его не отменяет.

### 1.7. Состояние автослоя: CSS-эталон уже красный

На 0.229 (`8850a7d`) `npm run css:check` даёт **28 расхождений**:

| Экран | Что | Было → стало |
|---|---|---|
| home, 390/320, dark/light | `.app` height | 1204.09 → 1241.62 (+37.53); 1340.91 → 1392.22 (+51.31) |
| home, 390/320, dark/light | `.screen` height | +37.53 / +51.31 |
| home, 390/320, dark/light | `.block-row` | «элемент есть» → «элемента нет» |
| progress, 390/320, dark/light | `.app` height | 1306.52 → 1374.7 (+68.18); 1351.11 → 1419.3 (+68.19) |
| progress, 390/320, dark/light | `.progress-screen`, `.prg-groups` | +68.18 / +68.19 |

Это **drift 0.228**, не следствие #73: в 0.228 менялась практика/прогресс, а `design/baseline/css.json` не переснимали. Пока эталон красный, `css:check` не может служить гейтом для правок шапки.

**Пререквизит (отдельная задача, не в #73):**

1. Воспроизвести 28 расхождений на чистом 0.229.
2. Понять каждое: `.block-row` — осознанно удалён/переименован? высоты — ожидаемый рост контента?
3. Переснять `design/baseline/css.json` **с ревью диффа** (какие элементы изменились и почему), а не «сохранить как есть».
4. После пересъёма: `css:check` — 0 расхождений; в #73 AC — **0 НОВЫХ отличий** относительно нового эталона.

Без этого пункта реализация #73 не принимается: нельзя отличить «наша шапка сломала высоту» от уже существующего дрейфа.

---

## 2. Что реально поддерживается

Легенда доказательств:

- **Ф** — официальная документация Telegram.
- **И** — исходный код клиента (iOS/Android/Web/Desktop), master на 08.12.2026.
- **О** — расчёт/оценка аналитика, требует замера на устройстве.
- **?** — не проверено, открытый вопрос.

### 2.1. Bot API 8.0: поверхность API

Официально ([webapps](https://core.telegram.org/bots/webapps), [changelog 17.11.2024](https://core.telegram.org/bots/api-changelog#november-17-2024)):

| Элемент | Тип | Что делает | Версия |
|---|---|---|---|
| `requestFullscreen()` | метод | просит открыть мини-апп в fullscreen | 8.0+ |
| `exitFullscreen()` | метод | просит выйти из fullscreen | 8.0+ |
| `isFullscreen` | поле | true, если сейчас fullscreen | 8.0+ |
| `isActive` | поле | true, если мини-апп активен | 8.0+ |
| `isVersionAtLeast(version)` | метод | сравнение версии Bot API клиента | 6.1+ |
| `fullscreenChanged` | событие | состояние изменилось; обработчик без аргументов, читать `this.isFullscreen` | 8.0+ |
| `fullscreenFailed` | событие | запрос не удался; аргумент `{error}` | 8.0+ |
| `safeAreaInset` | объект | системная безопасная зона (вырез, навбар) | 8.0+ |
| `contentSafeAreaInset` | объект | зона, свободная от UI Telegram **внутри webview** | 8.0+ |
| `safeAreaChanged` | событие | изменился safe area | 8.0+ |
| `contentSafeAreaChanged` | событие | изменился content safe area | 8.0+ |

Коды ошибки `fullscreenFailed` ([webapps.md, `fullscreen_failed`](https://core.telegram.org/bots/webapps.md), [MTProto web-events](https://core.telegram.org/api/bots/webapps#fullscreen-failed)):

- `UNSUPPORTED` — fullscreen не поддерживается на устройстве/платформе;
- `ALREADY_FULLSCREEN` — приложение уже в fullscreen.

Важные детали из документации:

- Официальные доки **не требуют** жеста для `requestFullscreen()` (в отличие от `openLink`, `openSettings` и т. п., где требование указано явно). Но это не отменяет браузерных ограничений на Web-клиентах — см. §2.4.
- `requestFullscreen()` не возвращает Promise: успех/неуспех — только через события. Значит, нужен таймаут ожидания.
- В fullscreen шапка «прозрачная», а не «полностью отсутствует»: поверх страницы остаются плавающие кнопки. Документация прямо советует задавать `setHeaderColor`, чтобы определить контраст статус-бара.
- `fullscreenChanged` в MTProto дополнительно несёт `blur_enabled` (Android умеет `blur`), но официальный SDK этот параметр не передаёт; нам не нужно.

### 2.2. Платформы и клиенты

| Платформа (`platform`) | Поддержка fullscreen | Доказательство | Статус |
|---|---|---|---|
| **iOS** (`ios`) | да | **И:** `WebAppController.swift` обрабатывает `web_app_request_fullscreen` → `setIsFullscreen(true)`, шлёт `fullscreen_changed`; `fullscreen_failed` с `ALREADY_FULLSCREEN`; плавающие контролы 30 px, `contentSafeAreaInset.top = 46`; back в fullscreen шлёт `backButtonClicked`, если BackButton видим | подтверждено исходником, **не устройством** |
| **Android** (`android`) | да | **И:** `BotWebViewContainer.java` → `delegate.onFullscreenRequested`; `BotWebViewSheet.java` шлёт `fullscreen_changed`, `contentSafeAreaInset.top = dp(46)`, `safeAreaInset.top = insets.top`; `BotFullscreenButtons.java`: back/close слева, свернуть/меню справа, высота 30 dp | подтверждено исходником, **не устройством** |
| **Telegram Desktop** (`tdesktop`) | да, с оговорками | **И/репорты:** mini app fullscreen работает через `web_app_request_fullscreen` и через кнопку fullscreen в панели ([tdesktop#30963](https://github.com/telegramdesktop/tdesktop/issues/30963)); есть баги: окно не перемещается в (0,0) на Windows с двумя мониторами (6.9.3), пропадает меню окна (6.9.1), бывает запуск не на весь экран (7.0.x). `safeAreaInset = 0`, но **`contentSafeAreaInset.top` в fullscreen ненулевой** — плавающая кнопка закрытия, ориентир 40–56 px (`attach_bot_webview.cpp`) | поддержка есть, качество клиента — риск |
| **Telegram Web A** (`weba`) | только desktop, через браузерный Fullscreen API | **И:** `getIsWebAppsFullscreenSupported() { return !getIsMobile(); }` — `isMobile` это media query (узкое окно), поэтому даже desktop Web A в мобильной ширине даёт `UNSUPPORTED`; на десктопе модалка входит в `fullScreen` и `useFullscreen` вызывает `element.requestFullscreen()` (`useFullscreen.ts`: «The browser refuses without a recent user gesture»). `contentSafeAreaInset.top = 3.675 × REM` в fullscreen; root font-size 16 (`src/styles/index.scss:36`), `REM = parseInt(getComputedStyle(...).fontSize)` (`mediaDimensions.ts:10`), значит **3.675 × 16 ≈ 59** | поддержка есть на desktop; **activation из iframe не доказан** |
| **Telegram Web K** (`web`; в части SDK — `webk`) | да, через браузерный Fullscreen API | **И:** `web_app_request_fullscreen` → `document.body.requestFullscreen()`; ошибка браузера → `UNSUPPORTED`; если мини-апп не на экране → `UNSUPPORTED`; `fullscreenchange` синхронизирует выход (Esc); `safeAreaInset = 0`, `contentSafeAreaInset.top = 56` в fullscreen | работает не везде: зависит от браузера/устройства |
| **macOS native** (`macos`) | ? | отдельный Swift-клиент; исходники не проверял | **открытый вопрос** |
| **Клиенты < Bot API 8.0** | нет | **И:** в SDK 8.0.2 `requestFullscreen()` кидает `WebAppMethodUnsupported` и пишет `console.error` | подтверждено |
| **Обычный браузер / PWA** | нет (и не нужно) | `window.Telegram.WebApp` есть (скрипт грузится всегда), но `initData` пуст, версия 6.0 | вне scope |

Вывод: **поддержка не «везде»**. Мобильный Web A — гарантированный `UNSUPPORTED`; Web K зависит от браузера; iOS/Android/Desktop — да, но проверка на живых устройствах обязательна.

### 2.3. Версии

- Bot API 8.0 — 17.11.2024. Точные минимальные версии приложений Telegram не публикуются. Контракт — `isVersionAtLeast('8.0')`, а не «Telegram 11.x».
- `isVersionAtLeast('8.0')` означает «клиент заявляет поддержку Bot API 8.0», но **не гарантирует** платформенную поддержку (пример: мобильный Web A заявляет версию, но отвечает `UNSUPPORTED`). Поэтому после проверки версии всё равно нужен обработчик `fullscreenFailed`.
- В репозитории SDK 8.0.2; для fullscreen его достаточно. Более новые методы (`hideKeyboard` 9.1, `DeviceStorage` 9.0) не нужны.

### 2.4. Нужен ли жест

| Клиент | Жест | Доказательство |
|---|---|---|
| iOS native | нет | **И:** `web_app_request_fullscreen` обрабатывается сразу, без проверки user activation |
| Android native | нет | **И:** то же, `onFullscreenRequested` вызывается сразу |
| Desktop | нет | **И:** обработчик события без gesture-проверки |
| Web K (`web`/`webk`) | **да, фактически** | **И:** вызывает `body.requestFullscreen()` — браузерный Fullscreen API требует transient user activation; без жеста промис отклоняется и клиент шлёт `UNSUPPORTED` |
| Web A desktop | **не доказано, что не нужен** | **И:** модалка переключает состояние, но `useFullscreen` вызывает браузерный `element.requestFullscreen()`; в коде прямо: «The browser refuses without a recent user gesture». Передаётся ли activation из iframe при клике внутри мини-аппа — **не проверено** |
| Web A mobile | — | всегда `UNSUPPORTED` |

Итог:

- Официальная документация Telegram жест **не требует**.
- На практике **Web K требует**, потому что это браузерный API. **Web A desktop** тоже использует браузерный API; нужен ли жест внутри iframe — не доказано, проверяется живым тестом (AC-73-19).
- Универсальное безопасное правило: **вызывать `requestFullscreen()` только из обработчика клика/тапа**. Это одновременно закрывает Web K и не ухудшает native.
- **Auto-request на загрузке** технически сработает на iOS/Android/Desktop, но **гарантированно упадёт** на Web K и мобильном Web A; плюс это неожиданный переход в режим без явного действия. Поэтому auto отклонён (§3).

### 2.5. Safe area и content safe area: как считаются на самом деле

Это ключевой раздел. Ошибка здесь даёт либо контент под кнопками Telegram, либо пустую полосу в 50–100 px.

#### iOS

Из `WebAppController.swift`:

- В fullscreen webview ставится в `top = 0` (под статус-бар).
- Плавающие контролы рисуются в `y = navigationBarStatusBarHeight + 8` (8 px отступ).
- Высота контролов — **30 px** (`FullscreenControlsComponent`).
- `contentTopInset = controlsSize.height + controlsMargin * 2 = 30 + 8 + 8 = 46`.
- `safeAreaInset.top = navigationBarStatusBarHeight` (статус-бар).
- В `content_safe_area_changed` уходит `top: 46`.

Геометрия: контролы занимают от `S + 8` до `S + 38`, а контент должен начинаться на `S + 8 + 30 + 8 = S + 46`. То есть **46 — это добавка ниже safe area**, а не абсолютная координата. Сумма `S + 46` — ровно низ контролов плюс 8 px зазор.

#### Android

Из `BotWebViewSheet.java`:

- В fullscreen: `reportSafeInsets(insets..., dp(8 + 30 + 8))`.
- `safeAreaInset.top = insets.top` (статус-бар/вырез).
- `contentSafeAreaInset.top = dp(46)`.
- Кнопки: `BotFullscreenButtons` высотой 30 dp, верхняя строка на `insets.top + 8`.

Та же арифметика: `insets.top + 46`.

#### Web K

Из `tweb/src/components/webApp.tsx`:

- `safeAreaInset = {top: 0, ...}` всегда (комментарий в коде: «the window has no notch or system bars of its own… tdesktop answers zeros as well» — это про **safeArea**, не про content: content у tdesktop в fullscreen 40–56).
- `contentSafeAreaInset.top = document.fullscreenElement === body ? 56 : 0` — собственные кнопки Telegram Web поверх страницы.
- Итог в fullscreen: `0 + 56 = 56`.

#### Desktop

Из `tdesktop/Telegram/SourceFiles/ui/chat/attach/attach_bot_webview.cpp`:

- `safeAreaInset = { top: 0, ... }` — нули.
- `contentSafeAreaInset.top` в fullscreen **ненулевой**:

```
shift = st::separatePanelClose.rippleAreaPosition.y()
top   = fullscreen ? shift + st::fullScreenPanelClose.height + shift / 2 : 0
```

Это плавающая кнопка закрытия панели. Ориентир — **40–56 px** (зависит от стиля/DPI), точное значение приходит в `content_safe_area_changed`. В expanded — 0.
Итог в fullscreen Desktop: `0 + 40…56 = 40…56`, **не 0**.

Отсюда важный вывод: **на Desktop fallback 46 — не пустота, а близкое к реальному значение**; глобальный 0 оставил бы контент под кнопкой закрытия.

#### Формула

```
topInset =
  isFullscreen
    ? (safeAreaInset.top + contentSafeAreaInset.top)   // 59+46=105 iOS, 24+46=70 Android, 0+56=56 Web K, 0+40…56=40…56 Desktop, 0+≈59=≈59 Web A
    : 0;                                                // expanded/fullsize: webview уже ниже шапки TG
```

Почему **сумма**, а не `max`:

- `contentSafeAreaInset` — добавка **от низа safe area** (это следует из геометрии клиентов: контролы начинаются на `safe.top + 8`).
- `max(59, 46) = 59` оставит контент под статус-баром и под кнопками (нужно 105).
- `max(24, 46) = 46` на Android оставит контент под статус-баром (нужно 70).
- В expanded оба нуля, поэтому формула даёт 0 — и это правильно.

Почему текущие 56 px неверны (значения `env()` — иллюстрация: TG не гарантирует `env`, это не контракт):

| Платформа | 56 + env(safe-top) | Правильно | Разница |
|---|---|---|---|
| iOS | 56 + 59 = 115 | 59 + 46 = 105 | +10 (лишняя полоса) |
| Android | 56 + 0 = 56 | 24 + 46 = 70 | −14 (контент под кнопками) |
| Web K | 56 + 0 = 56 | 0 + 56 = 56 | 0 |
| Desktop | 56 + 0 = 56 | 0 + 40…56 = 40…56 | +0…16 (лишняя полоса) |

Отсюда и «то мало, то много» в #67.

#### Fallback

Если `contentSafeAreaInset.top == 0`, но fullscreen включён, это, скорее всего, первый кадр до прихода `contentSafeAreaChanged`. Нельзя оставлять 0 — контент окажется под кнопками. Fallback по платформе:

| platform | fallback content top | Почему |
|---|---|---|
| `ios` | 46 | контролы всегда есть, высота известна |
| `android` | 46 | то же |
| `web`, `webk` | 56 | Web K шлёт 56; fallback только на гонку |
| `weba` | 59 | Web A desktop: `3.675 × REM`; root font-size 16 (`index.scss:36`) → **≈59**; `REM` читается из computed style (`mediaDimensions.ts:10`). Точное значение придёт событием |
| `tdesktop` | 46 | плавающая кнопка закрытия 40–56; 46 — середина |
| `macos`, `unknown` | 0 | не выдумываем; macOS не проверен, для unknown нет данных |

**Fallback нельзя применять глобально:** 0 на Desktop оставил бы контент под кнопкой закрытия, а 56 на устройстве без оверлея дал бы пустоту. Поэтому fallback — по платформе, и он только на гонку до прихода события; источник истины — `contentSafeAreaInset`.

**Web A — особый случай:** `3.675 × REM` зависит от корневого font-size; в Web A root 16 (`index.scss:36`), поэтому fallback 59. Если реальный `content_safe_area` придёт другим, используем его, а не константу. Это проверяется живым тестом (AC-73-19).

#### Нижний инсет

`bottom = safeAreaInset.bottom` (в expanded iOS это home indicator, в fullscreen — навбар/жестовая полоса; Android в expanded уже сам добавляет padding, поэтому 0). `contentSafeAreaInset.bottom` сейчас 0 на всех проверенных клиентах, но формула должна быть суммой на будущее.

---

## 3. Варианты UX

### 3.1. Auto-request при открытии

**Как:** в `setupTelegram()` после `ready()`/`expand()` сразу `requestFullscreen()`.

**Плюсы:** на iOS/Android/Desktop пользователь сразу видит один хром; не нужна кнопка; минимум действий.

**Минусы:**

- Web K: браузерный API без жеста → `UNSUPPORTED`, в консоли клиента `console.error` (его пишет клиент, но пользователь увидит ошибку); функция «не работает» на части платформ.
- Мобильный Web A: всегда `UNSUPPORTED`.
- Неожиданно: приложение «прыгает» в режим без явного выбора; пользователь может не понимать, как вернуться.
- Если fullscreen «залипнет» (баг клиента/событий), приложение каждый запуск будет пытаться снова.
- Нет способа отличить «пользователь хочет fullscreen» от «нам так удобнее».

**Вердикт:** не делать.

### 3.2. Явная кнопка-переключатель

**Как:** иконка 44×44 в правом кластере шапки (перед темой). В expanded — «Открыть на весь экран», в fullscreen — «Выйти из полноэкранного режима». Видна только в Telegram и только если `isVersionAtLeast('8.0')` + есть метод.

**Плюсы:**

- Жест гарантирован на Web K; на native не мешает.
- Пользователь сам решает; режим обратим.
- Кнопка выхода всегда под рукой (важно, т. к. плавающие кнопки TG закрывают/сворачивают приложение, а не выходят из fullscreen).
- Легко тестируется (mock + smoke).
- Легко откатить/скрыть при `UNSUPPORTED`.

**Минусы:**

- +1 контрол в и без того плотной шапке (320 px, редактор с «Условием»).
- Нужны иконки `maximize`/`minimize` (Lucide), дизайн-согласование.
- Пользователь может не заметить кнопку.

**Вердикт:** рекомендуется.

### 3.3. Только expanded (статус-кво)

**Плюсы:** нулевой риск, ничего не ломается, «нет ошибок в консоли».
**Минусы:** issue не решён; на телефоне остаются две шапки; нет способа убрать большую шапку TG.
**Вердикт:** не решение задачи, но допустимый fallback для клиентов < 8.0.

### 3.4. Гибрид: auto после явного согласия / localStorage

**Как:** один раз пользователь нажимает «на весь экран», выбор сохраняется, при следующих запусках auto.

**Плюсы:** меньше taps для тех, кто любит fullscreen.

**Минусы:** на Web K сохранённый выбор всё равно не даст auto (нужен свежий жест); появляется состояние, которое надо мигрировать/сбрасывать; если клиент обновился/сломался, auto будет падать. Сложность не оправдана.

**Вердикт:** не делать в v1. Если когда-нибудь — только после стабилизации и с явным сбросом.

### 3.5. Двойная шапка: арифметика

Обозначения:

- `S` — статус-бар (24–59 px, зависит от устройства).
- `H` — ряд шапки Telegram **без** статус-бара (≈56 px на iOS/Android; **оценка**, замер обязателен).
- `T` — наша шапка: 52 px контента + 1 px рамка = **53 px** (в expanded `padding-top = 0`).
- `C` — плавающая полоса fullscreen: **46 px** (iOS/Android), 56 px (Web K).

Высота от верхней кромки экрана до контента:

| Режим | Формула | Пример iOS `S=59` | Пример Android `S=24` |
|---|---|---|---|
| expanded/fullsize | `S + H + T` | 59 + 56 + 53 = **168** | 24 + 56 + 53 = **133** |
| fullscreen, наша шапка остаётся | `S + C + T` | 59 + 46 + 53 = **158** | 24 + 46 + 53 = **123** |
| fullscreen, нашу шапку скрыть | `S + C` | 59 + 46 = **105** | 24 + 46 = **70** |

Выигрыш относительно expanded:

| Вариант | Выигрыш | Пример |
|---|---|---|
| fullscreen + наша шапка | `H − C` | 56 − 46 = **10 px** (не зависит от `S`; при `H=48…64` → 2…18 px; если `H=44` → **−2 px**, fullscreen хуже) |
| fullscreen без нашей шапки | `H + T − C` | 56 + 53 − 46 = **63 px** (54…71 px) |

**150 px недостижимы.** Даже если убрать нашу шапку, верхний хром не может стать меньше `S + C`; максимум экономии на верхе — 63 px. Нижний док к этой арифметике не относится. Формула — для мобильных; на Desktop другая геометрия (отдельное окно, `S=0`, `C=40–56`), и там выигрыш считается отдельно.

Почему полный «уход» от хрома не бесплатен:

- без нашей шапки нет кнопки темы, статуса облака и контекстного заголовка (`Лекция 1`, `К задаче`);
- back в fullscreen есть у Telegram (iOS/Android шлют `backButtonClicked`, если BackButton видим), но название контекста теряется;
- плавающие кнопки TG **не дают** «выйти из fullscreen и остаться в приложении»: Android collapse → `dismiss(true)` (закрыть/свернуть sheet), iOS minimize → `requestMinimize` (в док). Значит, скрывать нашу шапку без отдельной плавающей кнопки выхода нельзя.

**Следствие для решения:** минимальная реализация (шапка остаётся) даёт ≈10 px. Это не «исправление двойной шапки по вертикали», а «режим без большой шапки TG». Если цель — именно 60+ px, нужен отдельный дизайн chrome-less режима с кнопкой выхода и переносом темы/контекста.

### 3.6. Как выходить

| Способ | Что делает | Надёжность |
|---|---|---|
| Наша кнопка (в шапке) | `exitFullscreen()` → `fullscreen_changed false` | основной, всегда виден |
| Плавающая кнопка Telegram «свернуть» (iOS minimize) | уводит приложение в док | не выходит из fullscreen; при возврате режим может сохраниться |
| Плавающая кнопка Telegram «свернуть» (Android collapse) | `dismiss(true)` — закрывает/сворачивает мини-апп | не «выход в expanded» |
| Кнопка «закрыть» / назад в fullscreen | iOS: `cancelPressed` → `backButtonClicked`, если BackButton видим, иначе закрыть; Android: `onBackPressed` / dismiss | навигация по приложению работает, но это не exit fullscreen |
| Esc (Web K) | браузер выходит из fullscreen, клиент шлёт `fullscreen_changed false` | работает на desktop web |
| Системный back (Android) | ? (зависит от клиента) | открытый вопрос, проверить на устройстве |

**Решение:** наша кнопка обязательна; выход через неё не закрывает приложение, не показывает подтверждение и не меняет экран/скролл.

### 3.7. Сводная таблица

| Вариант | Вертикаль | Риск | Жест | Обратимость | Рекомендация |
|---|---|---|---|---|---|
| Auto | +10 px (с шапкой) | высокий (Web K/Web A, UX) | не нужен native, нужен web | плохая | нет |
| Кнопка + шапка остаётся | +10 px | низкий/средний | да | хорошая | **да** |
| Кнопка + шапка скрыта | +63 px | высокий (нет темы/контекста, нужен floating exit) | да | средняя | отдельный дизайн |
| Только expanded | 0 | нет | — | — | fallback старых клиентов |

---

## 4. Технический контракт

### 4.1. Проверка поддержки

```js
const app = window.Telegram?.WebApp;
const supported =
  Boolean(app) &&
  typeof app.isVersionAtLeast === "function" &&
  app.isVersionAtLeast("8.0") &&
  typeof app.requestFullscreen === "function" &&
  typeof app.exitFullscreen === "function";
```

Правила:

- `isVersionAtLeast` может отсутствовать на клиентах < 6.1 → `false`, кнопку не показываем.
- Проверять версию **до** вызова: иначе SDK 8.0.2 пишет `console.error` и кидает.
- `isVersionAtLeast('8.0') === true` не гарантирует успех: мобильный Web A ответит `UNSUPPORTED` → обработать.
- Вне Telegram (`isTelegram() === false`) — кнопку не показываем, ничего не вызываем.

### 4.2. Машина состояний

Состояния (`data-tg-fullscreen` на `<html>`):

| Состояние | Когда | Кнопка | `--jq-top` | `is-tg-fullscreen` |
|---|---|---|---|---|
| `unsupported` | нет TG / версия < 8.0 / нет метода / `UNSUPPORTED` при входе | скрыта | 0 | нет |
| `expanded` | TG, поддержка есть, fullscreen не подтверждён | «Открыть» | 0 | нет |
| `confirming` | на старте `isFullscreen` (hint) есть, но нет подтверждения (content=0), ≤500 мс | disabled, `aria-busy` | 0 | нет (пока) |
| `pending-enter` | отправили `requestFullscreen`, ждём вход, ≤1500 мс | disabled, `aria-busy` | 0 | нет |
| `fullscreen` | вход подтверждён (`fullscreenChanged true` или `content.top > 0`) | «Выйти» | `safe.top + content.top` | да |
| `pending-exit` | отправили `exitFullscreen`, ждём выход, ≤1500 мс | disabled, `aria-busy` | как в fullscreen | да |

`failed` — не состояние, а разовое событие с реакцией по направлению.

Правила переходов:

1. **Старт.** `app.isFullscreen` — только **hint** (может прийти из `initParams`/sessionStorage). Истина:
   - `contentSafeAreaInset.top > 0` → `fullscreen` (на всех проверенных fullscreen-клиентах content > 0: iOS/Android 46, Web K 56, Web A ≈59, Desktop 40–56);
   - hint `true`, content `0` → `confirming` на **500 мс** (значение выбрано, не документировано); за это время ждём `contentSafeAreaChanged`/`fullscreenChanged`; по таймауту → `expanded` (stale hint игнорируем);
   - hint `false`, content `0` → `expanded`;
   - hint `false`, content `> 0` → `fullscreen`.
2. **Клик «Открыть».** Только из `expanded`. Один `requestFullscreen()`, состояние `pending-enter`.
   - `fullscreenChanged true` → `fullscreen`;
   - `fullscreenFailed ALREADY_FULLSCREEN` → `fullscreen` (**направление входа**);
   - `UNSUPPORTED` → `unsupported` (скрыть, тост);
   - таймаут 1500 мс без события → `expanded`.
3. **Клик «Выйти».** Только из `fullscreen`. Один `exitFullscreen()`, состояние `pending-exit`.
   - `fullscreenChanged false` → `expanded`;
   - `fullscreenFailed ALREADY_FULLSCREEN` → `expanded` (**направление выхода**; iOS шлёт этот код, если уже не в fullscreen);
   - `UNSUPPORTED` → остаёмся `fullscreen`, кнопку выхода **не скрываем**, тост; таймаут 1500 мс → `fullscreen`.
4. **Двойной клик.** В `pending-enter`/`pending-exit` повторный клик игнорируется: не более одного запроса на переход. Очереди нет.
5. **Внешнее событие.** `fullscreenChanged` всегда авторитетно: `true` → `fullscreen`, `false` → `expanded`, любой pending сбрасывается.
6. **`fullscreenFailed` без pending.** `ALREADY_FULLSCREEN` → смотрим `app.isFullscreen`: true → `fullscreen`, false → `expanded`. `UNSUPPORTED` → если сейчас `fullscreen`, остаёмся; иначе `unsupported`.
7. **`contentSafeAreaChanged`.** `content.top > 0` → подтверждает `fullscreen` (в т. ч. если вход сделали снаружи: кнопка TG/Desktop). `content.top == 0` **не демотирует** из `fullscreen` (ноль бывает при клавиатуре/перестроении); демотирует только `fullscreenChanged false`.
8. **`activated`.** Если `confirming` — повторно проверить content/событие; если `fullscreen` — пересчитать инсеты. Не менять состояние по одному `isFullscreen` из кеша.
9. **`visibilitychange`/reopen.** Приложение могло быть свёрнуто в fullscreen и открыто в expanded. На `activated` + при следующем `contentSafeAreaChanged` применяем подтверждение; если content 0, остаёмся в текущем состоянии до события/клика. Клик «Выйти» при фактическом expanded даст `ALREADY_FULLSCREEN` → `expanded` (self-heal).

**Ограничение unknown/macOS:** если клиент в fullscreen отдаёт `content.top = 0` (не проверено), `confirming` уйдёт в `expanded`; первый клик «Открыть» даст `ALREADY_FULLSCREEN` и self-heal в `fullscreen`. Это осознанный размен: не показывать ложные 105 px. Q12.

Почему отдельные `pending-enter`/`pending-exit`: у них разные реакции на `ALREADY_FULLSCREEN` и разные таймауты-дефолты. Одно общее `pending` смешало бы «вход не удался» и «выход не удался» и позволило бы повторный клик отправить противоположный запрос.

### 4.3. API модуля `js/telegram.js`

Добавить/экспортировать (имена — предложение, не догма):

| Функция | Возвращает | Поведение |
|---|---|---|
| `isFullscreenSupported()` | `boolean` | §4.1, без побочных эффектов |
| `getFullscreenState()` | `"unsupported" \| "expanded" \| "confirming" \| "pending-enter" \| "fullscreen" \| "pending-exit"` | текущее состояние |
| `requestFullscreen()` | `bool` (принят ли запрос) | guard, `pending-enter`, вызов `app.requestFullscreen()` в try/catch, без `console.*` |
| `exitFullscreen()` | `bool` | только из `fullscreen`, guard, `pending-exit`, вызов |
| `toggleFullscreen()` | `bool` | request/exit по состоянию; в pending/confirming — no-op |
| `setupFullscreenControl({ button, onUnsupported, onChange })` | `() => void` (dispose) | вешает клик, обновляет кнопку по событиям |
| `resolveTopInset({ isFullscreen, platform, safe, content })` | `number` | чистая функция §4.5 — для юнит-тестов |
| `resolveBottomInset({ safe, content })` | `number` | чистая функция |

`setupTelegram({ onBack, onFullscreenUnsupported })` — **единственная точка синхронизации (F1)**:

- идемпотентно ставит `html.is-telegram`, `html.is-tg-fullscreen`/`data-tg-fullscreen` и `--jq-*` (повторный вызов не ломает состояние);
- регистрирует `fullscreenChanged`, `fullscreenFailed`, `activated` (для синхронизации после возврата из фона);
- при `fullscreenChanged` читает `app.isFullscreen` **после** обновления SDK (SDK обновляет состояние до dispatch);
- при `fullscreenFailed` читает `arg?.error`.

### 4.4. События и порядок

| Событие | Аргумент обработчика | Что делаем |
|---|---|---|
| `fullscreenChanged` | нет (читать `app.isFullscreen`) | применить/снять класс, пересчитать инсеты, обновить кнопку |
| `fullscreenFailed` | `{ error }` | по **направлению**: enter + `ALREADY_FULLSCREEN` → `fullscreen`; exit + `ALREADY_FULLSCREEN` → `expanded` (iOS шлёт этот код при выходе, когда уже expanded); `UNSUPPORTED` при enter → `unsupported` + toast; при exit → остаёмся `fullscreen`, кнопку не скрываем |
| `safeAreaChanged` | нет (читать `app.safeAreaInset`) | пересчитать `--jq-top`/`--jq-bottom` |
| `contentSafeAreaChanged` | нет (читать `app.contentSafeAreaInset`) | пересчитать инсеты; `top > 0` подтверждает `fullscreen` (в т. ч. внешний вход) |
| `viewportChanged` | `{ isStateStable }` | пересчитать инсеты; высота — через ResizeObserver/`--topbar-h` |
| `activated` | нет | если `confirming` — повторить подтверждение; если `fullscreen` — пересчитать инсеты; не менять состояние по одному кешу `isFullscreen` |

**Классы и тестовый атрибут — на `document.documentElement`:** `html.is-tg-fullscreen`, `html.dataset.tgFullscreen = state`. `body.is-telegram` остаётся legacy-хуком для совместимости; CSS на него не опирается.

**Ранняя синхронизация: inline удалён; `setupTelegram()` — единственная точка.** F1: `js/app.js` — ES-модуль, его top-level выполняется **до `DOMContentLoaded`**, и `setupTelegram()` (через `setupCloud()`) успевает раньше любого DCL-обработчика. Inline не давал более раннего состояния и не мог знать fullscreen; поэтому:

- **Inline-скрипта синхронизации нет.** Не переносим SDK в head, не регистрируем DCL-обработчик, не дублируем логику.
- `setupTelegram()` **идемпотентно** ставит `html.is-telegram`, `html.is-tg-fullscreen`/`data-tg-fullscreen` и `--jq-*`; повторный вызов/событие не ломает состояние.
- SDK остаётся в конце `<body>`, как в 0.229. Shell AC-13 (тема до CSS) и perf не меняются.
- «Класс на первом кадре» не гарантируется и не требуется (B2/F1): `setupTelegram()` вызывается после первого `render()`, но до DCL; AC-73-10 проверяет состояние **на `setupTelegram`/первом событии**, а не первый кадр.
- Если когда-нибудь понадобится синхронизация до первого кадра — единственный честный путь — отдельный синхронный inline по `location.hash` (`tgWebAppData`/`tgWebAppPlatform`), без SDK; в v1 это **не делаем**.
- `body.is-telegram` остаётся legacy-хуком; CSS опирается на `html.is-telegram`.

**Почему не `setupShell`:** там нет Telegram-логики; `setupTelegram` уже вызывается в top-level bootstrap до DCL. Дублирование не даёт раннего кадра, только второй источник правды.

Порядок при входе:

1. Клиент шлёт `fullscreen_changed`.
2. SDK ставит `isFullscreen = true`, затем вызывает наш обработчик.
3. Мы сразу применяем класс и инсеты; `contentSafeAreaInset` может быть ещё старым (0) → fallback по платформе (46/56) не даёт контенту уехать под кнопки.
4. Приходит `content_safe_area_changed` (46/56/40–56/≈59) → пересчёт; значение может отличаться от fallback на несколько px — это нормально, главное не оставить 0.

### 4.5. Инсеты: контракт

```js
const FULLSCREEN_CONTENT_FALLBACK = {
  ios: 46, android: 46,
  web: 56, webk: 56,       // Web K
  weba: 59,                 // Web A desktop: 3.675 × REM, root 16 → ≈59
  tdesktop: 46,             // плавающая кнопка закрытия 40…56
  // macos, unknown: 0 — не выдумываем, нужен живой замер
};

function resolveTopInset({ isFullscreen, platform, safe, content }) {
  if (!isFullscreen) return 0;
  const safeTop = Math.max(0, Number(safe?.top) || 0);
  const raw = Math.max(0, Number(content?.top) || 0);
  const fallback = FULLSCREEN_CONTENT_FALLBACK[platform] ?? 0;
  return Math.round(safeTop + (raw > 0 ? raw : fallback));
}

function resolveBottomInset({ safe, content }) {
  return Math.round(
    Math.max(0, Number(safe?.bottom) || 0) +
    Math.max(0, Number(content?.bottom) || 0)
  );
}
```

**Важно:** параметр `isFullscreen` в `resolveTopInset` — это **подтверждённое** состояние (`fullscreen`/`pending-exit`), а не сырой `app.isFullscreen`. Иначе `confirming`/stale-кеш даст ложные 105 px.

Ожидаемые значения:

| platform | safe.top | content.top | `--jq-top` |
|---|---|---|---|
| `ios` | 59 (пример) | 46 | **105** |
| `android` | 24 (пример) | 46 | **70** |
| `web` / `webk` | 0 | 56 | **56** |
| `weba` | 0 | ≈59 (3.675 × 16) | **≈59** |
| `tdesktop` | 0 | 40–56 (пример 48) | **40–56** |
| `macos`, `unknown` | ? | ? | **?** — открытый вопрос |
| любой, expanded | 0 | 0 | **0** |

Записывать в `document.documentElement.style`:

- `--jq-top: {n}px`
- `--jq-bottom: {n}px`
- `--jq-left`, `--jq-right` — **P2**, для landscape/вырезов; в v1 не обязательны, но формула та же.

### 4.6. CSS-контракт

Состояние TG вешаем на `<html>`; ставит его `setupTelegram()` (идемпотентно), не inline: `html.is-telegram`, `html.is-tg-fullscreen`, `--jq-*` на `document.documentElement`. `body.is-telegram` можно оставить как legacy-хук, но CSS на него не опирается.

Заменить:

```css
/* удалить */
body.is-telegram.is-tg-fullscreen .topbar {
  padding-top: calc(56px + env(safe-area-inset-top));
}
```

На:

```css
html.is-telegram .topbar {
  padding-top: max(var(--jq-top, 0px), var(--tg-safe-area-inset-top, 0px), env(safe-area-inset-top));
}

html.is-telegram .app {
  padding-bottom: calc(56px + max(var(--jq-bottom, 0px), env(safe-area-inset-bottom)) + 16px);
}

/* не перебить существующий body.no-dock .app { padding-bottom: 0 } */
html.is-telegram body.no-dock .app {
  padding-bottom: 0;
}

html.is-telegram .brand__title {
  display: none;      /* TG уже показывает название бота в шапке/плавающей полосе */
}

html.is-telegram .brand {
  min-width: 44px;    /* знак 24 + зона тапа */
}

html.is-telegram .app-nav {
  padding-bottom: calc(5px + max(var(--jq-bottom, 0px), env(safe-area-inset-bottom)));
}

html.is-telegram .toast-root {
  bottom: calc(24px + max(var(--jq-bottom, 0px), env(safe-area-inset-bottom)));
}

html.is-telegram .update-bar {
  top: calc(8px + max(var(--jq-top, 0px), var(--tg-safe-area-inset-top, 0px), env(safe-area-inset-top)));
}

.topbar__fullscreen[hidden] {
  display: none;
}
```

**Важно:** новое правило `.app` не должно перебить существующее `body.no-dock .app { padding-bottom: 0 }` (экраны без дока). Поэтому селектор `html.is-telegram body.no-dock .app` обязателен и проверяется в AC-73-12E.

Почему `max` с `env` и `--tg-safe-area-inset-top`:

- В обычном браузере/PWA `--jq-top` не задан → работает `env()` (как сейчас).
- В Telegram `--jq-top` уже включает safe area; `max` не даст уйти под вырез, если клиент отдал 0.
- `--tg-safe-area-inset-top` — страховка, если JS ещё не посчитал `--jq-top` (до `setupTelegram`). Это **не** замена сумме: content-инсет отдельно.
- В expanded `--jq-top = 0`, на iOS `env()` тоже 0, потому что webview ниже шапки TG.

`update-bar`:

- Сейчас `top: calc(8px + env(safe-area-inset-top))`; в fullscreen плашка может пересечься с плавающими кнопками TG.
- Делаем `top: calc(8px + max(var(--jq-top, 0px), var(--tg-safe-area-inset-top, 0px), env(safe-area-inset-top)))`.
- **Принятый дефект:** плашка всё равно может накладываться на нашу шапку (она fixed и z-index 80 > topbar 20). Это существующее поведение; не блокирует #73, вынесено в наблюдение.

`toast`:

- Сейчас `bottom: 24px`; в fullscreen на iPhone home indicator перекрывает тост.
- Делаем `bottom: calc(24px + max(var(--jq-bottom, 0px), env(safe-area-inset-bottom)))`.
- **Правило B1:** `--jq-bottom` никогда не должен затирать `env(safe-area-inset-bottom)`. Поэтому в CSS — `max(...)`, а JS **не пишет `0` до первого `safeAreaChanged`**. Если ноль всё же записан старым `applyViewport` — `max()` сохраняет env; если safe bottom неизвестен — переменная не ставится, работает `env()`.
- **Принятый дефект:** тост (z-index 60) накладывается на нижний док (z-index 8) — так было и раньше; не меняем.

#### 4.6.1. `--tg-*` (SDK) против `--jq-*` (наш расчёт)

| Переменная | Кто пишет | Значение | Использование |
|---|---|---|---|
| `--tg-safe-area-inset-top/bottom/left/right` | SDK 8.0.2 на `documentElement` | системный safe area | страховка в `max()`, не единственный источник |
| `--tg-content-safe-area-inset-*` | SDK | зона под UI Telegram внутри webview | **не используем напрямую** в CSS: нужна сумма с safe + fallback по платформе |
| `--tg-viewport-height`, `--tg-viewport-stable-height` | SDK | высоты viewport | не используем в v1 (P2) |
| `--jq-top` | наш JS (`setupTelegram`) | `safe.top + content.top` в fullscreen, `0` в expanded | padding-top шапки |
| `--jq-bottom` | наш JS (`setupTelegram`), **только после `safeAreaChanged`/подтверждённого `safe.bottom`** | `safe.bottom` | док, `.app`, тост; CSS floor — `env()` |

Правила:

- SDK-переменные **не перезаписываем** и не удаляем; они остаются источником для отладки.
- `--jq-*` — производные; при отсутствии JS в браузере не заданы → CSS fallback на `env()`.
- В тестах проверяем, что `--tg-*` не изменились нашими руками (кроме SDK).
- `--jq-left/right` — **P2**, landscape/вырезы; в v1 не обязательны.

Фон шапки закрывает всю инсет-зону (до 105 px) — это ожидаемо: статус-бар и плавающие кнопки Telegram лежат поверх нашего фона, контраст иконок статус-бара задаётся `setHeaderColor` (он уже вызывается в `setupTelegram`). Отдельного «прозрачного» режима не делаем.

Убрать/не использовать:

- `body.is-telegram.is-tg-fullscreen .topbar` — удалить.
- `--jq-*` больше не «мёртвые» — они основной источник TG-инсетов.
- `is-tg-expanded` — можно оставить как есть (не используется), но не строить на нём логику.

### 4.7. Кнопка

Разметка (в `.topbar__right`, перед `.theme-btn`):

```html
<button class="topbar__fullscreen" id="topbar-fullscreen" type="button" hidden
  aria-label="Открыть на весь экран" aria-pressed="false">
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
       focusable="false"><use href="icons/sprite.svg#fullscreen-expand"/></svg>
</button>
```

Правила:

- 44×44 hit-area (`--icon-hit`), иконка 20 px, `stroke-width 1.5`, `currentColor` — как остальные (DESIGN.md §5).
- Иконки: Lucide `maximize` / `minimize` (не рисовать вручную). Добавить в `icons/sprite.svg` как `fullscreen-expand`, `fullscreen-collapse`.
- В expanded: `aria-label="Открыть на весь экран"`, `aria-pressed="false"`, иконка expand.
- В fullscreen: `aria-label="Выйти из полноэкранного режима"`, `aria-pressed="true"`, иконка collapse.
- `hidden` по умолчанию; показывать только при поддержке.
- `hidden` должен реально скрывать: явное `.topbar__fullscreen[hidden] { display: none; }` (иначе `display:inline-flex` перебьёт UA-стиль).
- В `confirming`/`pending-enter`/`pending-exit`: `disabled`, `aria-busy="true"`; через 500/1500 мс снять по состоянию.
- В `.topbar.is-editor` кнопка **остаётся** (редактор — главный сценарий fullscreen); тема/облако уже скрыты.
- **Бренд в TG** (название скрыто) обязан оставаться тач-таргетом ≥44×44: `.brand { min-width: 44px; }` и `min-height: 44px`; иначе остаётся знак 24 px — меньше нормы. Это отдельное CSS-правило и AC-73-21.
- В expanded бренд-ссылка не должна «съедать» место у кнопки: `min-width` только в TG, в браузере — как сейчас.
- Фокус — существующий `:focus-visible`, новых цветов нет.
- Текстовая подпись не нужна; `title` дублирует `aria-label` для мыши.

### 4.7.1. 320 px в редакторе: расчёт и план Б

Бюджет ширины при 320 px (safe left/right = 0, padding шапки 14 + 10 = 24):

| Элемент | Ширина, px | Комментарий |
|---|---|---|
| доступно внутри | **296** | 320 − 24 |
| fullscreen | 44 | `--icon-hit` |
| «Условие» | ≈76 | padding 16 + текст 7×6.2 ≈ 43 + gap 5 + шеврон 8 + запас |
| gap правого кластера | 10 | `.topbar__right { gap: 10px }` |
| back («К задаче») | ≈79 | стрелка 10 + gap 7 + текст 8×6.5 ≈ 52 + padding 10 |
| gap шапки | 10 | `.topbar__inner { gap: 10px }` |
| **итого без title** | **≈219** | 296 − 219 = **≈77 px** на title |
| title «Hello, World!» | flex, min-width 0 | 77 px хватает на «Hello, …»; при длинном title — ellipsis |

Вывод: **при 320 кнопка помещается**, если:
- back-label сжимается (`min-width: 0`, ellipsis, `shortText` для длинных контекстов);
- title имеет `min-width: 0` (уже есть);
- cloud в редакторе скрыт (уже есть);
- fullscreen 44 px, не больше.

**План Б, если живой замер 320 всё же даёт пересечение** (в порядке приоритета):

1. Включить короткую подпись back (`shortText`) для самых длинных контекстов; проверить, что она уже отдаётся `topbar.js`.
2. Уменьшить gap правого кластера с 10 до 8 px (экономия 2 px).
3. Скрыть fullscreen **только** в `.topbar.is-editor` при `max-width: 359.98px` — принятая деградация: в редакторе на узких экранах остаётся нативный fullscreen-жест/внешняя кнопка, зато «Условие» и back не ломаются.
4. **Не** скрывать «Условие», **не** уменьшать тач-таргеты ниже 44 px, **не** переносить кнопку в второй ряд (высота шапки — контракт).

### 4.8. Старые клиенты

- Кнопка скрыта.
- `requestFullscreen`/`exitFullscreen` не вызываются.
- `fullscreenChanged`/`fullscreenFailed` можно регистрировать (SDK `onEvent` есть с 6.1), события не придут.
- `--jq-top = 0`, класс `is-tg-fullscreen` отсутствует.
- Поведение, вёрстка и высоты — как в 0.229.
- 0 `console.error` от нашего кода; предсуществующие `console.warn` (например, `setBottomBarColor` < 7.10) — не ошибки и вне scope.

### 4.9. Высота и скролл

- Наша шапка остаётся `sticky; top: 0`; в fullscreen её высота = `padding-top + 52 + 1`. `ResizeObserver` обновит `--topbar-h`.
- `document.documentElement.scrollHeight`/`scrollWidth`: без горизонтального скролла на 390/320.
- При входе/выходе скролл не сбрасывается: `window.scrollY` до и после — одинаковый (±0); контент может визуально сдвинуться на разницу инсетов, это ожидаемо.
- Не использовать `100vh`; текущий `100dvh`/`--topbar-h` не менять.
- Не подставлять `--tg-viewport-stable-height` в v1 (отдельная задача, если появятся скачки).

### 4.10. Back, свайпы, закрытие

- `BackButton` не трогаем: `setBackButton(state.screen !== "home")` остаётся.
- В fullscreen iOS/Android плавающий back шлёт `backButtonClicked`, если BackButton видим → наш `onBack` работает (подтверждено исходником, проверить на устройстве).
- `disableVerticalSwipes()` остаётся; выход — только кнопкой/плавающими контролами TG.
- `setClosingConfirmation(state.screen === "quiz")` остаётся; выход из fullscreen не вызывает подтверждение, закрытие приложения — вызывает.
- Не вызывать `app.close()` из кнопки fullscreen.

### 4.11. Клавиатура

- В fullscreen Android окно `ADJUST_RESIZE`, нижний padding = высота клавиатуры; iOS — `inputHeight`/`visualViewport`.
- Наш `--jq-top` от клавиатуры не зависит; `--jq-bottom` при открытой клавиатуре Android = 0 (клиент сам сжимает).
- Редактор кода уже использует `--vvh` (`js/task-editor.js`), высота = `vvh − topbar-h`. В fullscreen `topbar-h = S + 46 + 53` (для iOS с S=59 это 158), поэтому:

| Устройство | Экран | `S` (safe top) | Клавиатура | `vvh` | `topbar-h = S+46+53` | Область редактора `vvh − topbar-h` | Вывод |
|---|---|---|---|---|---|---|---|
| iPhone 14/15 | 390×844 | 59 | 300 | ≈544 | **158** | **≈386** | PASS, 10+ строк |
| iPhone SE (1) | 320×568 | 20 | 260 | **≈308** | **119** | **≈189** | PASS: 6–7 строк, внутренний скролл |
| Android 360×800 | 360×800 | 24 | 300 | ≈500 | **123** | **≈377** | PASS |

- PASS: область редактора ≥ **120 px**, внутренний скролл работает, шапка не уезжает, нижняя строка/кнопки доступны после скролла, горизонтального скролла нет.

**M10 — авто-выход при <120 px (точный триггер):**

- Условие: `html.is-tg-fullscreen` + `body.is-code-mode` + фокус внутри `.code-editor` + `visualViewport.height − topbar-h < 120` после `visualViewport.resize`/`focus`.
- **Источник высоты (F6):** читаем `window.visualViewport.height` **напрямую** в момент решения, в `requestAnimationFrame` после того, как `js/task-editor.js` обновил `--vvh` (там же `visualViewport.resize/scroll`). Не читаем `--vvh` из CSS как единственный источник: он может быть на кадр старше. Fallback — `window.innerHeight`; `topbar-h` — `--topbar-h`/`topbar.offsetHeight`.
- Частота: **один раз за сессию редактирования задачи** (от `openTask` до закрытия/смены задачи), debounce 150 мс; после авто-выхода повторно не срабатывает, даже если клавиатура меняет высоту. Повторный вход в fullscreen пользователем разрешён, но авто-выход в этой сессии больше не выполняется.
- Действие: один `exitFullscreen()`, состояние `pending-exit`; черновик сохраняется существующим `flushTaskDraft`/`--vvh`; фокус не сбрасываем программно, а если клиент его снял при смене layout — восстанавливаем `textarea.focus({ preventScroll: true })`; тост не показываем.
- Пример срабатывания: 320×480, клавиатура 260 → `vvh ≈220`, `topbar-h = 119`, область ≈101 < 120 → один авто-выход. На 320×568 (189) и 390×844 (386) — не срабатывает.
- `hidden`/`hideKeyboard()` не используем: в SDK 8.0.2 метода нет; ориентацию не лочим.

### 4.12. Обычный браузер / PWA

- `isTelegram()` false → `setupTelegram` не вызывается (как сейчас), кнопка `hidden`.
- `.is-telegram`/`.is-tg-fullscreen` отсутствуют; `--jq-*` не заданы → CSS fallback на `env()`.
- Браузерный Fullscreen API не используем; PWA-режим не трогаем.
- CSS-эталон 28 состояний (390/320 × dark/light) не должен измениться: кнопка `hidden`, TG-правила не применяются.
- **Но эталон уже красный** (28 расхождений drift 0.228, §1.7). До пересъёма `css:check` не является гейтом; после пересъёма — 0 новых отличий.

### 4.13. Логи и телеметрия

- Никаких `console.log/error/warn` из нового кода.
- Для тестов — `data-tg-fullscreen="unsupported|expanded|confirming|pending-enter|fullscreen|pending-exit"` на `<html>` (не пользовательский текст, допустимо).
- Тост при явном `UNSUPPORTED` после клика: «Полный экран недоступен на этом устройстве» — один раз до reload (жизнь страницы), через существующий `toast()`. Если кнопка была скрыта сразу — тоста нет.
- Никакой сети, аналитики, новых данных.

### 4.14. Тестовая стратегия

| Уровень | Что проверяет | Где |
|---|---|---|
| Юнит (Node, mock `Telegram.WebApp`) | guard версии; отсутствие вызова на 7.10; один запрос; **раздельные** `pending-enter`/`pending-exit`; `ALREADY` по направлению; `confirming`/stale-кеш; двойной exit; reopen; `resolveTopInset` (ios/android/web/webk/weba/tdesktop/expanded); fallback; 0 `console.error` | новый `tests/telegram-fullscreen.test.mjs`, подключить в `scripts.test` |
| **Headless-вёрстка (обязательно, P1)** | форс `html.is-telegram.is-tg-fullscreen` + `--jq-top:105px` на 390/320: bbox шапки, отсутствие h-скролла, тач-таргеты ≥44×44, скрытие `.brand__title`, бренд ≥44×44, отсутствие пересечений правого кластера | smoke/QA, отдельный скрипт без реального TG |
| Smoke | браузер без TG: кнопка hidden, `.is-telegram` нет, регрессий нет, консоль чистая | `npm run smoke` (119 проверок) |
| CSS-эталон | **сначала переснять baseline** (drift 0.228), затем 0 новых отличий | `npm run css:check` после отдельной задачи §1.7 |
| Устройство (iOS/Android) | реальный вход/выход, инсеты, перекрытие кнопок, back, клавиатура, замер выигрыша | ручной чек-лист QA |
| Desktop/Web | Desktop: content top 40–56; Web K/Web A desktop: живой вход/выход/Esc, activation из iframe; Web A mobile: `UNSUPPORTED` | ручной чек-лист QA |

Юнит-мок должен уметь:

- `isVersionAtLeast`, `requestFullscreen`, `exitFullscreen`, `onEvent`, `isFullscreen`, `platform`, `safeAreaInset`, `contentSafeAreaInset`;
- фиксировать исходящие вызовы;
- вызывать сохранённые обработчики `fullscreenChanged`/`fullscreenFailed`;
- подменять `console.error` и проверять, что он не вызван;
- задавать `contentSafeAreaInset.top` 0/46/56/48 и `platform` для fallback-тестов;
- эмулировать `fullscreenFailed` с `ALREADY_FULLSCREEN` в обоих направлениях.

Smoke с реальным TG не нужен: cloud-слой в headless не поднять без моков, а юнит покрывает логику. Headless-вёрстка форсит классы/`--jq-top` без TG — это обязательный P1-тест, а не «если QA захочет». Живой e2e Web K/Web A — отдельный ручной тест (AC-73-19), потому что activation из iframe нельзя честно воспроизвести в headless.

---

## 5. Критерии приёмки

Формат: Given / When / Then. Числа — обязательны. `P1` — блокирует приёмку, `P2` — желательно/отдельно.

### AC-73-01 (P1). Старый клиент: ничего не происходит
**Given** mock `Telegram.WebApp` с `version = 7.10`, `isVersionAtLeast('8.0') === false`, `requestFullscreen` есть (как в SDK-шиме).
**When** приложение стартует и `setupTelegram` выполняется.
**Then** ни одного вызова `requestFullscreen`/`exitFullscreen`; кнопка `#topbar-fullscreen` имеет `hidden`; `--jq-top = 0px`; `html` без `.is-tg-fullscreen`; `console.error` не вызван ни разу; вёрстка шапки = 0.229 (53 px).

### AC-73-02 (P1). Гейт поддержки
**Given** клиент 8.0, `isFullscreen = false`, `platform = ios`.
**When** старт.
**Then** кнопка видима, `44×44 px` (bbox ±0.5), иконка 20 px, `aria-label="Открыть на весь экран"`, `aria-pressed="false"`, стоит в `.topbar__right` перед кнопкой темы; между ними gap ≥ 8 px.

### AC-73-03 (P1). Один запрос на клик
**Given** состояние `expanded`, поддержка есть.
**When** пользователь кликает кнопку.
**Then** ровно один исходящий `web_app_request_fullscreen`; кнопка `disabled` + `aria-busy="true"` не дольше 1500 мс; при двух кликах за 300 мс — не более одного запроса; `console.error` — 0.

### AC-73-04 (P1). Вход: класс и инсеты (iOS)
**Given** `safeAreaInset.top = 59`, `contentSafeAreaInset.top = 46`, `isFullscreen = true`.
**When** приходит `fullscreenChanged`.
**Then** `html.is-tg-fullscreen` есть; `--jq-top = 105px`; вычисленный `padding-top` шапки = 105 px; верх `.topbar__inner` = 105 ± 1 px; первая строка контента ниже низа шапки (158 ± 1 px); `scrollWidth ≤ clientWidth`; кнопка `aria-label="Выйти из полноэкранного режима"`, `aria-pressed="true"`.

### AC-73-05 (P1). Гонка инсетов / fallback
**Given** `fullscreenChanged` пришёл, `isFullscreen = true`, `safe.top = 59`, `content.top = 0` (событие ещё не пришло).
**When** применяется viewport.
**Then** `--jq-top = 105px` (fallback 46, не 59); после `content_safe_area_changed {top:46}` значение остаётся 105; скачок padding между кадрами ≤ 1 px; контент не уезжает под кнопки.

### AC-73-06 (P1). Выход
**Given** fullscreen активен.
**When** пользователь кликает «Выйти».
**Then** ровно один `web_app_exit_fullscreen`; после `fullscreen_changed {is_fullscreen:false}` класс снят, `--jq-top = 0px`, `padding-top` шапки = 0, `window.scrollY` не изменился (±0), экран/маршрут не изменились, приложение не закрылось.

### AC-73-07 (P1). `UNSUPPORTED`
**Given** клиент 8.0, но платформа отвечает `UNSUPPORTED` (например, мобильный Web A).
**When** пользователь кликает и приходит `fullscreen_failed {error:"UNSUPPORTED"}`.
**Then** класс не появился, `--jq-top = 0`, кнопка скрыта до reload (жизнь страницы; `data-tg-fullscreen="unsupported"`), показан один тост, `console.error` — 0, экран/скролл не изменились, повторный запрос невозможен.

### AC-73-08 (P1). `ALREADY_FULLSCREEN` по направлению
**Given A (вход)** fullscreen уже включён клиентом (deep link `mode=fullscreen`), `isFullscreen = true`.
**When** приходит `fullscreen_failed {error:"ALREADY_FULLSCREEN"}` при `pending-enter`.
**Then** состояние `fullscreen`, класс и инсеты применены, кнопка «Выйти», дополнительного `requestFullscreen` нет.

**Given B (выход)** фактическое состояние — expanded, но UI считает `fullscreen` (stale), `app.isFullscreen = false`.
**When** пользователь нажимает «Выйти» и приходит `ALREADY_FULLSCREEN` (iOS шлёт этот код, если уже не в fullscreen).
**Then** состояние `expanded`, класс снят, `--jq-top = 0`, кнопка «Открыть», второго `exitFullscreen` нет, приложение не закрыто.

### AC-73-09 (P1). Нет события: enter и exit
**Given A** нажали «Открыть», `fullscreenChanged` не пришёл.
**When** прошло 1500 мс.
**Then** состояние `expanded`, кнопка активна «Открыть на весь экран», `console.error` — 0, следующий клик снова отправляет один запрос.

**Given B** нажали «Выйти» из fullscreen, событие не пришло.
**When** прошло 1500 мс.
**Then** состояние остаётся `fullscreen`, `--jq-top` не сбрасывается, кнопка снова активна «Выйти из полноэкранного режима», `console.error` — 0; повторный клик снова отправляет один `exitFullscreen`.

### AC-73-10 (P1). Запуск сразу в fullscreen: подтверждение на setupTelegram/первом событии
**Given A** `isFullscreen = true` (stale hint), `content.top = 0`, **фактически expanded**, `safe.top = 0`; `setupTelegram()` выполняется в top-level модуля (до DCL).
**When** состояние применяется.
**Then** `html.is-telegram` есть; `html.is-tg-fullscreen` **нет**; `--jq-top` **не задан**; computed `padding-top = max(0, var(--tg-safe-area-inset-top, 0px), env(safe-area-inset-top)) = 0`; кнопка не показывает «Выйти»; через 500 мс без события — `expanded`, padding 0, кнопка «Открыть»; `console.error` 0. **Требование «класс на первом кадре» снято** (F1/B2): inline удалён, `content` неизвестен до async-ответа.

**Given B** после `setupTelegram()` приходит `contentSafeAreaChanged {top:46}` (или `fullscreenChanged true`).
**When** обработчик применяет состояние.
**Then** `html.is-tg-fullscreen` появляется; `--jq-top = 105px`; ни одного исходящего `requestFullscreen`; кнопка «Выйти»; «кадра с 0» не проверяем — требования нет.

**Given C** фактический fullscreen, но content так и 0 (unknown/macOS).
**When** пользователь нажимает «Открыть».
**Then** `ALREADY_FULLSCREEN` → `fullscreen` (self-heal), без 105 px пустоты до клика.

### AC-73-11 (P2). Инсеты не накапливаются
**Given** fullscreen, `safe = 59`, `content = 46`.
**When** приходит `content_safe_area_changed {top:50}`, затем `{top:0}`, затем `safe_area_changed {top:0}`.
**Then** `--jq-top` последовательно 109 → 105 (fallback, не 59) → 46 (fallback); значение никогда не 151/164; шапка не «растёт» от повторных событий.

### AC-73-12 (P1). Нижний инсет, Desktop и Web A
**Given A** iOS fullscreen, `safe.bottom = 34`, `safe.top = 59`, `content.top = 46`.
**Then** `--jq-bottom = 34`; нижний док `padding-bottom = 39 px`; `.app padding-bottom = 106 px`; `--jq-top = 105`.

**Given B** Desktop fullscreen, `safe = 0`, `content.top = 48` (40–56).
**Then** `--jq-top = 48`; `--jq-bottom = 0`; `.app padding-bottom = 72 px`; **не** 0 и **не** 56+.

**Given C** Desktop fullscreen, `content.top = 0` (гонка первого кадра).
**Then** fallback `tdesktop = 46` → `--jq-top = 46` (не 0), после события 48 — 48.

**Given D** Web A desktop fullscreen, `content.top ≈ 59`.
**Then** `--jq-top ≈ 59` (не 0, не 56, если событие дало 59); fallback `weba = 59` только до события.

**Given E** TG fullscreen, экран без дока (`body.no-dock`), `safe.bottom = 34`.
**Then** `.app` `padding-bottom = 0` (правило `html.is-telegram body.no-dock .app` перебивает общий `--jq-bottom`), нижний док скрыт, тост поднят на 34 px.

### AC-73-13 (P1). Back в fullscreen
**Given** экран лекции, `BackButton` видим, fullscreen включён.
**When** нажимаем плавающий back Telegram (или эмулируем `backButtonClicked`).
**Then** происходит тот же переход, что и по `topbar-back` (на главную), контекст шапки очищается, история не получает лишнюю запись, приложение не закрывается.

### AC-73-14 (P1). 320 px и редактор
**Given** ширина 320 px, экран задачи в режиме кода, fullscreen, кнопка «Условие» видима.
**Then** бюджет §4.7.1 сходится: доступно 296 px; fullscreen 44 + «Условие» ≈76 + gap 10 + back ≈79 + gap 10 = ≈219; title получает ≈77 px и обрезается ellipsis; `topbar-condition` видима/кликабельна; bbox правого кластера и back не пересекаются; `scrollWidth ≤ 320`; fullscreen 44×44; бренд ≥44×44.

**План Б** (если замер даёт пересечение): shortText для back → gap 8 → скрыть fullscreen **только** в `.topbar.is-editor` при ≤359.98 px; «Условие» и тач-таргеты не трогать (§4.7.1).

### AC-73-15 (P1). Браузер без изменений + пререквизит эталона
**Given** обычный браузер, без `initData`.
**Then** `#topbar-fullscreen` hidden; `html.is-telegram` отсутствует; `--jq-top` не задан; `.brand__title` видим; шапка 53 px на 390/320; `npm run smoke` — 119/119 существующих + новые проверки, 0 FAIL; `npm test` — 865+новые/0.

**Пререквизит:** `design/baseline/css.json` переснят отдельной задачей (§1.7). После этого `npm run css:check` — **0 НОВЫХ отличий** на 28 состояниях. До пересъёма AC-73-15 не закрывается, даже если дифф «тот же самый».

### AC-73-16 (P1, устройство). Реальное перекрытие, тап, клавиатура
**Given** iPhone 390×844 и Android 360×800, fullscreen; затем редактор кода с клавиатурой 300 px.
**Then** верх `.topbar__inner` не перекрыт плавающими кнопками TG (визуально и `document.elementFromPoint` в центрах кнопок темы/облака/fullscreen возвращает саму кнопку); все три кнопки нажимаются; выход возвращает expanded; 0 ошибок; область редактора `vvh − topbar-h` = **≈386 px** (390, topbar 158), **≈377 px** (360, topbar 123), внутренний скролл, нижняя строка доступна, h-скролла нет.

**Given** iPhone SE 320×568, клавиатура 260 px.
**Then** область редактора **≈189 px** (308 − 119) ≥ 120; авто-выход **не** срабатывает. На 320×480 + клавиатура 260 (≈101 px) — срабатывает один раз (AC-73-24).

### AC-73-17 (P2). Замер выигрыша
**Given** один и тот же экран (главная, 390 px), expanded и fullscreen.
**When** замеряем `viewportStableHeight − topbar.offsetHeight − dock.offsetHeight`.
**Then** фиксируем число в отчёте. Ожидание при нашей шапке: **−2…18 px** (типично ≈10; при короткой шапке TG возможен ноль или минус). Если замер ≥ 32 px — гипотеза §3.5 неверна, пересмотреть решение. Если владелец готов принять только ≥32 px — эта реализация цель не закрывает (Q1/§8.3).

### AC-73-18 (P1). Двойной exit, reload и повторное открытие
**Given A** fullscreen, пользователь дважды быстро нажимает «Выйти» (интервал 100 мс).
**When** приходит `fullscreenChanged false`.
**Then** ровно один `web_app_exit_fullscreen`; второй клик проигнорирован; состояние `expanded`; обратного `requestFullscreen` нет; `--jq-top = 0`; 0 ошибок.

**Given B** вошли в fullscreen, сделали reload.
**Then** `padding-top = 105`, высота шапки 158 — это норма (105 + 52 + 1), а не «двойной инсет»; двойным был бы 210. Состояние подтверждено content/событием; если `isFullscreen` stale — 500 мс → expanded, без 105 px пустоты.

**Given C** закрыли приложение в fullscreen и открыли снова.
**Then** если клиент реально expanded, `html.is-tg-fullscreen` нет и `--jq-top = 0` в течение 500 мс; если клиент реально fullscreen, класс и 105 px появляются по content/событию; первый клик в любом случае не оставляет UI в противоположном состоянии (ALREADY self-heal).

### AC-73-19 (P1). Web K / Web A — живой тест
**Given** Web K desktop (`web`/`webk`), Web A desktop (`weba`), Web A mobile, браузер с поддержкой Fullscreen API.
**When** пользователь кликает «Открыть» внутри iframe.
**Then** Web K desktop: **оба исхода допустимы** — либо вход происходит (`content.top = 56`, `--jq-top = 56`, Esc выходит и синхронизирует состояние), либо браузер/iframe отказывает → `UNSUPPORTED` → кнопка скрыта + один тост. Оба фиксируются в отчёте; 0 ошибок нашего кода.

Web A desktop: либо вход происходит (`content.top ≈ 59` при root 16, `--jq-top` равен ему), либо браузер отказывает → `UNSUPPORTED` → кнопка скрыта + один тост; **оба исхода допустимы**, но зафиксированы в отчёте. Если activation из iframe не передаётся, это ограничение клиента, не наш баг; auto-request всё равно запрещён.

Web A mobile: всегда `UNSUPPORTED`, кнопка скрыта, тост один, 0 ошибок.

### AC-73-20 (P1). Двойная шапка: дубль названия убран, бренд остаётся тач-таргетом
**Given** Telegram, expanded и fullscreen.
**Then** `.brand__title` скрыт (`display:none`), знак видим **24 px и на 320, и на 390** (media `max-width: 479.98px` — 390 входит в диапазон; 28 px только на ≥480), ссылка `.brand` имеет bbox ≥44×44 (min-width/min-height), `aria-label` остаётся «Java Time — на главную»; высота шапки не изменилась (53 px); в браузере название видно, ширина бренда — как раньше.

### AC-73-21 (P1). Обязательный headless-тест вёрстки (включая редактор)
**Given A** 390×844 и 320×568, dark/light, принудительно `html.is-telegram.is-tg-fullscreen` + `--jq-top:105px`; кнопка показана (`hidden=false`).
**Then** bbox `.topbar__inner` top = 105 ± 1; высота шапки = 158 ± 1; `scrollWidth ≤ clientWidth`; `#topbar-fullscreen` bbox ≥44×44 и не пересекается с `.theme-btn`/`.cloud-badge`/back; `.brand` bbox ≥44×44; `.brand__logo` **24×24 на 320 и 390**; `.brand__title` `display:none`; первая строка контента ниже 158.

**Given B (is-editor + «Условие»)** дополнительно `body.is-code-mode`, `.topbar.is-editor`, `#topbar-condition` visible, тот же 320/390.
**Then** `#topbar-condition` bbox ≥44 px по высоте и кликабельна; `#topbar-fullscreen` и `#topbar-condition` не пересекаются (bbox); back-label обрезан ellipsis и не заходит на правый кластер; `scrollWidth ≤ clientWidth`; тест **обязателен** в smoke/QA-наборе.

### AC-73-22 (P1). Квиз и конспект
**Given** экран квиза (closing confirmation включён) и экран конспекта (sticky readline), fullscreen, 390/320.
**Then** в квизе: шапка/таймер/сегменты не обрезаны, `setClosingConfirmation(true)` сохраняется, выход из fullscreen не закрывает квиз, закрытие приложения по-прежнему спрашивает подтверждение; h-скролла нет. В конспекте: sticky readline стоит под шапкой (`top = --topbar-h`), не перекрывает заголовок, полоса чтения 2 px видна, h-скролла нет.

### AC-73-23 (P1). Низ на старом клиенте = 0.229, тост — намеренно выше
**Given** Telegram < 8.0 (или клиент, не приславший `safeAreaChanged`); `--jq-bottom` либо **не задан**, либо `0px`.
**When** считается `padding-bottom` дока/`.app`/тоста.
**Then**
- `.app` и нижний док **ровно как в 0.229**: `.app = calc(56px + env(...) + 16px)`, док `= 5px + env(...)`; на iOS env 34 — 106/39, на Android env 0 — 72/5. `max(var(--jq-bottom,0px), env(...))` не даёт затереть env.
- **Тост — осознанно не 0.229:** `bottom = calc(24px + max(var(--jq-bottom, 0px), env(...)))`; на iOS env 34 — **58 px**, на Android env 0 — **24 px**. Это новое поведение (тост над home indicator), а не регрессия; отдельное ожидание в AC.
- `console.error` 0.

### AC-73-24 (P1). Авто-выход из fullscreen при <120 px (M10)
**Given** 320×480, fullscreen, `.is-code-mode`, фокус в `.code-editor`, клавиатура 260 px → `vvh ≈220`, `topbar-h = 119`, область ≈101 px < 120.
**When** приходит `visualViewport.resize` (debounce 150 мс).
**Then** высота считается по `window.visualViewport.height` в rAF после обновления `--vvh` (не по stale CSS-переменной); ровно один `web_app_exit_fullscreen`; состояние `pending-exit` → `expanded`; текст черновика не изменился; фокус остаётся в редакторе (при снятии — `focus({preventScroll:true})`); тоста нет; повторного авто-выхода в этой сессии редактирования нет.

**Given** 320×568 (область ≈189) или 390×844 (≈386).
**Then** авто-выход **не** срабатывает.

---

## 6. Риски

| # | Severity | Риск | Почему | Что делать |
|---|---|---|---|---|
| R1 | **high** | Владелец не примет ≈10 px (2–18), хотя 150 px — стоимость хрома, не требование | Арифметика §3.5; Q1 | Замерить (AC-73-17) до релиза; честно написать; если не принимает — дизайн chrome-less, не код |
| R2 | **high** | Неверная формула инсетов: контент под кнопками или пустая полоса | `max` вместо суммы; 56 px; `env()` | Формула §4.5 + fallback по платформе + AC-73-04/05/11 |
| R3 | **high** | Старые клиенты: `console.error` + throw | SDK 8.0.2 `requestFullscreen` | Guard `isVersionAtLeast('8.0')` + `typeof` + AC-73-01 |
| R4 | **high** | Web K: auto-request падает, функция «не работает» | Браузерный Fullscreen API требует жест | Только кнопка; auto не делать |
| R5 | **high** | Нет выхода из fullscreen, если шапку скрыть | TG-кнопки закрывают/сворачивают приложение, не выходят | Шапку не скрывать в v1; кнопка выхода всегда видна |
| R6 | **medium** | `isFullscreen` в sessionStorage устарел после reload/повторного открытия | SDK пишет `isFullscreen` в sessionStorage (`telegram-web-app.js:344,442`) | Подтверждение через content/событие/500 мс реализовано; остаётся живой reopen (AC-73-18C) |
| R7 | **medium** | `contentSafeAreaInset` на реальном устройстве включает safe area (не сумма) | В исходниках master — добавка; версия клиента владельца может отличаться | AC-73-04/16: замерить; при расхождении — новая формула, не «подгонять на глаз» |
| R8 | **medium** | BackButton/плавающий back ведёт себя иначе на устройстве | Исходники master, не устройство | AC-73-13 на iPhone/Android |
| R9 | **medium** | Клавиатура в fullscreen ломает высоту редактора | `ADJUST_RESIZE`/`visualViewport`, `--vvh` | AC-73-16; проверить `is-code-mode` |
| R10 | **medium** | Кнопка не влезает в 320 / конфликтует с «Условием» | Правый кластер уже плотный | AC-73-14/21B; план Б §4.7.1: shortText → gap 8 → скрыть fullscreen только в `.is-editor` ≤359.98; «Условие» не трогать |
| R11 | **medium** | Двойная шапка остаётся в expanded; дубль названия убран, но две полосы | Мы не скрываем нашу шапку | Принять как решение; chrome-less — отдельный дизайн |
| R12 | **medium** | Desktop: баги клиента (multi-monitor, меню окна) | tdesktop #30963/#30950 | Не чинить у себя; задокументировать; не блокирует |
| R13 | **low** | Скролл «прыгает» при входе/выходе | Меняется высота шапки | AC-73-06: scrollY ±0; визуальный сдвиг допустим |
| R14 | **low** | Плашка обновления накладывается на нашу шапку | `update-bar` fixed, z-index 80 | `top` теперь через `--jq-top` (не пересекает кнопки TG); наложение на шапку — **принятый дефект**, не блокирует |
| R15 | **low** | Web A: mobile всегда `UNSUPPORTED`, desktop может отказать браузер | `getIsWebAppsFullscreenSupported = !isMobile` + browser API | Скрыть после `UNSUPPORTED`, один тост; desktop — оба исхода в AC-73-19; без ошибок в консоль |
| R16 | **low** | `isTelegram()` требует `initData`; при запуске с клавиатуры/inline TG-настройка не выполняется | `js/telegram.js:16-19`, `cloud-setup.js:44` | Вне scope; зафиксировать как известное ограничение |
| R17 | **low** | Иконки `maximize/minimize` отсутствуют в спрайте | В `icons/sprite.svg` нет | Добавить Lucide-иконки; дизайн-согласование |
| R18 | **low** | Смысл кнопки путается с «режимом кода» (в 0.207 убрали `.edhead__full`) | История редактора | Название «На весь экран» / «Выйти из полноэкранного режима»; не «fullscreen» в UI |
| R19 | **high** | CSS-эталон уже красный (28 расхождений drift 0.228) | `css:check` на 0.229: home `.block-row` отсутствует, высоты +37.5/51.3; progress +68.2 | **Пререквизит:** переснять baseline отдельной задачей с ревью диффа; AC — 0 НОВЫХ отличий (§1.7) |
| R20 | **medium** | Desktop `content_safe_area.top` ненулевой (40–56), не 0 | `attach_bot_webview.cpp`: shift + fullScreenPanelClose.height + shift/2 | Fallback `tdesktop=46`; AC-73-12B/C; не применять 0 |
| R21 | **medium** | Web A desktop использует браузерный Fullscreen API; activation из iframe не доказан | `useFullscreen.ts`: «browser refuses without a recent user gesture» | Живой тест AC-73-19; допустимы оба исхода; auto запрещён |
| R22 | **medium** | Авто-выход <120 px срабатывает повторно / теряет фокус/черновик | M10, узкие экраны | Один раз за сессию редактирования, debounce 150 мс, фокус не сбрасывать, AC-73-24 |

---

## 7. Открытые вопросы

| # | Вопрос | Адресат | Почему важно | Блокер? |
|---|---|---|---|---|
| Q1 | Принимаем ли **≈10 px (2–18)** как результат fullscreen? 150 px — это стоимость двойного хрома, а не требование | владелец | Если не принимаем — эта реализация не подходит, нужен дизайн chrome-less (≈63 px) или отказ (§3.5/§8.3) | **нет** для research; **да** для старта кода |
| Q2 | Лог устройства: модель/ОС, версия TG, `platform`, `version`, `isFullscreen`, `safeAreaInset`, `contentSafeAreaInset`, `viewportStableHeight` в expanded и fullscreen, до/после входа, iOS + Android + Desktop | владелец | Без этого нельзя закрыть AC-73-12/16/17 и проверить сумму инсетов | **да**, до релиза |
| Q3 | Оставляем нашу шапку в fullscreen (≈10 px) или хотим chrome-less (≈63 px, отдельный дизайн)? | владелец + дизайнер | Меняет UX и объём | **да**, для §8.3 |
| Q4 | Скрывать только текст бренда в TG или весь бренд-ряд? | дизайнер | Дубль названия; высота не меняется | нет |
| Q5 | Иконки `maximize/minimize` из Lucide, 20 px, 44×44 — ок? | дизайнер | Новые иконки в спрайте | нет |
| Q6 | Нужен ли тост при `UNSUPPORTED` после клика? | владелец/дизайнер | Иначе кнопка исчезает молча | нет |
| Q7 | Показывать кнопку на Desktop (там есть нативная fullscreen-кнопка) или скрыть? | владелец | Дублирование контролов | нет |
| Q8 | Поддерживаем ли мобильный Web A? | владелец | Там всегда `UNSUPPORTED`; можно не тратить время | нет |
| Q9 | Нужен ли fullscreen в квизе (с closing confirmation)? | владелец | Влияет на риск закрытия посреди квиза | нет |
| Q10 | Как ведёт себя системный back Android в fullscreen? | QA/устройство | Может закрыть приложение вместо выхода | нет (проверить) |
| Q11 | Есть ли у владельца отчёт «iOS 12.9 не шлёт ни одного события»? | владелец/QA | Источник третьеличный, первичного подтверждения нет; влияет на таймаут | нет |
| Q12 | macOS native: поддерживает ли fullscreen? | QA | Не проверено | нет |

---

## 8. Рекомендация

### 8.1. Делать (следующая версия; на момент исследования — 0.230 после 0.229)

1. **Кнопка-переключатель** в правом кластере шапки, 44×44, только в Telegram, только при `isVersionAtLeast('8.0')` + наличии методов. Без auto-request. Без localStorage.
2. **Вход/выход** через `requestFullscreen()`/`exitFullscreen()`, раздельные `pending-enter`/`pending-exit` (по 1500 мс), `confirming` 500 мс, `ALREADY_FULLSCREEN` по направлению (enter → fullscreen, exit → expanded), `UNSUPPORTED` при входе → скрыть + тост, при выходе → остаться fullscreen.
3. **Инсеты:** `--jq-top = safe.top + (isFullscreen ? (content.top || platformFallback) : 0)`, `--jq-bottom = safe.bottom + content.bottom`. Удалить 56 px. CSS: `max(var(--jq-top), var(--tg-safe-area-inset-top, 0px), env(...))`; док/`.app`/тост — `max(var(--jq-bottom, 0px), env(...))`; update-bar — `--jq-top` (принятый дефект наложения на шапку).
4. **Fallback по платформе:** 46 `ios`/`android`/`tdesktop`, 56 `web`/`webk`, 59 `weba` (Web A: 3.675 × 16, `index.scss:36`/`mediaDimensions.ts:10`), 0 `macos`/`unknown`. Не глобальные 46/0.
5. **Наша шапка в fullscreen остаётся**; в Telegram скрываем только `.brand__title` (дубль названия), знак/ссылка остаются ≥44×44, высота 53 px.
6. **Старые клиенты:** поведение 0.229, 0 ошибок, кнопки нет.
7. **Тесты:** юнит на инсеты/guard/направления/confirming; **обязательный** headless-тест форс-состояния 390/320 (AC-73-21); smoke 119/119 существующих + новые, 0 FAIL; css:check — **0 НОВЫХ** отличий после пересъёма baseline; ручной чек-лист iOS/Android/Desktop/Web; AC-73-17 (замер) в отчёт.
8. **Пререквизит:** отдельная задача пересъёма `design/baseline/css.json` с ревью диффа (28 расхождений drift 0.228), иначе `css:check` красный и не является гейтом.
9. **Документы:** обновить `DESIGN.md` (новый контрол, скрытие названия в TG), `docs/FEATURES.md`, `CONTEXT.md`, `ROADMAP.md` (#73), версия 0.230 через `tools/bump.mjs`.

### 8.2. Не делать

- Auto-request на загрузке/первом тапе.
- Скрывать нашу шапку в fullscreen в этой итерации.
- `56px` как универсальную константу; `max(safe, content)`; `env()` как основной источник TG-инсетов.
- Вызывать браузерный Fullscreen API из нашего кода (на Web K/Web A это делает клиент); PWA-fullscreen не трогаем.
- Хранить режим в localStorage и восстанавливать.
- Локать ориентацию, вызывать `hideKeyboard`, передавать `blur`.
- Менять Telegram-шапку/название бота, пытаться скрыть плавающие кнопки TG.
- Доверять `isFullscreen` без событий/после reload (проверить, не строить вслепую).
- Обещать «−150 px» в отчёте/релиз-ноутах.
- Трогать home/док/навигацию вне перечисленных правил.

### 8.3. Решение по двойной шапке

**Принимаем:** в expanded остаются две функциональные полосы (TG + наша). Это не баг вёрстки, а платформенное ограничение: TG-шапку убрать нельзя, наша несёт тему, облако и контекст. Убираем только **текстовый дубль** названия.

**Fullscreen считаем режимом «убрать большую шапку TG», а не «вернуть 150 px».** Если владелец хочет реальный выигрыш 60+ px, это отдельное решение:
- **Вариант B (chrome-less fullscreen):** в fullscreen скрыть нашу шапку, оставить плавающую кнопку выхода, перенести тему в контент/настройки, контекст — на заголовки экранов. Даёт ≈63 px, но это дизайн-задача с потерей привычных контролов.
- **Вариант C:** не делать fullscreen, оставить expanded; закрыть #73 как «не даёт эффекта, отказ».
- **Вариант A (рекомендуемый сейчас):** кнопка + наша шапка; ≈10 px; минимум риска; можно откатить.

**Рекомендация:** A. Перед реализацией владелец подтверждает Q1/Q3. Если владелец не принимает ≈10 px (2–18) — останавливаемся и идём в дизайн B, а не в код A. 150 px — не цель и не достижима.

---

## 9. Границы

### 9.1. Входит в реализацию

- `js/telegram.js`: guard, `request/exit/toggle`, состояния, `resolveTopInset`/`resolveBottomInset`, обработчики `fullscreenChanged`/`fullscreenFailed`/`activated`, обновление кнопки.
- `index.html`: только кнопка `#topbar-fullscreen` в `.topbar__right` (hidden) и `.topbar__fullscreen[hidden]{display:none}`. SDK остаётся в конце `<body>`; inline-синхронизации нет.
- `css/styles.css`: TG-селекторы на `html.is-telegram`, `padding-top` через `--jq-top`, док/`.app`/тост через `max(--jq-bottom, env)`, update-bar через `--jq-top`, стиль кнопки 44×44, `.brand` ≥44×44, скрытие `.brand__title` в TG, удаление 56 px.
- `icons/sprite.svg`: `fullscreen-expand`, `fullscreen-collapse`.
- `js/task-editor.js` — источник `--vvh`/`visualViewport` для M10; `js/screens/practice.js` — `flushTaskDraft`/фокус при авто-выходе; `js/telegram.js` — `exitFullscreen`.
- `tests/telegram-fullscreen.test.mjs` + обязательный headless-тест вёрстки (smoke/QA) + подключение в `scripts.test`.
- `DESIGN.md`, `docs/FEATURES.md`, `CONTEXT.md`, `ROADMAP.md`, версия/`sw.js` (через bump).
- **Отдельная задача-пререквизит:** переснять `design/baseline/css.json` (drift 0.228) с ревью диффа. В #73 не входит, но без неё QA-гейт невалиден.
- Тост `UNSUPPORTED` (если Q6 = да).

### 9.2. Отдельно (не в этой задаче)

- **Дизайн/шапка:** chrome-less fullscreen (скрыть нашу шапку), плавающая кнопка выхода, перенос темы/контекста, изменение высоты шапки, авто-скрытие при скролле (`is-compact`), редизайн дока.
- **#67 глубже:** матрица устройств, landscape/left-right инсеты, `contentSafeAreaInset` на всех клиентах, `--tg-viewport-stable-height`.
- **Telegram-специфика:** ориентация, `hideKeyboard`, `blur`, SettingsButton, кастомная шапка TG.
- **Web/PWA:** браузерный Fullscreen API, standalone PWA.
- **Известный долг:** `isTelegram()` и пустой `initData` (keyboard/inline), `sessionStorage`-кеш `isFullscreen`, `update-bar` в fullscreen.
- **Desktop-баги клиента:** multi-monitor, меню окна — не наши.

### 9.3. Файлы и зависимости

| Файл | Изменение | Риск |
|---|---|---|
| `js/telegram.js` | основная логика | средний |
| `js/cloud-setup.js` / `js/app.js` | проброс колбэка/ранняя синхронизация | низкий |
| `index.html` | кнопка | низкий |
| `css/styles.css` | 4–5 правил | средний (эталон) |
| `icons/sprite.svg` | 2 иконки | низкий |
| `tests/*` + `package.json` | новый тест и его подключение в `scripts.test` (цепочка перечисляет файлы вручную) | низкий |
| документация/версия | bump | низкий |

**Порядок:** `tools/bump.mjs 0.230` обновляет `?v=`, `sw.js` CACHE, футер; вручную версии не править.

### 9.4. Релиз

- После зелёного `npm test`, `npm run smoke` и **после пересъёма baseline** — `npm run css:check` с 0 новыми отличиями.
- Post-deploy smoke — 119 существующих проверок + новые (форс-вёрстка, кнопка hidden), 0 FAIL.
- Устройство — отдельно; без устройства фичу не объявлять «работает на телефоне».

---

## 10. Что передать скептику

### 10.1. Утверждения и уровень доказанности

| # | Утверждение | Уровень | Где проверить |
|---|---|---|---|
| 1 | Fullscreen — Bot API 8.0, методы/поля/события/ошибки | **Ф** | core.telegram.org/bots/webapps, changelog, MTProto |
| 2 | iOS/Android поддерживают, контролы 30 px, content top 46, safe top = статус | **И** (master) | WebAppController.swift, FullscreenControlsComponent.swift, BotWebViewSheet.java |
| 3 | `contentSafeAreaInset` — добавка к safe, а не абсолют | **И** + геометрия | см. §2.5 |
| 4 | Текущие 56 px и `max()` неверны | **О** (расчёт) | §2.5, §1.5 |
| 5 | Web K требует жест (браузерный API) | **И** | tweb webApp.tsx |
| 6 | Мобильный Web A — всегда `UNSUPPORTED`; **desktop Web A использует браузерный Fullscreen API**, activation из iframe не доказан | **И** + **?** | telegram-tt useAppLayout.ts, useFullscreen.ts |
| 7 | С нашей шапкой fullscreen даёт ≈10 px; без неё ≈63 px; 150 невозможно | **О** (оценка, H≈56) | §3.5; замер AC-73-17 |
| 8 | Плавающие кнопки TG не выходят в expanded | **И** | Android collapse → dismiss; iOS minimize |
| 9 | Старые клиенты дают `console.error` при вызове | **И** | vendor 8.0.2 |
| 10 | `isFullscreen` кешируется в sessionStorage и может устареть | **И** | vendor `:344,442`; проверить AC-73-18 |
| 11 | iOS/Android back в fullscreen шлёт `backButtonClicked` | **И** | WebAppController cancelPressed; Android setBack |
| 12 | Desktop `safe = 0`, `content.top = 40–56` в fullscreen (не 0) | **И** | tdesktop `attach_bot_webview.cpp`; проверить живым логом |

### 10.2. Куда бить (конкретные атаки)

1. **Сумма vs max.** Найди клиент/версию, где `contentSafeAreaInset.top` уже включает safe area. Если найдёшь — формула §4.5 даст лишний отступ; нужен другой контракт. Проверь на живом iPhone/Android, не в эмуляции.
2. **Версии.** Исходники — master 08.12.2026; у владельца может быть старее/новее. Проверь `Telegram.WebApp.version` и фактические значения инсетов.
3. **Жест.** Найди, где auto-request всё-таки проходит (Web K? PWA?) и где кнопка не нужна. Если auto безопасен на всех целевых платформах — решение «только кнопка» можно упростить.
4. **Выход.** Проверь, действительно ли iOS minimize/Android collapse не оставляют пользователя в fullscreen. Если оставляют — скрытие шапки становится ещё опаснее (R5).
5. **Back.** Проверь плавающий back в fullscreen на iOS/Android: ведёт себя как BackButton или закрывает приложение? Если закрывает — наша кнопка выхода/навигация обязательна.
6. **Старый клиент.** Воспроизведи вызов без guard: появится ли `console.error` и `throw`; не ломает ли это `setupCloud`.
6a. **CSS-эталон.** Проверь, что 28 расхождений — действительно drift 0.228 (`.block-row`/высоты), а не маскировка регрессии #73; без пересъёма baseline AC-73-15 не закрывается.
7. **Reload.** Войди в fullscreen, сделай reload, закрой/открой мини-апп. Проверь `isFullscreen` и `padding-top`: не 210 ли из-за sessionStorage (158 — нормальная высота шапки 105+52+1).
8. **320/редактор.** С кнопкой в шапке проверь «Условие» + back-label: не выдавливает ли кнопка условие.
9. **Клавиатура.** Открой редактор в fullscreen, вызови клавиатуру: не уезжает ли шапка, не пропадает ли нижняя строка, нет ли горизонтального скролла.
10. **Desktop.** Проверь, что `content.top` 40–56 применяется (не 0) и fallback 46 не даёт пустоты; проверь multi-monitor баг.
10a. **Web A.** Проверь, передаётся ли activation из iframe: вход/выход/Esc на desktop; если `UNSUPPORTED` — это допустимый исход, но должен быть в отчёте.
11. **Тесты.** Юнит-мок не должен «подыгрывать»: проверь, что тест падает, если убрать guard/сумму/fallback. Иначе это театр.
12. **Ожидания.** Главное: 150 px — стоимость хрома, не требование. Вопрос: принимает ли владелец ≈10 px (2–18). Если нет — это blocker постановки, а не кода; зафиксируй до реализации.

### 10.3. Вопросы, на которые нужен ответ до кода

- Q1 (принимаем ли ≈10 px) / Q3 (шапка vs chrome-less) — иначе можно сделать технически правильную, но ненужную фичу.
- Q2 (реальные версии/инсеты) — иначе формула не проверена.
- Есть ли доступ к iPhone + Android для приёмки? Если нет — фичу нельзя объявлять «работает на устройстве».

---

## 11. Источники

| # | Источник | Что взято | Тип |
|---|---|---|---|
| 1 | [Telegram Mini Apps](https://core.telegram.org/bots/webapps) | Bot API 8.0, методы, поля, события, SafeAreaInset/ContentSafeAreaInset, коды ошибок | Ф |
| 2 | [Bot API changelog, 17.11.2024](https://core.telegram.org/bots/api-changelog#november-17-2024) | дата и состав 8.0 | Ф |
| 3 | [Mini Apps on Telegram (MTProto)](https://core.telegram.org/api/bots/webapps) | `fullscreen_changed` (blur), `fullscreen_failed`, `fullscreen`/`fullsize` флаги запуска | Ф |
| 4 | [Mini Apps 2.0 blog](https://telegram.org/blog/fullscreen-miniapps-and-more) | анонс fullscreen, portrait/landscape | Ф |
| 5 | [iOS WebAppController.swift](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/WebUI/Sources/WebAppController.swift) | request/exit, `setIsFullscreen`, content top 46, safe top, back/minimize | И |
| 6 | [iOS FullscreenControlsComponent.swift](https://github.com/TelegramMessenger/Telegram-iOS/blob/master/submodules/WebUI/Sources/FullscreenControlsComponent.swift) | высота контролов 30 px | И |
| 7 | [Android BotWebViewContainer.java](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/ui/web/BotWebViewContainer.java) | обработка request/exit, события | И |
| 8 | [Android BotWebViewSheet.java](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/ui/bots/BotWebViewSheet.java) | content top 46 dp, safe top, collapse → dismiss | И |
| 9 | [Android BotFullscreenButtons.java](https://github.com/DrKLO/Telegram/blob/master/TMessagesProj/src/main/java/org/telegram/messenger/BotFullscreenButtons.java) | контролы 30 dp, back/close/collapse/menu | И |
| 10 | [Web K webApp.tsx](https://github.com/morethanwords/tweb/blob/master/src/components/webApp.tsx) | `body.requestFullscreen`, UNSUPPORTED, content top 56, safe 0 | И |
| 11 | [Web A useAppLayout.ts](https://github.com/Ajaxy/telegram-tt/blob/master/src/hooks/useAppLayout.ts) | `getIsWebAppsFullscreenSupported = !isMobile` | И |
| 12 | [Web A WebAppTab.tsx](https://github.com/Ajaxy/telegram-tt/blob/master/src/components/modals/browser/WebAppTab.tsx) | обработка request/exit, `UNSUPPORTED` | И |
| 13 | [tdesktop#30963](https://github.com/telegramdesktop/tdesktop/issues/30963) | fullscreen в Desktop, баг multi-monitor | И/репорт |
| 14 | [tdesktop#30950](https://github.com/telegramdesktop/tdesktop/issues/30950) | пропажа меню окна в fullscreen | И/репорт |
| 15 | [tma.js viewport](https://docs.telegram-mini-apps.com/platform/viewport) | fullscreen убирает верх/низ TG (сообщество) | сообщество |
| 16 | [tma.js swipe behavior](https://docs.telegram-mini-apps.com/platform/swipe-behavior) | свайпы и док | сообщество |
| 17 | [tma.js SDK viewport](https://docs.telegram-mini-apps.com/packages/tma-js-sdk/features/viewport) | «needs a user gesture on some clients» (сообщество) | сообщество |
| 18 | [MDN requestFullscreen](https://developer.mozilla.org/en-US/docs/Web/API/Element/requestFullscreen) | браузерный API требует user activation | Ф (web) |
| 19 | [tdesktop attach_bot_webview.cpp](https://github.com/telegramdesktop/tdesktop/blob/master/Telegram/SourceFiles/ui/chat/attach/attach_bot_webview.cpp) | `sendContentSafeArea`: fullscreen top = shift + close height + shift/2; safe 0 | И |
| 20 | [Web A useFullscreen.ts](https://github.com/Ajaxy/telegram-tt/blob/master/src/hooks/window/useFullscreen.ts) | `requestFullscreen` + комментарий про жест | И |
| 21 | [Web A useWebAppFrame.ts](https://github.com/Ajaxy/telegram-tt/blob/master/src/components/modals/browser/hooks/useWebAppFrame.ts) | `content_safe_area.top = 3.675 × REM` в fullscreen | И |
| 22 | [Web A index.scss](https://github.com/Ajaxy/telegram-tt/blob/master/src/styles/index.scss) | root `font-size: 16px` (строка 36) | И |
| 23 | [Web A mediaDimensions.ts](https://github.com/Ajaxy/telegram-tt/blob/master/src/components/common/helpers/mediaDimensions.ts) | `REM = parseInt(getComputedStyle(document.documentElement).fontSize, 10)` (строка 10) | И |

Локальные доказательства:

- `js/telegram.js:16–19, 33–46, 49–67, 84–94`
- `js/cloud-setup.js:44–49`
- `js/app-shell.js:51–81`
- `css/styles.css:170, 194, 295, 1536, 1554`
- `js/vendor/telegram-web-app.js:288, 339, 344, 442, 504–574, 594–602, 2468–2600, 3055, 3092–3104`
- `index.html:33–68, 117` (SDK остаётся в конце body; inline удалён)
- `tests/smoke.mjs:140–165, 1648`
- `tests/shell.test.mjs` — TG-тестов нет
- `package.json` — команды `test`, `smoke`, `css:check`
- `design/baseline/css.json` — 28 расхождений на 0.229 (см. §1.7)

---

## 12. Самопроверка (гейт 1)

- [x] Проблема и текущее поведение описаны, с файлами/строками.
- [x] Поддержка версий/платформ/жеста/инсетов — с доказательствами и явными «не проверено».
- [x] Варианты UX, плюсы/минусы, двойная шапка с числами, выход.
- [x] Технический контракт: API, guard, состояния, события, fallback, safe-area, высота/скролл, back/swipe, клавиатура, браузер.
- [x] Критерии приёмки с числами/состояниями (24 шт.).
- [x] Риски (22) и открытые вопросы (12) с адресатами.
- [x] Рекомендация: что делать / что не делать / решение по шапке.
- [x] Границы: in scope / отдельно / файлы / релиз.
- [x] Что передать скептику: утверждения, атаки, вопросы.
- [x] Не выдумана поддержка: неизвестное помечено `?`/«не проверено».
- [x] Код приложения не менялся, коммитов нет.

### Состояние репозитория на момент исследования

- `npm test` — **865 PASS / 0 FAIL** (перепроверено на 0.229, HEAD `8850a7d`, 08.12.2026).
- `npm run css:check` — **28 расхождений, exit 1** (drift 0.228; §1.7). Это пререквизит, не дефект #73.
- `npm run smoke` — 119/119 заявлено владельцем; **я не перепроверял** (нужен Chrome; smoke не запускался).
- Рабочее дерево на момент записи: чистое, кроме нового файла `design/specs/telegram-fullscreen-research.md`.
- Изменений в `js/`, `css/`, `index.html` нет.

### Версия документа

- v1.3 / 08.12.2026 / аналитик / правки по SPEC_RETURN v1.2 (F1–F6).
- v1.2 / 08.12.2026 / правки по SPEC_RETURN v1.1 (B1/B2, M1–M10, L1–L5).
- v1.1 / 08.12.2026 / правки по SPEC_RETURN v1.0.
- v1.0 / 08.12.2026 / первая версия по #73 и #67.

---

## 13. Что изменилось в v1.1 (ответ на SPEC_RETURN)

| # | Находка скептика | Где исправлено | Статус |
|---|---|---|---|
| 1 | CSS-эталон красный (28 расхождений), нужен пререквизит и AC «0 НОВЫХ» | §1.7, §4.12, §4.14, AC-73-15/21, R19, §8.1 п.8, §9.1 | **закрыто** (пререквизит зафиксирован; baseline не переснимал — это отдельная задача) |
| 2 | Desktop `content_safe_area.top` 40–56, не 0 | §2.2, §2.5, §4.5, AC-73-12B/C, R20 | **закрыто** (исходник tdesktop) |
| 3 | Web A desktop тоже браузерный Fullscreen API; жест/activation не доказан; fallback для `weba`/`webk`/`web` | §2.2, §2.4, §4.5, AC-73-19, R21, §10.1 | **закрыто как контракт**; живой тест — AC-73-19 |
| 4 | Раздельные pending-enter/pending-exit; `ALREADY` по направлению; не доверять `isFullscreen` из кеша; AC на double exit/reopen | §4.2, §4.3, §4.4, AC-73-08/10/18, R6 | **закрыто** |
| 5 | Обязательный headless-тест форс-состояния; AC-10 «нет кадра с 0» убрать; ранняя синхронизация inline в head, не setupShell | §4.4, §4.7.1, §4.14, AC-73-10/21 | **переоткрыто** в v1.2 (B2): first-paint снят, AC-10 переписан |
| 6 | Числа 320/клавиатура/план Б; `[hidden]`; бренд ≥44×44; `--tg-*` vs `--jq-*`; update-bar/toast; AC quiz/конспект | §4.6, §4.6.1, §4.7, §4.7.1, §4.11, AC-73-14/16/20/21/22 | **закрыто** |
| 7 | Q1: 150 px — стоимость хрома, не требование; переформулировать в «принимаем ли ≈10 px» | §0 п.6, §7 Q1, §8.3, AC-73-17 | **закрыто как формулировка**; ответ владельца остаётся |
| 8 | Q2/Q3 остаются блокерами; не выдумывать ответы | §7 Q2/Q3, §10.3 | **остаётся blockers** — данных владельца/дизайна нет |

### Открытое после v1.1 (перешло в v1.2)

- **Q2** — лог живого устройства (iOS/Android/Desktop): без него AC-73-12/16/17 не закрываются, формула суммы проверена только исходниками.
- **Q3** — шапка в fullscreen (≈10 px) vs chrome-less (≈63 px): решение владельца/дизайнера, не аналитика.
- **Q1** — принимает ли владелец ≈10 px (2–18); если нет — это остановка и дизайн B, а не код.
- **macOS native** — поддержка fullscreen не проверена.
- **CSS baseline** — пересъём отдельной задачей; до него `css:check` красный и не является гейтом.
- **Живой Web A/K** — activation из iframe; тест AC-73-19.

### Что скептик проверял в v1.1 (история)

1. §1.7 — действительно ли 28 расхождений объясняются drift 0.228, а не #73; согласен ли с отдельной задачей пересъёма.
2. §2.5/§4.5 — Desktop 40–56 и `tdesktop=46`; не осталось ли места, где fallback 0.
3. §2.4/§4.5/AC-73-19 — Web A/K: браузерный API, `weba=59` fallback, допустимость обоих исходов.
4. §4.2 — направления `ALREADY`, `confirming` 500 мс, self-heal на reopen; нет ли состояния, из которого нет выхода.
5. §4.4/§4.7 — F1: inline удалён, `setupTelegram` — единственная точка, SDK в конце body; не ломает ли это порядок `ready/expand` и тему.
6. AC-73-10/21 — снято ли требование «нет кадра с 0» и покрывает ли форс-тест 390/320.
7. §4.7.1/§4.11 — арифметика 320 и план Б; числа клавиатуры.
8. §4.6.1 — не перезаписываем ли `--tg-*`, достаточно ли `--jq-*`.
9. §7 Q1/Q2/Q3 — не подменили ли вопрос владельца своим ответом.

---

## 14. Что изменилось в v1.2 (ответ на SPEC_RETURN v1.1)

| # | Находка | Где исправлено | Статус |
|---|---|---|---|
| B1 | `--jq-bottom` затирал `env(safe-area-inset-bottom)` | §4.6: `.app`/док/тост — `max(var(--jq-bottom, 0px), env(...))`; §4.6.1: JS не пишет `0` до `safeAreaChanged`; AC-73-23 | **закрыто** |
| B2 | AC-73-10A «класс на первом кадре» недостижим | **superseded в v1.3 (F1)**: inline удалён; setupTelegram — единственная точка, AC-73-10 на setupTelegram/первом событии | **superseded** |
| M1 | AC-73-04 проверял `body.is-tg-fullscreen` | AC-73-04 → `html.is-tg-fullscreen` | **закрыто** |
| M2 | Клавиатура считалась с topbar 158 для всех | §4.11: SE 189 (topbar 119), Android 377 (123), 390 386 (158); AC-73-16 | **закрыто** |
| M3 | 320/редактор без `is-editor`/«Условия» | AC-73-21B: `body.is-code-mode`, `.topbar.is-editor`, `#topbar-condition`; §4.7.1 | **закрыто** |
| M4 | 320/308/89: ошибочная ширина 308 и запас 89 | §4.7.1: реальная ширина 296 (padding 14+10), запас title 77; 308/89 удалены; AC-73-14 | **закрыто** |
| M5 | `[hidden]` был scoped на `html.is-telegram` | CSS: `.topbar__fullscreen[hidden] { display: none; }` без scope | **закрыто** |
| M6 | Web K в AC-73-19 только успех | AC-73-19: оба исхода (вход 56 / `UNSUPPORTED` + тост) допустимы | **закрыто** |
| M8 | inline писал `--jq-top` до подтверждения | **superseded в v1.3 (F1)**: inline удалён; setupTelegram пишет `--jq-top` только после подтверждения | **superseded** |
| M9 | порядок theme→SDK→inline, shell AC-13/perf | **отменено в v1.3 (F1)**: inline удалён, SDK остаётся в конце body, единственная точка — `setupTelegram`; shell AC-13/perf не меняются | **superseded** |
| M10 | авто-выход <120 без триггера/частоты | §4.11: условие/частота/debounce/фокус/черновик; AC-73-24 | **закрыто** |
| L1 | знак 24 на 390 | AC-73-20/21: 24 px и на 320, и на 390 (media ≤479.98) | **закрыто** |
| L2 | Web A fallback: 47.8/48 были неверны | §2.2/§2.5/§4.5/AC-12D/AC-19: root 16 (`index.scss:36`, `mediaDimensions.ts:10`) → 3.675 × 16 ≈ **59**; `weba=59` | **закрыто** |
| L3 | 158 как «двойной инсет» | AC-73-18 (см. M4) | **закрыто** |
| L4 | сталые риски | R1/R6/R10/R14/R15 обновлены; R22 (авто-выход) добавлен | **закрыто** |
| L5 | «сессия» в тосте | §4.13/AC-73-07: «до reload (жизнь страницы)» | **закрыто** |

### Что осталось открытым (v1.2)

- **Q2 (blocker):** живой лог iOS/Android/Desktop; без него не закрыть AC-73-12/16/17.
- **Q3 (blocker):** наша шапка (≈10 px) vs chrome-less (≈63 px) — владелец/дизайнер.
- **Q1:** принимает ли владелец ≈10 px (2–18); если нет — дизайн B, не код.
- **CSS baseline:** 28 расхождений drift 0.228; пересъём отдельной задачей.
- **Живой Web A/K:** activation из iframe; AC-73-19.
- **macOS native:** fullscreen не проверен.

### Что проверить скептику повторно (v1.2)

1. B1: на старом клиенте/iOS expanded низ = 0.229 (106/39/58 при env 34); `--jq-bottom` может быть unset/0, но CSS `max()` не даёт затереть env.
2. B2: AC-73-10 больше не требует первый кадр; setupTelegram — единственная точка и не ставит fullscreen-класс/`--jq-top` без подтверждения; launch-параметр не выдуман.
3. M1/M5: AC-73-04 — `html`; `[hidden]` без scoped-селектора.
4. M2/M3/M4/L1: 189/377/386, `is-editor`+«Условие» в AC-21B, 24 px на 390, 158≠210.
5. M6: Web K оба исхода; Web A desktop оба исхода; mobile `UNSUPPORTED`.
6. M8/M9: F1 отменил inline; setupTelegram — единственная точка; SDK остаётся в конце body; shell AC-13/perf не меняются.
7. M10: триггер <120, один раз за сессию редактирования, фокус/черновик; AC-73-24.
8. L2/L3/L4/L5: `weba=59/≈59`, 158 — норма, риски не сталые, «сессия» → reload.
9. Q1/Q2/Q3: не подменены ли ответы владельца.

---

## 15. Что изменилось в v1.3 (ответ на SPEC_RETURN v1.2)

| # | Находка | Где исправлено | Статус |
|---|---|---|---|
| F1 | Inline на `DOMContentLoaded` не раньше `setupTelegram`: app.js — модуль, top-level до DCL | §4.4: inline **удалён**; `setupTelegram()` — единственная точка, идемпотентно ставит `html.is-telegram`; SDK остаётся в конце body; AC-73-10 на `setupTelegram`/первом событии; «inline до setupShell» убрано | **закрыто** |
| F2 | `weba` fallback 48 → 59 | §2.2/§2.5/§4.5/§8.1/AC-12D/AC-19: root 16 (`index.scss:36`), `REM` из computed style (`mediaDimensions.ts:10`), 3.675 × 16 ≈ **59**; `weba=59`; 47.8/48 удалены | **закрыто** |
| F3 | 308/89 в §4.7.1/AC-73-14; «308 — это vvh» | §4.7.1: 308/89 убраны, бюджет 296/77; §14 M4 исправлен на реальный 320/308/89; AC-73-14 проверяет 296/77 | **закрыто** |
| F4 | 0.229 смешан с тостом | AC-73-23: `.app`/док = 0.229 (106/39 iOS, 72/5 Android); тост **намеренно** `24 + max(--jq-bottom, env)` = 58/24; отдельные ожидания | **закрыто** |
| F5 | AC-73-10 без «реально expanded/safe=0» | AC-73-10A: Given фактически expanded, `safe.top=0`; Then `padding-top = max(0, --tg-safe-area-inset-top, env) = 0` | **закрыто** |
| F6 | Авто-выход читал `--vvh` как единственный источник | §4.11: `visualViewport.height` напрямую в rAF после `--vvh`; fallback `innerHeight`; §9.3: `js/task-editor.js` (источник `--vvh`), `js/screens/practice.js` (draft/фокус), `js/telegram.js` (exit); AC-73-24 | **закрыто** |

### Что осталось открытым (v1.3)

- **Q2 (blocker):** живой лог iOS/Android/Desktop; без него не закрыть AC-73-12/16/17.
- **Q3 (blocker):** наша шапка (≈10 px) vs chrome-less (≈63 px) — владелец/дизайнер.
- **Q1:** принимает ли владелец ≈10 px (2–18); если нет — дизайн B, не код.
- **CSS baseline:** 28 расхождений drift 0.228; пересъём отдельной задачей.
- **Живой Web A/K:** activation из iframe; AC-73-19.
- **macOS native:** fullscreen не проверен.

### Что проверить финальному скептику (v1.3)

1. **F1:** `setupTelegram` действительно top-level до DCL; inline отсутствует; SDK в конце body; AC-73-10 на setupTelegram/первом событии, не на кадре.
2. **F2:** `weba=59` из root 16 (`index.scss:36`, `mediaDimensions.ts:10`); 47.8/48 нигде не остались; AC-12D/19 согласованы.
3. **F3:** в §4.7.1/AC-73-14 нет 308/89 и утверждения «308 — vvh»; §14 M4 отражает реальную находку 320.
4. **F4:** AC-73-23 разделяет `.app`/док (0.229) и тост (намеренно 58/24); нет ложного «тост = 0.229».
5. **F5:** AC-73-10A содержит фактически expanded/safe=0 и `max(0, --tg-safe)`.
6. **F6:** M10 читает `visualViewport.height` напрямую/rAF, файлы `task-editor.js`/`practice.js`/`telegram.js` в §9.3; AC-73-24.
7. **Q1/Q2/Q3:** не подменены ли ответы владельца.
