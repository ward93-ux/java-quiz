# Архитектурный обзор Java Time 0.207

Дата: 2026-12-07. Только чтение: код, тесты, git, live и версии не менялись.
Проверял код, а не пересказ документации: `index.html`, `app.js`, `events.js`,
`navigation.js`, `storage.js`, `cloud.js`, `cloud-setup.js`, `runner.js`,
`task-editor.js`, `screens/practice.js` (1749 строк), `practice-state.js`,
`practice-srs.js`, `screens/quiz.js`, `quiz-flow.js`, `screens/lecture.js`,
`lecture-model.js`, `lecture-state.js`, `screens/explanation*.js`,
`explanation-*-flow/state.js`, `ui.js`, `app-shell.js`, `topbar.js`, `sw.js`,
`worker/src/index.js`, `worker/schema.sql`, 37 файлов тестов и `smoke.mjs`.
`npm test` — **850/850**, `npm run smoke` — **116/116** (headless Chrome).
Скилла `.agents/skills/web-app-architect/SKILL.md` нет; работал как senior
web architect. Живые провайдеры, Telegram-устройство, IME на реальной
клавиатуре и облачный перерендер не проверял — это граница доказательств.

## 1. Карта архитектуры

### 1.1. Слои

| Слой | Модули | Ответственность | Граница |
|---|---|---|---|
| Оболочка | `index.html`, `app-shell`, `topbar`, `ui`, `theme` | шапка, док, тема, SW, модалки | средняя: DOM-контракты |
| Композиция | `app.js` | 73 поля `state`, история, `render()`, сборка потоков | **слабая: центр всего** |
| Экраны | `screens/*`, `quiz-flow`, `explanation-*-flow` | разметка, действия, сессии | средняя: HTML-строки + прямые чтения storage |
| Модели | `lecture-state/model`, `practice-state/srs`, `progress-model`, `navigation`, `explanation-*-state`, `task-diff`, `compile-hints` | правила, числа, состояния | **сильная** |
| Редактор | `task-editor`, `code-highlight` | contenteditable, модель текста, каретка | сильная внутри, слабая снаружи |
| Хранение | `storage.js` (1488 строк) | ключи, миграции, снимок, повреждения | сильная по данным, тяжёлая по связям |
| Облако | `cloud.js`, `cloud-setup.js` | merge, очередь, загрузка/сохранение | средняя: нет модели «грязного» снимка |
| Запуск/Worker | `runner.js`, `worker/src/index.js` | Judge0 + прокси, D1, HMAC, лимиты | средняя/хорошая |
| Контент | `data`, `lectures`, `practice`, `practice-blocks`, `explanation-*-content` | вопросы, лекции, задачи | данные хорошие; **грузятся все сразу** |

### 1.2. Потоки

1. **Клик → экран.** `events.js` ловит клик делегированием, вызывает функцию
   `app.js`/flow, та меняет `state` и вызывает `render()`; `render()` выбирает
   экран по строке, пишет HTML в `#app`, затем `syncTopbar()`/`renderNav()`.
2. **Ответ → storage → облако.** Экран пишет через `storage.js`;
   `notifyChange()` шлёт `javaquiz:changed`; `cloud-setup` ставит debounce;
   `cloud.js` отправляет полный снимок в Worker → D1.
3. **Загрузка.** Remote → `mergeSnapshots(local, remote)` → `applySnapshot()`
   (пишет все ключи) → `render()`.
4. **Задача.** `openTask()` → `renderTask()` → `mountTaskEditor()`; ввод идёт
   в модель редактора и debounce-сохранение; «Проверить» → `runJava()` →
   Judge0/`/api/run` → `runTaskCheck()` → `markTaskSolved()` → панель.
5. **Контент.** Любой экран импортирует `storage.js`; тот импортирует `data`,
   `practice*` и все `explanation-*content`. Поэтому главная грузит контент
   всех разделов, включая «Разбор».

### 1.3. Схема

```mermaid
flowchart TB
  subgraph UI["UI и роутинг"]
    HTML[index.html] --> APP[app.js<br/>state + render + history]
    APP --> SCR[screens/*]
    EV[events.js<br/>click / keydown / popstate] --> APP
    APP --> TB[topbar.js]
    APP --> UIP[ui.js]
    APP --> SHELL[app-shell.js]
  end
  subgraph DOM["Модели"]
    NAV[navigation.js]
    LSM[lecture-state/model]
    PSM[practice-state/srs]
    PM[progress-model]
    EX[explanation-*-state]
  end
  subgraph DATA["Данные и хранение"]
    CONTENT[data / lectures / practice / blocks / explanation-content] --> ST[storage.js]
    ST --> LS[(localStorage<br/>java-quiz.*)]
    ST --> SNAP[snapshot / apply / merge]
    SNAP --> CLOUD[cloud.js<br/>очередь]
    CLS[cloud-setup.js] --> CLOUD
    CLOUD --> W[Worker /api/progress]
    W --> D1[(D1)]
  end
  subgraph RUN["Запуск кода"]
    PSC[screens/practice.js] --> ED[task-editor.js]
    ED --> HL[code-highlight.js]
    PSC --> RUNR[runner.js]
    RUNR --> J0[Judge0]
    RUNR --> W2[Worker /api/run]
    W2 --> WB[Wandbox / Paiza]
  end
  APP --> PSC
  APP --> EX
  EV --> PSC
  APP --> NAV
  NAV --> CONTENT
  PSM --> ST
  LSM --> ST
  ST -.->|javaquiz:changed| CLS
  ED -.->|CustomEvent task-mode| APP
  PSC -.->|activeEditor / boundContext| EV
```

### 1.4. Границы и скрытые связи

**Import-циклов нет:** обход 56 модулей не нашёл ни одного. Проблема не в
`import`, а в логических зависимостях. `app.js` — 39 импортов, `events.js`
принимает **81** функцию через `setupEvents(deps)`, `state` — 73 поля,
`storage.js` импортируют 24 модуля. Это цена каждого нового экрана.

| Связь | Проявление | Риск |
|---|---|---|
| `app.js` ↔ `events.js` | 81 колбэк, общий `state`, `render`, `goHome` | изменение подписи ломает навигацию |
| `task-editor` → `app.js` | `CustomEvent task-mode` + `body.is-code-mode` | режим шапки живёт не в state |
| `practice.js` ↔ `events.js` | модульные `activeEditor`, `running`, `lastCheck`, `boundContext` | два состояния на один экран |
| `storage` → `cloud-setup` | `saveProgress()` шлёт `javaquiz:changed`, облако ставит push | применение remote само провоцирует запись |
| `storage` → контент | импорт всех `content` для валидации id | нельзя lazy-load контент без разрезания storage |
| экранные строки | `NAV_SCREENS`, `EXPLANATION_SESSION_SCREENS`, `IS_EXPLANATION_SCREEN`, `topbarActions`, `popstate`, `restoreExplanation`, `render` | новый экран — 6 правок; одну забыли (P2-3) |

**Роутера как модуля нет.** `navigation.js` — только чистые контексты практики
и шапки; выбор экрана, история и «куда назад» размазаны по `app.js`,
`events.js`, flow-модулям и `topbarActions`. Это главный источник скрытой
связности после 0.207.

## 2. Сильные стороны

1. **Данные и представление разделены лучше, чем в среднем проекте без сборки.**
   `practice-state`, `practice-srs`, `lecture-model`, `progress-model`,
   `navigation`, `task-diff`, `compile-hints` — чистые функции с тестами.
2. **Хранение прогресса зрелое:** единая `writeKey`, флаги ошибок, копия битого
   блоба, миграция «сначала данные, потом версия», запрет пустого push,
   `allowEmpty` только для осознанного сброса, снимок ≤ 60 КБ.
3. **Слияние облака идемпотентно по большинству полей:** `max` для тем/дней/
   серии SRS, `solvedAt = max`, `srs` задач не едет из облака. Это правильная
   модель для «телефон + планшет», а не наивный last-write-wins.
4. **Редактор 0.207 спроектирован честно:** модель ↔ DOM-проекция, каретка и
   выделение, IME, `AbortController`, `visualViewport`, undo, отдельный
   `solutionPreview`. Один редактор вместо двух режимов — верное упрощение.
5. **Worker защищён лучше, чем в ревью 05.12:** HMAC, Origin/Content-Type у
   `/api/run`, лимиты по хешу IP, глобальный потолок, `RUN_ENABLED`,
   `provider_state`, heartbeat, `run_stats`.
6. **Контент валидируется тестами и AC-языком;** 850 проверок и 116 smoke дают
   реальную сеть против регрессий. **Нет сборки — преимущество:** деплой Pages,
   отладка по исходникам, PWA без артефактов.

## 3. Риски и баги

### 3.1. P0 — сброс не побеждает офлайн-устройство

**P0-1. Tombstone сравнивается только с `updatedAt`, и старый снимок с более
новым локальным временем воскрешает прогресс.**
Где: `js/cloud.js:91-95` (`shouldTakeRemoteReset`), `js/cloud-setup.js:63-101`,
`worker/src/index.js:1838-1845`, `js/storage.js:1201-1216`.

Сценарий: телефон A сбрасывает прогресс в T1 (`resetAt = T1` уходит в D1).
Планшет B был офлайн и решил задачу после T1, его `updatedAt = T2 > T1`.
При выходе в сеть `shouldTakeRemoteReset` даёт `false` (`T1 > T2` неверно),
ветка `hasReset()` тоже false. `applySnapshot(mergeSnapshots(B, remote))`
оставляет старые темы/SRS/практику B; `saveProgress()` внутри `applySnapshot`
(`storage.js:1227-1234`) шлёт `javaquiz:changed`, `cloud-setup:199-202` ставит
push. Worker видит `storedReset = T1`, `incomingReset = 0`, `incomingUpdated =
T1/T2`; условие `storedReset > incomingReset && incomingUpdated < storedReset`
ложно. Снимок принят — сброс отменён на всех устройствах.

Это P0 по контракту «сброс необратим» и по приватности, хотя нужен второй
девайс. Лечение: **поколение сброса** (`resetEpoch`), которое клиент запоминает
и присылает в каждом снимке; сервер отклоняет поколение ниже сохранённого
независимо от `updatedAt`; клиент при `remote.resetAt > lastSeenReset`
применяет сброс до merge. Тест: «B был офлайн, изменился после сброса, вышел
в сеть».

### 3.2. P1 — поломки сценариев и долг роста

| ID | Где | Сценарий | Почему P1 / что делать |
|---|---|---|---|
| P1-1 | `cloud.js:397-399`, `:451-456`, `:460-472` | Идёт сохранение; новая задача; уход в фон. `flushCloud` снимает таймеры, `attemptSave` выходит из-за `saving`; старое сохранение делает `setPending(false)`. Новый снимок не уходит, бейдж «синхронизировано». | Локальные данные целы, облако молча отстаёт. Нужен `dirty/queuedSnapshot` и повтор в `finally`; не писать «synced», пока есть новый снимок. |
| P1-2 | `screens/practice.js:1560-1569`, `:1595-1596`, `:1737-1744`; `task-editor.js:1312-1317` | «Проверить», затем ввод. `isCurrentCheck` сравнивает sequence/taskId, но не текст; успех по старому коду вызывает `markTaskSolved()` и «Дальше». При переходе на другую задачу `renderTask` сбрасывает `running` (`practice.js:809-813`), старый `finally` разблокирует новый редактор. | Ложное «решено» и лишние запуски. Снимок `{editorId, code, sequence}`, сравнение после `await`, блокировка ввода или явное «код изменён»; в `finally` очищать только свой sequence. |
| P1-3 | `app.js:942-954`; `practice.js:707-712`; `navigation.js:100-267` | Задача из общего хаба (`practiceLecture = null` → `navigationContext` = `null`), код-режим, «Выйти»/Telegram Back. `syncTopbar` делает `clear()` и `return` до сброса `is-editor`, `topbarTitle`, `topbarCondition`. | На хабе остаются заголовок старой задачи и неработающая «Условие». Вычислять `editing`/сброс до проверки `context`; `destroyTaskEditor` должен чистить шапку. Smoke не ловит. |
| P1-4 | `storage.js:633-640`, `:715-735`; `screens/practice.js:1649-1654` | `practice.v1` повреждён/quota. `savePractice` возвращает `false`, `markTaskSolved` игнорирует, экран показывает «Верно», чип «решено». После reload всё исчезает. | Интерфейс утверждает факт, которого нет. Вернуть `boolean` и показывать «не сохранено» с повтором. S. |
| P1-5 | `screens/practice.js` (1749 строк, 14 импортов); глобалы `:694-698`; 3 выхода: `app.js:901-939`, `events.js:501-531`, `quiz-flow.js:220-232` | Число задач растёт данными, но число **режимов** (проверка, подсказка, решение, блок, preview, stale, ошибки) уже дало второй центр связности. | #46/#86 упрутся сюда, не в контент. Разделить на `task-view`/`task-check`/`task-session`; убрать глобалы. |
| P1-6 | `tests/practice-task.test.mjs` — чистые функции и `setSolution`; `practice-task-css` — статика; `smoke.mjs:519-560` — только вход в редактор | 0.203–0.207 (IME, undo, номера строк, условие, ошибка к строке, stale, шапка) не покрыты runtime. P1-3 прошёл бы зелёным. `css:check` не в CI. | 5–7 smoke на 0.207 + unit на sequence/очередь. Дешевле, чем ещё 100 проверок разметки. |

### 3.3. P2 — локальные поломки

| ID | Где | Сценарий / эффект |
|---|---|---|
| P2-1 | `practice.js:1269-1310`; `css/styles.css:3711`; `events.js:787-793` | Открыт full-вывод, уход назад/по бренду: `destroyTaskEditor` не вызывает `closeTaskOutput`; `body.output-open` остаётся, страница не скроллится, слушатель `Escape` висит. |
| P2-2 | `events.js:888-891` + `:229-232` | У бренда два обработчика (элементный + делегированный). На квизе оба вызывают `goHome()` → два `history.back()` за тап. |
| P2-3 | `events.js:805-812` | В `popstate` нет `explanation-srs-session`, хотя `restoreExplanation` умеет (`app.js:1289`): «вперёд» в SRS падает на главную. |
| P2-4 | `lecture-state.js:46-80`; `screens/lecture.js:177` | `lectureFrom(NaN/-1)` рекурсивен без ограничения; `lectureState(NaN)` даёт `RangeError: Maximum call stack size exceeded` (проверено в Node). Нужен guard. |
| P2-5 | `quiz-flow.js:135-148`, `:357-359`; `screens/progress.js:147`; `progress-model.js:269-270` | `startExam()` без аргумента наследует прошлый `examLecture`: «Экзамен» из прогресса запускает экзамен последней лекции, а не общий. `progress.exam` никто не пишет — «лучший %» всегда пуст. |
| P2-6 | `screens/lecture.js:183`; `practice.js:673`; `app.js:666`; `practice-state.js:151,159-174` | «Следующая лекция» только при `id < 3`; хаб практики показывает только `first-practice`; уровень 2 живёт на `lecture: 9`. При лекции 8 старые задачи останутся `9`, новые будут `8` — две секции «Лекция 8». |
| P2-7 | `worker/src/index.js:1258-1321`, `:33`, `:91`; `index.html` | Админ-вход: SHA-256 без соли/троттлинга (#95), `initData` 7 дней (#97), CSP нет (#10). До публикации — P1. |
| P2-8 | `sw.js:21-68`, `:108-119`; `tools/bump.mjs:26-36` | SW собирает только статические `from` и грузит JS network-first. Lazy-load через `import()` bump не версионирует, SW не положит в precache — офлайн сломается. Сначала manifest. |
| P2-9 | `storage.js:1039-1051` | Битый `explanation-phrase.v2` молча откатывается на legacy v1/пусто и затирает v2; копии `broken.*`, в отличие от progress/practice, нет. |
| P2-10 | `cloud.js:334-342` | `isSnapshotEmpty` смотрит только topics/srs/practice: одни отметки лекций/экзамены/«Разбор» не отправятся, пока не появится тема/задача. |
| P2-11 | `runner.js:49-71`, `:209-249` | Мёртвый `postForm` с неопределённым `timeoutMs`; комментарий про «три провайдера» неверен; проигравший провайдер не отменяется. |

## 4. Что станет бутылочным горлышком

| Область | Сейчас | При 8 лекциях / 80+ задачах |
|---|---|---|
| Контент | 4 лекции в `data.js` (142 КБ), задачи отдельно, заголовки дублируются в `lectures.js` | +140 КБ и правки в 3–4 файлах; лекция 8 конфликтует с `lecture: 9`; нужен manifest + валидатор |
| Роутинг | строки экранов в 6 местах, `render()` — `else if`, история в 3 модулях | каждый экран/режим правит все места; SRS-popstate уже доказал |
| Состояние | 73 поля, 81 колбэк, глобалы practice | новый раздел добавляет 10–20 полей; нужны доменные API |
| Экран задачи | 1749 строк, 5 режимов, 3 выхода | #46/#86 упрутся сюда; делить view/check/session |
| Загрузка | 56 модулей, ~1,04 МБ raw / ~227 КБ gzip; home тянет весь контент | +25–35 %; сначала TTI-бюджет, потом lazy-load с manifest |
| Облако/D1 | снимок ≤ 60 КБ, D1 free 100k записей/день (#88) | при 8 лекциях снимок ещё мал, но частые push и вторая волна контента требуют лимитов записи |
| Тесты | 850, но 0.203–0.207 — статика; smoke не про IME/шапку/stale | каждая волна добавляет непокрытое DOM-состояние |
| Практика | один блок `first-practice`, захардкожен | #100 потребует списка блоков и контекста |

## 5. Что делать дальше

| # | Шаг | Усилие | Эффект |
|---|---|---|---|
| 1 | Реестр экранов: `{render, context, restore, back}` в одном модуле; `app.js` — композиция. | M (2–3 дня) | убирает 6 списков и класс P2-3/P2-2; новый экран — одна запись |
| 2 | Поколение сброса + dirty-очередь облака (повтор после in-flight, тесты). | M (2 дня) | закрывает P0-1 и P1-1 |
| 3 | Стабилизация 0.207: сброс шапки, `closeTaskOutput`, снимок кода, `markTaskSolved` → boolean, один обработчик бренда. | S (0,5–1 день) | P1-2/3/4, P2-1/2 без рефакторинга |
| 4 | Разделить `screens/practice.js` на view/check/session; выходы — через router. | M (2–3 дня) | дешевле #46/#86, меньше утечек |
| 5 | Контентный контракт 5–8: per-lecture data + manifest + тест «своя лекция/набор»; убрать `id < 3`, решить `lecture: 9`. | M (1–2 дня) | лекции параллелятся, хаб не ломается |
| 6 | Runtime-тесты: 5–7 smoke на 0.207 + unit на sequence/облако. | S/M (1 день) | ловит именно текущие регрессы |
| 7 | TTI-бюджет; если > 2 с — lazy-load «Разбора»/контента после manifest SW/bump. | M/L | не рефакторить вслепую, сохранить офлайн |

Порядок: 1–3 до старта лекций 5–8; 5 — параллельно после 1; 4 — при первом
новом типе задания.

## 6. Что не трогать

- **Не переводить на TS/Vite:** нет сборки — свойство продукта (деплой,
  отладка, PWA). Проблема в границах, а не в языке.
- **Не менять ключи `java-quiz.*`, форму снимка, `SCHEMA_VERSION`, математику
  SRS** без миграции: это контракт с сохранённым прогрессом.
- **Не переписывать merge облака целиком:** `max`/серия/`solvedAt` — база;
  добавлять поколение сброса и версию, а не новый формат.
- **Не трогать Worker-гонку, лимиты, телеметрию** без метрик: после 05.12 это
  защищённый контур.
- **Не трогать чистые модели** `practice-srs`, `task-diff`, `compile-hints`,
  `code-highlight`, `navigation` — они дешёвые и покрытые.
- **Не вводить Redux/сторонний state-менеджер:** достаточно разрезать текущий
  state по доменам.

## 7. Вердикт

**К росту контента — да.** Данные отделены, валидируются, SRS и прогресс
переживают reload, 850 тестов зелёные. Лекции 5–8 можно добавлять без смены
архитектуры, если закрыть P2-6 и не сломать лекцию 8 о `lecture: 9`.

**К росту числа экранов и режимов — пока нет.** Главный риск — не размер
`data.js`, а отсутствие единого роутера при 73 полях state, 81 колбэке и
1749-строчном экране задачи. Именно поэтому 0.207 дал P1-3: шапка, редактор и
задача связаны DOM-классом и `CustomEvent`, а не состоянием.

**Главный риск данных** — P0-1 (сброс без поколения проигрывает офлайну).
**Быстрая победа** — P1-3 + P2-1/P2-2: сброс шапки, закрытие вывода и один
обработчик бренда, меньше дня, без риска для данных.

## 8. Резюме на 5–7 пунктов

1. **Import-циклов нет, связность высокая:** 39 импортов в `app.js`, 81 колбэк
   в `events.js`, 73 поля state; 0.207 усилил editor ↔ topbar ↔ practice.
2. **Сильная сторона — данные и модели:** storage с миграциями/повреждениями,
   идемпотентный merge, чистые SRS/lecture/practice-модели, 850 тестов.
3. **P0:** сброс можно воскресить с офлайн-устройства из-за сравнения tombstone
   с `updatedAt` и отсутствия поколения сброса.
4. **P1:** очередь облака теряет последний снимок; проверка применяется к
   изменённому коду; шапка остаётся в режиме задачи; успех показывается при
   неудачной записи.
5. **Для 8 лекций и 80+ задач** упрутся: контентные хардкоды (`id < 3`,
   `first-practice`, `lecture: 9`), экран задачи, eager-загрузка 56 модулей и
   отсутствие роутера.
6. **Порядок:** реестр экранов → сброс/очередь → стабилизация 0.207 →
   разделение practice → контентный контракт → runtime-тесты.
7. **Не делать:** TS/Vite, смену ключей/схемы, переписывание merge, Redux.
   Проект выдержит рост контента; чинить нужно границы, а не язык.
