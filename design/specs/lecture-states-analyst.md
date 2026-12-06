# ТЗ v1.2 — экран лекции: маршрут и состояния (final-cards)

**Роль:** аналитик (`dev-team-workflow`).
**Размер:** L, две фазы с отдельными релизами.
**Дата:** 06.12.2026.
**Статус:** v1.2 после второго скептика (`lecture-states-skeptic.md`, SPEC_RETURN 2/10).
**Основание:** утверждённые `final-cards` и четыре состояния; решения владельца 06.12.2026.

---

## 0.1. Что изменено в v1.2 (ответ скептику v1.1)

- **B1:** `openSummary` сначала `const id = Number(rawId)`, потом `Number.isInteger`/`LECTURES.some`; строковый `dataset.lecture` больше не уводит на главную.
- **B2:** фазы объединены: **0.191 — весь функционал** (все четыре состояния, guard, лист, CSS, baseline); **0.192 — только hardening** (320/светлая/остатки QA), если понадобится. Legacy-ветка закрытого экрана не нужна.
- **H1:** лист `text`/`sheet` (`js/ui.js`) входит в 0.191, не откладывается.
- **H2:** note тем: приоритет `!read` → «Сначала прочитай конспект…», затем «все темы», затем «не все»; при `read:false, allTopics:true` не писать «экзамен открыт».
- **H3:** «В процессе 1/2» — текущая тема с `best=0` → `Пройти`; `Продолжить` только при `best 1–74`; §8 поправлен.
- **H4:** AC-17/18/22 — фаза 0.191 (CSS/guard/320 меняются сразу); 0.192 только если hardening меняет CSS.
- **H5:** fallback «К лекции N» — кнопка `data-action="summary-locked-back"` с `openLecture(id)`; не `summary-back`/`history.back`; фокус на H1 лекции.

---

## 0. Что изменено в v1.1 (ответ скептику)

| Находка | Решение v1.1 |
|---|---|
| **B1** лекции 1–2 без практики | Таблица данных §4. Для `practice.total = 0`: маршрут — шаг `none` («практика» без счётчика), карточка `mode: none`, лист — **3 строки**. Для закрытой лекции без практики — 3 locked + practice `none`. AC-18. |
| **B2** два поведения `openSummary` | Выбран **A**: при `!unlocked` → `openLecture(id)` (баннер, без авто-листа), `history.replaceState` на lecture; `renderSummary` — safety-net с «Конспект откроется после лекции N−1» и «К лекции N» (текущая), без блоков/`mark-lecture-read`; invalid id → `goHome()`. AC-15/21. |
| **H1** primary-контракт | `buildLectureModel` считает `nowStep` (`summary|topics|practice|exam|next|locked`). Каждое действие получает `variant: primary|secondary|neutral`; ровно один `data-primary="true"` на открытом экране. AC-05. |
| **H2** маркеры маршрута | Макет — контракт: **никаких** `✓`/колец/замков. Различие — `border-top`, `font-weight`, цвет; статус дублируется в карточках; `aria` словами. AC-01. |
| **H3** действие закрытого экзамена | В `locked-by-lecture` — **без действия** (как в макете); только баннер. `Как открыть экзамен` — только `locked-by-data`. AC-06/07. |
| **H4** fill в листе | В `showModal` добавляется вариант `text`/`sheet`: primary — `--accent` 44 px с шевроном, secondary — `--text-2`, без заливок; `returnFocus` на триггер. Файлы: `js/ui.js`, CSS `.modal--sheet`. AC-07. |
| **H5** копирайт состояний | Таблица §7: темы/практика/экзамен/конспект по состояниям; поля `note/counter/text`; AC-06/12/13/14. |
| **H6** css:check/эталон | Фазы включают `npm run css:baseline` + отдельный коммит `visual: …`; **светлая тема** входит в пересъёмку (новых цветов нет), N-A убран. AC-17. |
| **H7** топбар 320 | `navigationContext` для lecture: `{ text, shortText }`; `topbar.set` поддерживает `shortText`; два span + CSS ≤359; `shortText` по умолчанию = `text`. AC-10. |
| **H8** кегли | `tests/lecture-css.test.mjs` осознанно расширяет allowed для `.lecture-screen`: 10,5 / 11,5 / 13,5 / 15,5; 13 — только `sum-code`, 21 — `.lec-title` 320; `DESIGN.md` синхронизируется. AC-17. |
| **H9** фазы | v1.2: фазы объединены — **0.191** весь функционал (все состояния, guard, лист, CSS/baseline), 0.192 — hardening по QA. Legacy-ветки нет. §11. |
| **H10** AC-09 «6» | Трек — `solved/total`: 0 — нет; 1…N−1 — доля; N/N — полный. 6/6 — пример лекции 4; 12/12 — лекция 3. AC-09. |

Медиумы M1–M16 приняты в §6–§9; Low L1–L4 — в AC.

---

## 1. Цель

Привести экран лекции к `final-cards` и показать честные состояния: 4 шага, практика третья, закрытая лекция закрывает всё, ровно один primary, 390/320.

## 2. Что не меняется

- `PASS_PERCENT = 75`, разблокировки, `complete`, экзаменационный гейт `read && allTopics`.
- Ключи `java-quiz.*`, storage, облако, данные `js/data.js`, `js/practice.js`, `js/practice-blocks.js`.
- `admin/`, `worker/`, `backlog.json`.
- Тёмная — эталон; светлая проверяется в пересъёмке эталона, не отдельным дизайном.

## 3. Источники

`design/lecture-final/final-cards.*`, `state-*.png/html`, `states-notes.md` (утверждённые; черновики — `docs/mockups/lecture-v2-designer/`); `design/specs/lecture-states-skeptic.md`; код `js/lecture-model.js`, `js/screens/lecture.js`, `js/screens/summary.js`, `js/app.js`, `js/events.js`, `js/navigation.js`, `js/topbar.js`, `js/ui.js`, CSS `.lecture-screen`/`.modal--sheet`, тесты.

## 4. Реальные данные (главное)

| Лекция | id | Тем | Практика | `practice.done` |
|---|---|---|---|---|
| 1 | 0 | 3 | 0 | `true` |
| 2 | 1 | 6 | 0 | `true` |
| 3 | 2 | 3 | 12 | только после 12 |
| 4 | 3 | 2 | 6 | только после 6 |

- `practiceProgress([]).done === true`.
- **Лекции 1–2 без практики** — это норма, не баг.
- Закрытая лекция в коде — лекция 4 (id 3), если лекция 3 не `complete`; для теста без практики — лекция 2 (id 1) при незакрытой лекции 1.
- «Дальше» после лекции 4 — блок «Первая практика»; после 1–3 — следующая лекция. Лекции 5 нет.

## 5. Термины

- `locked = !lecture.unlocked` (учитывает `hasProgress`; см. §14).
- `nowStep`: `summary | topics | practice | exam | next | locked`.
- `none` — шаг практики отсутствует (`total = 0`), не locked и не done.
- `done`: `read`, `allTopics`, `practice.done` (для `total=0` — `true`), `exam.passed`.

## 6. Модель

### 6.1. `buildRoute`

- 4 элемента: `конспект`, `темы X / Y`, `практика`, `экзамен`.
- Практика: при `total = 0` — `state: "none"`, label `практика`, без счётчика; aria «практика не предусмотрена».
- При `total > 0`: label `практика` при 0, `практика X / N` при `X > 0`.
- У открытой: `now` — по `nowStep`; остальные `next`; экзамен `locked`, пока `!read || !allTopics`.
- У закрытой: все существующие шаги `locked`; практика `none` при `total=0`.
- **Без маркеров**: `.is-done/.is-now/.is-next/.is-locked/.is-none`; `border-top`, `font-weight`, цвет; `aria` словами.
- `aria` — через `·`: «Маршрут: конспект прочитан · темы 1 из 2 · практика не начата · экзамен закрыт».

### 6.2. `nowStep` и primary

Вычисляется один раз в `buildLectureModel`:

1. `locked` → `locked`;
2. `!read` → `summary`;
3. `!allTopics` → `topics`;
4. `total > 0 && !practice.done` → `practice`;
5. `!exam.passed` → `exam`;
6. иначе → `next`.

Каждое действие получает `variant`:
- `summary` — `primary` только при `nowStep === "summary"`;
- `topics` — ровно одна первая непройденная строка `primary` при `nowStep === "topics"`; остальные `neutral`;
- `practice` — `primary` при `nowStep === "practice"`, иначе `neutral`;
- `exam` — `primary` при `nowStep === "exam"`; `secondary` при `available && nowStep === "practice"`; `secondary` при `passed`; `locked` — без действия;
- `next` — `primary` только при `complete`.
- Разметка: `data-primary="true"` ровно у одного действия открытого экрана; тест `querySelectorAll('[data-primary="true"]').length === 1`.
- CSS: primary — `--accent` 600; neutral — `--text-2`; 44 px; без fill.

### 6.3. `buildSummaryRow({ lecture, prev, content, nowStep })`

- `read`: `status: "✓ прочитан"` (12 px, `--ok`), CTA `Открыть конспект →` neutral.
- `!read`: `status: "читать"`, CTA `Открыть и прочитать →`; primary при `nowStep === "summary"`.
- `locked`: `status: "закрыт"`, title `Откроется после лекции N−1` (prev.id + 1), без sub/CTA.
- `variant` по правилу §6.2; locked — `null`.

### 6.4. `buildTopics({ lecture, prev, unlocked, nowStep })`

- `!unlocked`: `rows: []`, note `N тем · откроются после лекции N−1.` (M3).
- Открытая:
  - note (приоритет):
    1. `!read`: `Сначала прочитай конспект — темы идут следующим шагом.`;
    2. все темы: `Все темы пройдены — экзамен открыт.` / `…— экзамен сдан.` (exam.passed);
    3. не все: `Нужны все темы на 75% — осталась «X».` (одна) / `Нужны все темы на 75% — осталось N.` (несколько) / `Нужна одна тема на 75% — осталась «X».`.
  - rows:
    - done: `best% · пройдена` (если `best` есть; иначе 100%); `Повторить →` neutral.
    - 1–74: `N% · не пройдена`; `Продолжить →` (primary только текущая, иначе neutral).
    - 0: `не начата`; `Пройти →` (primary только текущая).
  - Текущая — первая непройденная, `current: true`, только при `nowStep === "topics"`.
- «Порог 75%» в строках **не повторяется**; он в note темы/экзамена.

### 6.5. `buildPractice({ lecture, prev, unlocked, nowStep })`

- `total = 0` → `mode: "none"`, counter null, note `Для этой лекции практика не предусмотрена.`, без действия.
- `!unlocked && total > 0` → `mode: "locked"`, counter **null** (не `0 / N`), note `Откроется после лекции N−1.`, без действия.
- active:
  - counter: `0 / N · не начата` / `X / N · в процессе` / `N / N · пройдена`;
  - note:
    - 0 и now practice: `Следующий шаг — N задач практики. Она нужна для завершения лекции.`;
    - 0 иначе: `нужна для завершения лекции`;
    - 1…N−1: `Осталось X задач практики.`;
    - N/N и `!exam.passed`: `Практика пройдена — экзамен открыт.`;
    - N/N и `exam.passed`: `Практика пройдена — лекция зачтена.`;
  - track: 0 — нет; 1…N−1 — 3 px `solved/total`; N/N — полный.
  - CTA `Открыть задачи →`; `variant` primary при now practice, иначе neutral.

### 6.6. `buildExam({ ... nowStep, practice })`

- `locked-by-lecture`: `status: "закрыт"`; text `Откроется после лекции N−1.`; **без действия**.
- `locked-by-data`: `status: "закрыт"`; text `Откроется, когда все темы будут на 75% и конспект прочитан.`; `now` «Сейчас: …»; действие `Как открыть экзамен →` (**kind exam**), neutral.
- available после тем, практика не done: `status: "открыт"`; text `Темы пройдены — экзамен открыт.`; `Начать экзамен →` secondary.
- available после практики: `status: "открыт"`; text `Все темы и практика пройдены — экзамен открыт.`; `Начать экзамен →` primary.
- passed: `status: "сдан · X%"`; text `Экзамен сдан. Можно пересдать или идти дальше.`; `Пересдать →` secondary.
- Кикер `20 вопросов · 75%` убрать; «75%» остаётся в locked-by-data.

### 6.7. `buildNext`

- Только `complete`: primary `Дальше: {title} →`; 1–3 — лекция, 4 — «Первая практика»; без fill.
- Для complete `buildExam.passed` — secondary (`Пересдать`), даже если `practice.done`; приоритет complete.

### 6.8. `lectureLockSheet` / `buildLockSheet`

- `lead`: `Откроется, когда закроешь лекцию N−1. Осталось:`.
- `contextLabel`: `ЛЕКЦИЯ N−1`.
- Rows: read, topics, practice **только при `total > 0`**, exam; лист без практики — 3 строки (B1). Экзамен — `X%` / `не сдан`, без повтора «порог 75%».
- Primary `К лекции N−1 →` (text accent), secondary `Понятно` (text-2); `aria-haspopup="dialog"`; focus trap/Esc/returnFocus.
- `buildLockSheet` для invalid id → `null`.

## 7. Копирайт состояний

| Блок | Состояние | Текст / статус |
|---|---|---|
| Конспект | прочитан | `✓ прочитан`, CTA `Открыть конспект →` |
| Конспект | не прочитан | `читать`, CTA `Открыть и прочитать →` |
| Конспект | закрыт | `закрыт`, `Откроется после лекции N−1`, без действия |
| Темы | не все | `Нужны все темы на 75% — осталась «X».` / `Нужны обе темы…` (2 темы) / `…осталось N.` |
| Темы | все | `Все темы пройдены — экзамен открыт.` / `…экзамен сдан.` |
| Темы | закрыто | `N тем · откроются после лекции N−1.` |
| Практика | 0/N | `0 / N · не начата`; note по §6.5 |
| Практика | 1…N−1 | `X / N · в процессе`; `Осталось X задач практики.` |
| Практика | N/N | `N / N · пройдена`; note по §6.5 |
| Практика | нет | `Для этой лекции практика не предусмотрена.` |
| Практика | locked | `Откроется после лекции N−1.`, без счётчика |
| Экзамен | locked-by-lecture | `Откроется после лекции N−1.`, без действия |
| Экзамен | locked-by-data | `Откроется, когда все темы будут на 75% и конспект прочитан.` + `Сейчас: …` + `Как открыть экзамен →` |
| Экзамен | available после тем | `Темы пройдены — экзамен открыт.` + `Начать экзамен →` secondary |
| Экзамен | available после практики | `Все темы и практика пройдены — экзамен открыт.` + `Начать экзамен →` primary |
| Экзамен | сдан | `сдан · X%` + `Экзамен сдан. Можно пересдать или идти дальше.` + `Пересдать →` secondary |
| Дальше | complete | `Дальше: … →` primary, без fill |

## 8. Матрица состояний

| Состояние | nowStep | Primary | Secondary |
|---|---|---|---|
| Закрытая лекция | locked | `К лекции N−1 →` в листе | `Как открыть`, `Понятно` |
| В процессе: текущая тема 0 % | topics | `Пройти →` | `Открыть конспект`, `Открыть задачи` |
| В процессе: текущая тема 1–74 % | topics | `Продолжить →` | `Открыть конспект`, `Открыть задачи` |
| Темы 2/2, практика 0/6 | practice | `Открыть задачи →` | `Начать экзамен →` |
| Практика 6/6 | exam | `Начать экзамен →` | `Открыть задачи`, `Повторить` |
| Пройдена | next | `Дальше: … →` | `Пересдать →` |
| Лекция без практики | summary/topics/exam | по nowStep, практика `none` | — |

## 9. Закрытый конспект и guard

- `openSummary(rawId)`:
  - `const id = Number(rawId);`
  - invalid (`!Number.isInteger(id)` или нет в `LECTURES`) → `goHome()`;
  - `lectureState(id).unlocked === false` → `openLecture(id)` (баннер, без авто-листа), `history.replaceState({ screen: "lecture", lecture: id }, "")`, `render()`; return.
- `renderSummary`:
  - `!content` — текущий fallback;
  - `!lecture.unlocked` — не рендерить блоки и `mark-lecture-read`; показать «Конспект откроется после лекции N−1» и кнопку `К лекции N` (текущая) с `data-action="summary-locked-back"`; обработчик в `events.js` → `openLecture(id)`; `state` не менять на read.
- `mark-lecture-read` — только `unlocked`.
- `read` у закрытой лекции игнорируется в UI, данные не чистим.
- History/back: после guard в history — lecture, не summary.

## 10. 320, топбар, a11y

- 320: `scrollWidth === 320`; маршрут в одну строку (10,5 px, gap 6); нет горизонтального скролла; 44 px.
- Топбар: `navigationContext` lecture → `{ text: "Лекция N · Название", shortText: "Лекция N" }`; `topbar.set({text, shortText})`; `shortText` по умолчанию = `text`; два span + CSS ≤359; нелекционные контексты не пустые.
- `aria-label` маршрута — полный; `aria-hidden` декоративных линий; статусы словами.
- `:focus-visible`, `:active`, `prefers-reduced-motion`; без новых цветов/градиентов/эмодзи.
- Лист: focus trap/Esc/returnFocus на триггер.

## 11. Фазы и релизы

### 0.191 — весь функционал (фаза 1)

- Модель: 4 шага, `practice.done`, `nowStep`, `variant`, `lockStep`, лист, guard.
- Экран: все четыре состояния (`final-cards` + locked/exam-open/practice-done/complete), текстовые действия, лист `text`/`sheet`, 320, топбар.
- `openSummary`/`renderSummary` guard; invalid id; `summary-locked-back`.
- CSS + `npm run css:baseline` (светлая включена) + тесты.
- AC-01…AC-22.

### 0.192 — hardening (фаза 2, если нужна)

- Только то, что выявит QA в 0.191: 320-кадры practice-done/complete, светлая тема, остатки шкалы/копирайта, smoke.
- Если QA не находит — 0.192 не выпускаем; фиксируем в отчёте.
- Любой CSS меняет эталон — отдельный visual-коммит.

### Почему объединено

Фаза «открытые + legacy закрытый» требует ветки старой модели (`route.items` 3, `practice.right`, `exam.button`) и создаёт два контракта; это дороже и рискованнее, чем один цельный релиз. Закрытый экран — часть той же модели/разметки; выпускаем вместе, QA — по состояниям.

## 12. AC

- **AC-01.** Маршрут 4 элемента; практика `none` при `total=0`; без маркеров; aria через `·`.
- **AC-02.** `done` = read/allTopics/practice.done/exam.passed; `total=0` practice.done true.
- **AC-03.** Закрытая: все существующие шаги locked; практика none при 0; no now.
- **AC-04.** `lockStep` и лист: read → topics → practice → exam; лист 3 строки без практики.
- **AC-05.** Ровно один `[data-primary="true"]` на открытом экране; locked — ноль; тест.
- **AC-06.** Закрытая: конспект `закрыт`; баннер без «Конспект доступен»; мета без «2 мин»; экзамен без действия; темы без rows.
- **AC-07.** Лист: `ЛЕКЦИЯ N−1`, строки, primary/secondary текстом 44 px; focus trap/Esc.
- **AC-08.** «Дальше» после 4 — блок; после 1–3 — лекция; только complete.
- **AC-09.** Трек: 0 нет; 1…N−1 `solved/total`; N/N полный; 6/6 и 12/12.
- **AC-10.** 320: `scrollWidth === 320`, маршрут в строку, топбар short, 44 px.
- **AC-11.** В строках тем нет «порог 75%»; в note — не более одного; экзамен — своя фраза.
- **AC-12.** Exam-open 0/6: практика primary, экзамен secondary; копирайт.
- **AC-13.** Practice 6/6: экзамен primary, практика `пройдена`; копирайт.
- **AC-14.** Complete: route done, `Дальше` primary, `Пересдать` secondary.
- **AC-15.** `openSummary` locked → lecture + replaceState; `renderSummary` fallback без блоков/read; mark-read нет.
- **AC-16.** Пороги/гейты/ключи/данные/облако не изменены.
- **AC-17.** `npm test`, `smoke`, `css:check` (baseline обновлён, светлая включена), `slop-audit` 100; `css-structure`.
- **AC-18.** Лекции 1–2: практика none в маршруте/карточке/листе; закрытая лекция 2 — 3 locked + none.
- **AC-19.** Тема 1–74: `N% · не пройдена`, `Продолжить →`; 0/100.
- **AC-20.** `best > 0` текущая — primary; остальные neutral.
- **AC-21.** Invalid `openSummary` → главная; нет «Лекция NaN».
- **AC-22.** 320-смоук закрытой/листа/4 подписей; 390 → 320.

## 13. Файлы и тесты

Меняем: `js/lecture-model.js`, `js/screens/lecture.js`, `js/screens/summary.js`, `js/app.js`, `js/events.js`, `js/navigation.js`, `js/topbar.js`, `js/ui.js`, `css/styles.css`, `DESIGN.md` (кегли), `tests/lecture-model.test.mjs`, `tests/lecture.test.mjs`, `tests/lecture-css.test.mjs`, `tests/navigation.test.mjs`, `tests/shell.test.mjs`, `tests/summary.test.mjs`, `tests/smoke.mjs`, `tests/css-structure.test.mjs` (если затронут), `design/specs/lecture-states-analyst.md`.

Не меняем: данные, пороги, ключи, облако, `admin/`, `worker/`, `backlog.json`, `design/` (кроме specs).

CSS: сохраняем scoped `.lec-*`/`.sum-*`; новые подклассы `lec-stage`, `lec-row__right--primary`, `lec-sheet__*`; не в конец файла; без `WAVE`/`PILOT`; `css-structure` зелёный.

## 14. Риски

1. `hasProgress` может открыть лекцию при незавершённой предыдущей: `locked = !lecture.unlocked`; тест закрытой — на чистом storage; менять `unlocked` — отдельная задача.
2. Светлая тема: в пересъёмке эталона; если отличается — правка токенов, не новая волна.
3. 320-кадры practice-done/complete: в пакете только 390; QA снимает 320 в фазе 1, DoD — 320 smoke.
4. Sheet text-actions: изменить `ui.js` аккуратно, не сломать другие модалки; тесты модалок.
5. `read` у locked: игнорируется, данные не чистим.
6. `best > 0`: выбран `Продолжить →`; если владелец захочет `Пройти` — копирайт-правка.

## 15. DoD

- AC-01…AC-22 с доказательствами (тест/кадр/лог).
- Фаза 1/2 отдельными релизами; `npm test`, `smoke`, `css:check`, `slop-audit`; baseline отдельным visual-коммитом.
- 390 все состояния; 320 locked/exam-open + smoke 320 всех; светлая в baseline.
- `lecture-states-skeptic.md` обновлён/принят; `-qa.md` после тестов.
