# ТЗ v0.3 — #98 «Мелкий техдолг: адреса провайдеров, мёртвый postForm, CI-гейт воркера»

Роль: аналитик (режим «один специалист»). Только исследование и ТЗ, код не менялся.
Дата: 2026-12-10. Код: `main` @ `f83e8ee` (v0.2 и ревью v0.2 закоммичены). Правки аналитика — только внутри этого файла.
Вход: issue #98, `docs/ARCH-REVIEW-2026-12-05.md` (§6 M9, §8 п.5–7), ревью v0.1 (`SPEC_RETURN`: 0 blocker / 3 high / 6 medium / 6 low)
и ревью v0.2 (`принять с правками`: V-01 high, V-02…V-04 medium, V-05…V-08 low) — `design/specs/98-skeptic.md`.

Статус: **v0.3 — правки V-01…V-08 внесены, к приёмке (`SPEC_FINAL`)**. Код и §4 не менялись.

## 0. Что изменилось в v0.2

| # | Находка скептика (severity) | Решение в v0.2 | Раздел |
|---|---|---|---|
| S-01 | 3 из 4 адресов не покрыты тестами (high) | R-07′ пинит **все четыре** адреса в конфиге **и** проверяет, что потребители берут их из конфига (нет литералов домена и путей); риск R7 → высокий | §5.1, §6 |
| S-02 | AC-11 невыполним: нет триггера `pull_request`; AC-10 обходится `continue-on-error` (high) | AC-10 — структурная проверка **без** «номер строки меньше» (наличие шага + отсутствие `continue-on-error`/`if:`); AC-11 — зелёный `workflow_dispatch` на `main`; негатив — однократно вручную (§7.3), результат строкой в #98, в AC не выносим. *В v0.3 порядок шагов возвращён машинно — см. V-04 в §0.3* | §7.3, §8 |
| S-03 | R-07 противоречит `?v=` (high) | R-07′ импортирует конфиг с версией из `index.html` (как `tests/explanation-phrase.test.mjs:47–56`) и проверяет, что импорты потребителей несут ту же версию; R3 переформулирован | §4.2, §5.1, §6 |
| S-04 | «Смена домена — правка одной строки» — ложь | Комментарий в `js/config.js` заменён на список синхронных мест | §4.2 |
| S-05 | 6 неточных ссылок «файл:строка» | Исправлены: `877`, `686`, `717–719`, git-таблица (`991ef36` — два плеча, `f72a5bd` — таймаут и `timeoutMs`), `app.js:110` + префикс `screens/`, `cloud.test.mjs:23–42` | §1.1, §2, §3, §5.3 |
| S-06 | Номера строк как адреса правок; нет счётчиков по шагам | Правки — по **якорям**; счётчики по шагам: Ш2 → 8 / 938, Ш3 → 9 / 939 | §4, §7, §8 |
| S-07 | M9 закрыт на треть, про `wrangler rollback` молчание | Записано явно: rollback-рунбук и post-deploy `/api/health` — **не в этом ТЗ**, отдельные пункты бэклога | §6 |
| S-08 | AC-12 ручной и глазами | Статическая проверка достижимости `config.js` в графе SW (AC-13) + один ручной офлайн-сценарий | §8 |
| S-09 | Ш4 «опция» → R-07…R-09 ничего не гейтят | **Решение лида: Ш4 обязателен**, входит в Ш3 | §4.6, §7 |
| S-10 | AC-6 зависит от точной редакции фразы | AC-6 — негативные grep по устаревшим формулировкам + `providers = [runJudge0, runProxy]` без номеров строк | §8 |
| S-11 | «Нулевой диф» неточен | «Диф поведения нулевой; +1 модуль на критическом пути, RUM `requests`/`transferBytes` +1» | §4 |
| S-12 | Версия нового импорта не проверяется | Проверка версии входит в R-07′ и AC-14 | §5.1, §8 |
| S-13 | ТЗ не запрещает «починить» `postForm` | Явный запрет: не исправлять и не оживлять, form-encoding Paiza — в воркере `worker/src/index.js:686` | §4.1 |
| S-14 | Три релиза на дифф ~40 строк | **Решение лида: два релиза** — Ш1 отдельно, Ш2+Ш3 вместе | §7 |
| S-15 | AC-9 ищет слово `PASS`, которого нет | AC-9: exit code 0 **и** пустой stdout | §8 |

### 0.1. Решения лида, зафиксированные в v0.2

1. `cloud.js` и `perf.js` **включаем** (без них DoD «один источник» не выполняется).
2. **Ш4 обязателен**: `runner.test.mjs` добавляется в `tests.yml`.
3. Релизов **два**: Ш1 (гейт деплоя) отдельно; Ш2+Ш3 (мёртвый код + конфиг + тесты) одним релизом.
4. M9 берём **частично**: `wrangler rollback` не тянем — записано как «не в этом ТЗ».
5. Негативная проверка гейта — **вручную один раз** (заведомо красный тест в ветке → деплой не идёт), результат строкой в #98; в AC не выносится.

### 0.2. Базовая линия (замерено аналитиком на `3e1c270`)

| Команда | Результат |
|---|---|
| `npm test` | exit 0, **936** строк `PASS` |
| `node tests/worker.test.mjs` | **88 / 88**, ~1,7 с |
| `node tests/runner.test.mjs` | **6 passed**, 0 failed |
| `node tests/cloud.test.mjs` | **32 / 32** |
| `npm run css:check` | exit 0; вывод **самого тула** пуст — проверено аналитиком: `node tools/css-baseline.mjs --check` → 0 строк stdout и stderr. Баннер `> java-quiz@1.0.0 css:check` печатает **npm**, к тулу он отношения не имеет; «тихий успех» самого тула — `tools/css-baseline.mjs:1037` |

### 0.3. Что изменилось в v0.3 (ревью v0.2 — «принять с правками»)

Только критерии приёмки и мелочи; код и §4 не менялись.

| # | Находка | Правка |
|---|---|---|
| V-01 [High] | AC-14 не может упасть: печатал `FAIL`, выходил с кодом 0 | В §8.1.2 добавлен `process.exit(ok ? 0 : 1)`; в AC-14 ожидание — «`FAIL` + exit 1» до правок, «`OK <версия>` + exit 0» после |
| V-02 [Medium] | AC-18 ждал `1`, а `grep -c 'runner.test.mjs'` даёт `2` (`name:` + `run:`) | AC-18 считает строку `run: node tests/runner.test.mjs` → `1`; отдельно сказано, что полный grep даёт 2 — это норма |
| V-03 [Medium] | AC-16 пуст по построению: `git diff --name-only` без базы на чистом дереве = 0 строк | База `origin/main...HEAD`; для незакоммиченного — `git status --porcelain` |
| V-04 [Medium] | AC-10 потерял машинную проверку порядка шагов (регресс к S-02) | Возвращён `awk '…{a=NR}…{b=NR} END{exit !(a&&b&&a<b)}'` вместе с прежними запретами `continue-on-error`/`if:` |
| V-05 [Low] | §5.3 преувеличивал покрытие R-03…R-06 | Сужено до R-04 (`:86`) + R-07′; R-03/R-05/R-06 адрес по константе не сверяют |
| V-06 [Low] | `sw.js:62–64` | Исправлено на `sw.js:63–65` |
| V-07 [Low] | `tools/css-baseline.mjs:1037` приписан баннеру npm | Разведено: баннер печатает npm, `:1037` — «тихий успех» самого тула |
| V-08 [Low] | «Ш1 версию клиента не поднимает» | Уточнено: `tools/release.mjs` бампает версию всегда; для Ш1 — ручной `git commit` + `push` |

## 1. Контекст

Задача не про UI; макета нет. Три мелких долга из ревью: захардкоженные адреса, мёртвый код
с будущим `ReferenceError`, деплой воркера без тестов. Issue: https://github.com/ward93-ux/java-quiz/issues/98
(`tech-debt`, `p3`, открыт). Владелец: ward93-ux.

### 1.1. Причина долга (проверено по git, ссылки исправлены по S-05)

| Коммит | Что сделал |
|---|---|
| `2849e6d` (0.180) | три провайдера **в клиенте** гонкой: Judge0 + Wandbox + Paiza |
| `991ef36` (0.183) | Wandbox/Paiza уехали за воркер-прокси; `runWandbox`/`runPaiza` удалены; **здесь же** появились два плеча `providers = [runJudge0, runProxy]` (`:209` уже в этом коммите); `postForm` осиротел |
| `f72a5bd` (0.184) | таймаут прокси 45 с + параметр `timeoutMs` у `postJson`. **Здесь же** в `postForm` `TIMEOUT_MS` заменён на несуществующий `timeoutMs` — это и есть будущий `ReferenceError` |

Проверено: `git show 991ef36^:js/runner.js` — `providers = [runJudge0, runWandbox, runPaiza]:242`,
`runPaiza` вызывает `postForm(PAIZA_CREATE, …):186`, глобалы `__RUNNER_PAIZA_*` читаются в `:17–18`.
`git show f72a5bd -- js/runner.js` — правка `postForm` с `TIMEOUT_MS` на `timeoutMs`.
`git show f72a5bd:js/runner.js | grep providers` → `209: [runJudge0, runProxy]` (уже было до коммита).

## 2. Факты и вердикты по пунктам issue

| Пункт issue | Факт в коде (файл:строка) | Вердикт | Что делать |
|---|---|---|---|
| **1.** Адреса провайдеров захардкожены | Judge0: `js/runner.js:6` (`JUDGE0_SUBMIT`), `:7` (`JUDGE0_STATUS`). Прокси: `js/runner.js:13` (`RUN_PROXY`). | **Подтверждено** | Прокси — в `js/config.js`; Judge0 оставить (issue прав: прямой путь обходит очередь). |
| **1а.** «смена провайдера = релиз» | Прокси-URL используется один раз (`js/runner.js:166`); домен воркера продублирован ещё в трёх местах клиента: `js/cloud.js:15` (`/api/progress`), `js/cloud.js:16` (`/api/remind`), `js/perf.js:4` (`/api/perf`). Вне клиента: `admin/admin.js:3`, `tools/notify.mjs:20`, мок `tools/css-baseline.mjs:769`, пин `tests/runner.test.mjs:53`. | **Уточнено** | В скоуп входят `cloud.js` и `perf.js` (решение лида). `admin/`, `tools/` — вне скоупа, но перечислены в комментарии конфига как «править синхронно». |
| **2.** Мёртвый `postForm` с `ReferenceError` | Объявление `js/runner.js:49–71`, вызовов **0**. Баг на `:51`: `setTimeout(…, timeoutMs)`, а `timeoutMs` — параметр соседнего `postJson` (`:22`); при вызове `ReferenceError` до первого `fetch`. Возник не при удалении Paiza, а в `f72a5bd` (§1.1). | **Подтверждено** | Удалить блок целиком. Не исправлять и не оживлять: form-encoding Paiza живёт в воркере (`worker/src/index.js:686`). |
| **3.** Комментарий «три провайдера» устарел | `js/runner.js:206–208`: «Три провайдера идут одновременно… Wandbox бывает медленным, Paiza — запасной». В клиенте `providers = [runJudge0, runProxy]` (`:209`) — **два запроса**; Wandbox и Paiza гоняются внутри воркера (`worker/src/index.js:867–877`), комментарий там честный: `:717–719` «Два провайдера одновременно». | **Уточнено** (не «устарел по числу», а «устарел по месту и роли») | Провайдеров **три**, но клиент делает два запроса, Wandbox/Paiza — за прокси, Paiza не «запасной». Готовая фраза — §3. |
| **3а.** Глобалы `__RUNNER_PAIZA_*` | `tests/runner.test.mjs:34–35`; читаются только `__RUNNER_POLL_*` (`js/runner.js:8–9`), `grep __RUNNER_PAIZA` по `js/` пуст. | **Подтверждено**; в issue строки 35–37 — сдвиг | Удалить 34–35; 32–33 оставить (рабочие). |
| **3б.** Полнота списка комментариев | Устарели также `js/runner.js:1` («Wandbox (резерв)»), `:12` («Резервные провайдеры…»), `:161` (комментарий про Paiza над `runProxy`), `tests/runner.test.mjs:1–2` (описывает несуществующий транспорт). | **Уточнено (список неполон)** | Правки §4.1, §4.4. |
| **4.** Деплой без тестов | `.github/workflows/deploy-worker.yml:20–64`: `checkout` → `setup-node` → «Проверить секреты» → «Собрать wrangler.toml» → `Deploy`. Шага с тестами нет. | **Подтверждено** | Добавить шаг (§4.5). |
| **4а.** «CI падает при красных тестах» | `tests/worker.test.mjs` есть в `tests.yml:49–50`, но `deploy-worker.yml` — отдельный workflow без `needs`, оба идут от одного пуша параллельно. | **Уточнено** | Гейт нужен в `deploy-worker.yml`, иначе тест не влияет на выкатку. |
| **4б.** Тесты раннера вне CI | `tests/runner.test.mjs` отсутствует в `tests.yml`; файл гоняется только `npm test` локально и `tools/release.mjs`. | **Новая находка** | Ш4 обязателен (решение лида): добавить в `tests.yml` (§4.6). |

### 2.1. Что не подтвердилось из формулировок v0.1/issue

- «Провайдеров не три» — неверно: их три, ошибка в другом (п.3).
- «Глобалы на строках 35–37» — фактически 34–35.
- «Деплой вообще без тестов» — тесты есть в CI, но не в цепочке выкатки.
- «Два плеча появились в `f72a5bd`» (ошибка v0.1) — появились в `991ef36`; `f72a5bd` добавил таймаут.

## 3. Уточнённая формулировка комментария (без изменений с v0.1; исправлена ссылка `877`)

Вместо `js/runner.js:206–208`:

```js
  /* Два плеча запускаются одновременно: Judge0 напрямую из браузера и наш
     Worker (/api/run). Внутри воркера своя гонка — Wandbox и Paiza стартуют
     вместе, выигрывает первый успешный. Итого три провайдера, но клиент
     делает два запроса.
     Ждём первый успешный ответ, а не перебираем по очереди: иначе проверка
     занимает до минуты. */
```

Правила для фразы: «три» относится к провайдерам, а не к запросам; Wandbox/Paiza явно
привязаны к воркеру; Paiza **не** «запасной» (`worker/src/index.js:867–877` — обе попытки
стартуют сразу); имя победителя клиенту не приходит — только в лог воркера
(`worker/src/index.js:877`: `const { provider, ...result } = raced`).

Смежные комментарии (без изменений с v0.1):

```js
/* js/runner.js:1–2 → */
/* Запуск Java-кода: Judge0 напрямую и наш Worker-прокси (внутри — Wandbox и Paiza).
   Код уходит на внешний сервер — не пиши туда ничего личного. */
```

```js
/* js/runner.js:12 → */
/* Wandbox и Paiza браузеру недоступны из-за CORS — их запускает наш Worker. */
```

```js
/* js/runner.js:161 → */
/* Прокси: один POST { source } → готовый результат. Гонку Wandbox/Paiza
   держит воркер, клиент её не видит. */
```

## 4. ТЗ: правки по файлам

**Диф поведения нулевой**: ни одна ветка (`runJudge0`, `runProxy`, `runJava`) не меняется.
Но `js/config.js` встаёт на критический путь загрузки (`index.html:224` → `app.js:2` → `perf.js`),
поэтому RUM-поля `requests`/`transferBytes` (`js/perf.js:43–44`) сдвинутся на +1 — ожидаемо,
порогов в CI нет.

**Адреса правок — якоря.** Номера в скобках — координаты на `3e1c270` только для навигации:
Ш2 удаляет 23 строки из `js/runner.js`, после него номера съезжают. Править по тексту, не по числам.

### 4.1. `js/runner.js`

| Якорь | Правка |
|---|---|
| шапка файла, первые две строки комментария (1–2) | заменить на §3 |
| комментарий `/* Резервные провайдеры вызываются через наш Worker… */` (12) | заменить на §3 |
| строка `const RUN_PROXY = "…";` (13) | удалить, вставить `import { RUN_PROXY_URL as RUN_PROXY } from "./config.js?v=0.253";` |
| блок `const postForm = async (url, fields) => { … };` — от объявления до `};` перед `const getJson` (49–71) | удалить целиком. **Не исправлять и не оживлять**: form-encoding Paiza — `worker/src/index.js:686` |
| комментарий `/* Paiza:create → id… */` над `const runProxy` (161) | заменить на §3 |
| блок `/* Три провайдера идут одновременно… */` (206–208) | заменить на §3 |
| `providers = [runJudge0, runProxy]` (209), строки 6–7, 8–9, 10, 11 | **не трогать** (Judge0, тест-глобалы, константы) |

### 4.2. `js/config.js` (новый файл)

Рядом с `js/cloud.js`, как просит issue. Только константы: файл импортируют браузер и Node-тесты.

```js
/* Адрес нашего Worker для клиента. Здесь только константы: файл импортируют
   и браузер, и Node-тесты, поэтому никакого состояния и обращений к глобальным
   объектам браузера. «Один источник» действует для клиента. При смене домена
   синхронно править: tools/css-baseline.mjs (urlPattern, иначе красный css:check),
   пин в tests/runner.test.mjs, admin/admin.js (отдельный релиз),
   tools/notify.mjs. Для сайта — worker/src/index.js (ALLOWED_ORIGINS). */

export const WORKER_ORIGIN = "https://java-quiz-sync.u-vouba.workers.dev";

export const RUN_PROXY_URL = `${WORKER_ORIGIN}/api/run`;
export const PROGRESS_URL = `${WORKER_ORIGIN}/api/progress`;
export const REMIND_URL = `${WORKER_ORIGIN}/api/remind`;
export const PERF_URL = `${WORKER_ORIGIN}/api/perf`;
```

Требования:
- имя `js/config.js` (по формулировке issue); `endpoints.js` отклонено — шире по смыслу;
- `?v=` внутри файла не ставить: версию задаёт импорт, её обновляет `tools/bump.mjs:19–36`;
- строки URL обязаны совпасть с текущими посимвольно (риск R1, AC-3);
- никаких `let`/`var`, `window`, `document`, `fetch` (AC-15) — иначе двойной экземпляр станет опасен;
- в тексте комментария **не писать** `window.` или `document.` с точкой: AC-15 ищет по буквальному
  совпадению и ложно краснеет (проверено на копии). Поэтому в шапке — «к глобальным объектам браузера».

### 4.3. `js/cloud.js` (правка без изменений с v0.1)

- Удалить строки 15–16 (два литерала), добавить в верхний блок импортов:
  `import { PROGRESS_URL as API_URL, REMIND_URL } from "./config.js?v=0.253";`
- Алиас `API_URL` сохраняет `js/cloud.js:35`; `REMIND_URL` используется в `js/cloud.js:61`.

### 4.4. `js/perf.js` и `tests/runner.test.mjs`

`js/perf.js`:
- удалить `const ENDPOINT = "…"` (4), добавить `import { PERF_URL } from "./config.js?v=0.253";`;
- заменить `ENDPOINT` → `PERF_URL` в местах использования (62, 65). Ветки `sendBeacon`/`fetch` не трогать.

`tests/runner.test.mjs`:
- шапка (1–2) — переписать честно: тест держит транспорт Judge0 (base64 + опрос) и контракт прокси;
  Wandbox/Paiza в клиенте не тестируются — они за воркером;
- блок `globalThis.__RUNNER_PAIZA_*` (34–35) — удалить; строки 32–33 оставить;
- `const PROXY = "…"` (53) **оставить**: это независимый эталон контракта, а не источник истины;
- добавить R-07′, R-08, R-09 (§5.1).

### 4.5. `.github/workflows/deploy-worker.yml` (без изменений с v0.1)

Шаг после `setup-node` (23–25) и до «Проверить секреты» (27):

```yaml
      - name: Тесты воркера
        run: node tests/worker.test.mjs
```

Почему безопасно: тест офлайновый (сеть подменена: `tests/worker.test.mjs:241, 324, 1253…`),
секретов не требует (`process.env` в тесте отсутствует), зависимостей нет — `npm ci` не нужен,
node 22 уже стоит, в `tests.yml:49` тот же тест на node 22 зелёный; прогон ~1,7 с.
Триггеры (`paths: worker/src/**`) **не меняем**.

### 4.6. `.github/workflows/tests.yml` — **обязательно** (S-09, решение лида)

Шаг после `worker.test.mjs` (49–50):

```yaml
      - name: runner.test.mjs
        run: node tests/runner.test.mjs
```

Без этого R-07…R-09 не гейтят ничего, кроме локального `npm test`/`tools/release.mjs`.

## 5. Тесты

### 5.1. Новое в `tests/runner.test.mjs` (R-07′ закрывает S-01 и S-03)

```js
const EXPECTED = {
  RUN_PROXY_URL: "https://java-quiz-sync.u-vouba.workers.dev/api/run",
  PROGRESS_URL: "https://java-quiz-sync.u-vouba.workers.dev/api/progress",
  REMIND_URL: "https://java-quiz-sync.u-vouba.workers.dev/api/remind",
  PERF_URL: "https://java-quiz-sync.u-vouba.workers.dev/api/perf",
};

/* Потребители: имена из конфига и пути, которых в файле быть не должно. */
const CONSUMERS = {
  "js/runner.js": { names: ["RUN_PROXY_URL"], paths: ["/api/run"] },
  "js/cloud.js": { names: ["PROGRESS_URL", "REMIND_URL"], paths: ["/api/progress", "/api/remind"] },
  "js/perf.js": { names: ["PERF_URL"], paths: ["/api/perf"] },
};

await test("R-07: четыре адреса в конфиге, потребители берут их оттуда, версия та же", async () => {
  const html = readFileSync(join(ROOT, "index.html"), "utf8");
  const version = html.match(/class="footer__version"[^>]*>([\d.]+)</)[1];

  /* Тот же специфаер, что у продакшн-модулей: импорт без ?v= создаёт
     второй экземпляр модуля (так уже лечили в tests/explanation-phrase.test.mjs:47–56). */
  const config = await import(`../js/config.js?v=${version}`);
  for (const [key, value] of Object.entries(EXPECTED)) {
    assert(config[key] === value, `${key}: ${JSON.stringify(config[key])}`);
  }

  const configSource = readFileSync(join(ROOT, "js/config.js"), "utf8");
  assert((configSource.match(/workers\.dev/g) || []).length === 1, "домен должен встречаться один раз");

  for (const [file, { names, paths }] of Object.entries(CONSUMERS)) {
    const source = readFileSync(join(ROOT, file), "utf8");
    assert(!source.includes("workers.dev"), `${file}: остался литерал домена`);
    /* Путь в комментарии — не литерал: в комментарии §3 «(/api/run)» упоминается
       намеренно. Ловим только строковый литерал в кавычках. */
    for (const path of paths) assert(!source.includes('"' + path + '"'), `${file}: остался литерал ${path}`);
    assert(source.includes('from "./config.js?v=' + version + '"'), `${file}: импорт без ?v=${version}`);
    for (const name of names) assert(source.includes(name), `${file}: не использует ${name}`);
  }
});

await test("R-08: мёртвого postForm нет", () => {
  assert(!/\bpostForm\b/.test(source), "postForm вернулся");
});

await test("R-09: у каждого тест-глобала есть читатель", () => {
  const self = readFileSync(fileURLToPath(import.meta.url), "utf8");
  const knobs = [...self.matchAll(/globalThis\.(__RUNNER_[A-Z_]+__)/g)].map((match) => match[1]);
  assert(knobs.length > 0, "не нашёл ни одного тест-глобала");
  for (const knob of knobs) assert(source.includes(knob), `${knob} никто не читает`);
});
```

`readFileSync`, `join`, `ROOT`, `fileURLToPath`, `source` в файле уже есть (1–9).
Отдельный R-10 **не** заводим: версия и четыре адреса — часть R-07 (S-03).

### 5.2. Поправить (без изменений с v0.1)

- шапка `tests/runner.test.mjs:1–2`;
- удалить `tests/runner.test.mjs:34–35`.

### 5.3. Что может сломаться (цепочка исправлена по S-05)

| Проверка | Почему под угрозой | Признак поломки |
|---|---|---|
| R-04 (`tests/runner.test.mjs:86`) | сверяет `String(url) === PROXY` — единственный тест с посимвольной проверкой адреса; R-03/R-05/R-06 отвечают на любой URL (catch-all), поэтому смену адреса ловит R-04 и R-07′ | `не было запроса к прокси` / `unexpected <url>` |
| `npm run css:check` | `tools/css-baseline.mjs:769` перехватывает **точный** `urlPattern` `/api/run`, обработчик — `:681` (`includes("/api/run")`) | запрос уходит в реальную сеть → `.ds` не появляется → падение по таймауту 20 с |
| `tests/cloud.test.mjs`, `tests/srs.test.mjs` | импортируют `cloud.js` без `?v=`; специфаер `storage.js` тест выравнивает сам (`tests/cloud.test.mjs:23–42`), про `config.js` такой логики нет | ломается только если в конфиге появится состояние |
| `tests/worker.test.mjs` | от клиента не зависит; новый шаг просто прогоняет его | `88 / 88` → падение блокирует деплой (цель) |
| `npm test` | `runner.test.mjs` в списке есть; новых файлов не добавляем | счётчик `PASS` по шагам (§8) |
| Service worker | прекеш строится обходом графа импортов (`sw.js:49–61`), ошибки сбора глушатся (`:63–65`). Цепочка: `index.html:224` → `app.js:2` (`perf.js`) и `app.js:110` → `screens/practice.js:14,44` → `screens/task-session.js:40` → `screens/task-check.js:13` → `runner.js` → `config.js`. Проверено скриптом: 65 модулей, `runner.js` достижим | если `config.js` выпадет из графа — молча не попадёт в кэш (AC-13) |
| `tools/bump.mjs` | `walkJs` (`:19–24`) обходит `js/`, регулярка (`:29`) переписывает `from "./config.js?v=…"` | после `npm run release` версия импорта не обновилась → двойной кэш |

Отдельно: `package.json` **не** правим (новых тест-файлов нет), поэтому список тестов не разъезжается.

## 6. Риски и что НЕ трогаем

| # | Риск | Вероятность | Что делаем |
|---|---|---|---|
| R1 | URL после рефакторинга отличается на символ (слэш, `http`, поддомен) → реальная сеть в `css:check` | средняя | строку не «улучшать»; AC-3 (посимвольно) + AC-12 (сцепка с моком) |
| R2 | `config.js` не попал в прекеш → офлайн-ломается | низкая | граф статический; AC-13 + ручной офлайн-сценарий (AC-17) |
| R3 | Двойной экземпляр модуля в Node-тестах | **неизбежен** при импорте без `?v=` | безвреден, пока в конфиге только константы; R-07′ и `tests/cloud.test.mjs:23–42` берут тот же специфаер, что продакшн-модуль |
| R4 | Новый шаг деплоя флейкует и блокирует выкатку | низкая | тест офлайн, 88/88 локально и в `tests.yml` на node 22 |
| R5 | Кто-то «заодно» утащит в конфиг Judge0 | средняя | Judge0 — вне скоупа: прямой адрес нужен для обхода очереди; AC-2 |
| R6 | `admin/admin.js:3` остаётся с литералом и выглядит незакрытым | средняя | зафиксировано: админка — отдельный релиз (`?v=admin-3`); перечислена в комментарии конфига |
| R7 | **Опечатка в `PROGRESS_URL`/`REMIND_URL`/`PERF_URL` проходит весь автослой** (до v0.2 эти три адреса не проверялись ничем; `cloud.test.mjs` проверяет логику, не URL; `js/perf.js` не импортируется ни одним тестом) | **высокая** (без R-07′) | R-07′ пинит все четыре адреса и требует, чтобы потребители брали их из конфига; закрывается вместе с S-01 |
| R8 | Смена домена **сайта** (не воркера) | низкая | CORS воркера привязан к `DEFAULT_ORIGIN`/`ALLOWED_ORIGINS` (`worker/src/index.js:30–40`) — при смене домена сайта править и там; в этом ТЗ домен не меняется, записано в комментарии конфига |

**НЕ трогаем:**

- `worker/src/index.js` — логика гонки, лимиты, формат ответа;
- `admin/`, `tools/notify.mjs`, `tools/css-baseline.mjs` — вне клиента; мок `:769` обязан остаться с прежним URL;
- триггеры `deploy-worker.yml`, `[vars] BUILD`, `wrangler.toml`, D1, крон;
- `package.json`, `sw.js`, `index.html` — правок не требуется;
- поведение `runJava`: два плеча, таймауты 20/45 с, тексты ошибок, `kind`;
- известный предсуществующий нюанс: при полном провале `runJava` отдаёт `results[0]` (например,
  ошибку компиляции одного провайдера), а не агрегирует — отдельная задача при желании;
- **M9 частично** (решение лида): post-deploy smoke `/api/health` и `wrangler rollback`-рунбук
  из `docs/ARCH-REVIEW-2026-12-05.md:162–167` — **не в этом ТЗ**, отдельные пункты бэклога;
- протухший пин `?v=0.170` в `tests/home-hero.test.mjs:41–45` — отдельная уборка, не здесь.

### 6.1. Ветки поведения (не меняются, проверить на регрессе)

| Ветка | Ожидание после правок |
|---|---|
| Успех Judge0 | результат от `runJudge0`, прокси-запрос игнорируется по `settled` |
| Judge0 в очереди (status 1/2) | ответ даёт прокси (`tests/runner.test.mjs` R-04) |
| Прокси 503 / `error: busy` | `RunnerError.kind === "busy"`, текст «перегружен» (R-05) |
| Ошибка компиляции от прокси | `ok: false, kind: "compile"` (R-06) |
| Нет сети | `kind === "offline"`, текст из `js/runner.js:203` |
| Смена домена воркера | правка `js/config.js` + 4 синхронных места из комментария |
| Красный `tests/worker.test.mjs` | деплой не выполняется (проверяется однократно, §7.3) |

## 7. Шаги и релизы

**Два релиза** (решение лида): Ш1 отдельно; Ш2+Ш3(+Ш4) одним.

| Шаг | Содержимое | Файлы | Ожидаемо после |
|---|---|---|---|
| **Ш1. CI-гейт** | шаг «Тесты воркера» до секретов и `Deploy` | `.github/workflows/deploy-worker.yml` | job зелёный, `88 / 88` (AC-10, AC-11) |
| **Ш2. Мёртвый код и комментарии** | `postForm`, `__RUNNER_PAIZA_*`, шапка теста, комментарии §3; R-08, R-09 | `js/runner.js`, `tests/runner.test.mjs` | `node tests/runner.test.mjs` → **8 passed**; `npm test` → **938** PASS |
| **Ш3. Конфиг адресов** | `js/config.js` + импорты в `runner.js`/`cloud.js`/`perf.js`; R-07′; Ш4 — `runner.test.mjs` в `tests.yml` | +`js/config.js`, 4 файла, `tests.yml` | **9 passed**, **939** PASS; AC-1…AC-9 и AC-12…AC-18 зелёные (AC-10, AC-11 — уже после Ш1) |

Правила:
- Ш3 ветвится от Ш2 (или от `main` после вливания Ш2) и **ребейзится**; правки — по якорям §4, не по номерам;
- внутри Ш3 порядок: создать `js/config.js` → `runner.js` → `perf.js` → `cloud.js` (от механического к данным);
  после каждого файла — `node tests/runner.test.mjs` и `node tests/cloud.test.mjs`;
- цена двух релизов: 2× (`tools/bump.mjs` + `npm test` + push + проверка живой версии);
- **версия на Ш1:** `tools/release.mjs` бампает версию клиента **всегда** (bump безусловный),
  поэтому если Ш1 выкатывать им — версия поднимется и сайт передеплоится. Это безвредно, но
  «версию не поднимаем» неверно: для Ш1 проще ручной `git commit` + `git push` без bump;
- откат: Ш3 откатывается одним revert (4 файла + новый), Ш1 — отдельным revert workflow.

### 7.3. Однократная негативная проверка гейта (после Ш1, вне AC)

Делается **один раз**, результат — строкой в #98. `gh` на машине нет — через UI Actions.

1. Ветка от `main`, ломаем **только тест** (воркер не трогаем):
   `git switch -c gate-check/98 && printf '\nprocess.exitCode = 1;\n' >> tests/worker.test.mjs && git commit -am "test: намеренно красный тест для проверки гейта #98" && git push -u origin gate-check/98`
2. Actions → **deploy-worker** → **Run workflow** → Branch: `gate-check/98` → Run.
3. Ожидаемо: job **красный** на шаге «Тесты воркера»; шаги «Проверить секреты», «Собрать wrangler.toml»,
   `Deploy` — skipped; в Cloudflare нового деплоя нет.
4. Удалить ветку (`git push origin --delete gate-check/98`), локальную тоже.
5. В #98: дата, ссылка на run, «job failed на шаге Тесты воркера, Deploy skipped».
6. Если гейт **не** сработал — стоп релиза, разбор: `continue-on-error`, `if:`, переименование шага.

Границы риска: dispatch идёт с секретами репозитория, но ветка отличается от `main` только строкой
в тесте — даже при ошибочном проходе задеплоился бы идентичный код воркера.

### 7.4. Чек-лист перед выпуском (после Ш3, вручную)

1. `node tools/css-baseline.mjs --check` — **exit 0 и ноль строк вывода** (единственный сторож сцепки конфига с моком; `npm run` добавляет баннер, на него не смотреть).
2. Прод: практика → задача → «Проверить» → приходит diff, а не «Сервер перегружен».
3. Telegram: изменить прогресс → перезагрузить → прогресс на месте (`/api/progress` не покрыт тестами).
4. DevTools → Network: ровно один `js/config.js?v=<версия>`; `POST /api/perf` на прежний адрес (оба пути `sendBeacon`/`fetch`).
5. DevTools → Application → Cache Storage: `js/config.js?v=<версия>` в кэше; offline → задача → «Нет сети…».
6. Actions → deploy-worker → Run workflow (main): job зелёный, шаг «Тесты воркера» в логе выше `Deploy`.
7. `node tests/worker.test.mjs` → 88/88; `node tests/runner.test.mjs` → ожидаемый счётчик шага; `node tests/cloud.test.mjs` → 32/32.

## 8. Критерии приёмки

Все команды — из корня репозитория. «До» — состояние на `3e1c270`.

| # | Критерий | Проверка → ожидание |
|---|---|---|
| AC-1 | Один источник адреса воркера в клиенте | `grep -rl "workers.dev" js/*.js js/screens/*.js` → до: `js/cloud.js`, `js/perf.js`, `js/runner.js`; после: только `js/config.js` |
| AC-2 | Прямые адреса Judge0 сохранены | `grep -c "ce.judge0.com" js/runner.js` → `2` |
| AC-3 | Резолв всех четырёх адресов не изменился | `node --input-type=module -e 'const c=await import("./js/config.js");console.log(c.RUN_PROXY_URL,c.PROGRESS_URL,c.REMIND_URL,c.PERF_URL)'` → одна строка из четырёх URL в порядке RUN, PROGRESS, REMIND, PERF, ровно как в `EXPECTED` из R-07′ |
| AC-4 | `postForm` удалён | `grep -rn postForm js/ tests/` → пусто, exit 1 |
| AC-5 | Мёртвые глобалы удалены | `grep -rn __RUNNER_PAIZA js/ tests/` → пусто, exit 1 |
| AC-6 | Комментарии не врут (S-10) | `grep -nF -e 'Wandbox (резерв)' -e 'Wandbox бывает медленным' -e 'Paiza — запасной' -e 'Три провайдера идут одновременно' -e 'Paiza:create → id' js/runner.js tests/runner.test.mjs` → пусто, exit 1 (до Ш2 находит 4 строки — проверено). Без `-i`: BSD grep не складывает регистр кириллицы, поэтому фразы — в точной редакции. Отдельно `grep -c 'providers = \[runJudge0, runProxy\]' js/runner.js` → `1` |
| AC-7 | Счётчик тестов раннера по шагам | `node tests/runner.test.mjs` → последняя строка Ш2: `8 passed, 0 failed`; Ш3: `9 passed, 0 failed` |
| AC-8 | Счётчик автослоя по шагам (ловит тихий пропуск) | `npm test > /tmp/t98.log 2>&1`, затем `grep -c '^PASS' /tmp/t98.log` → до: `936`; Ш2: `938`; Ш3: `939` |
| AC-9 | CSS-эталон без дрейфа (S-15) | `node tools/css-baseline.mjs --check` → **exit 0 и 0 строк вывода** (проверено: и stdout, и stderr пусты; `tools/css-baseline.mjs:1037` — «тихий успех»). Через `npm run css:check` в выводе будет баннер npm — смотреть на него не надо. При расхождении — `printDiffs` и exit 1 |
| AC-10 | Гейт на месте, не обходится и стоит выше деплоя (S-02, V-04) | `test "$(grep -c 'run: node tests/worker.test.mjs' .github/workflows/deploy-worker.yml)" = 1 && ! grep -q 'continue-on-error' .github/workflows/deploy-worker.yml && ! grep -qE '^[[:space:]]+if:' .github/workflows/deploy-worker.yml && grep -q 'npx --yes wrangler@4 deploy' .github/workflows/deploy-worker.yml && awk '/run: node tests\/worker.test.mjs/{a=NR} /name: Deploy/{b=NR} END{exit !(a&&b&&a<b)}' .github/workflows/deploy-worker.yml` → exit 0 (проверено: «до» exit 1, `a` нет). Порядок проверяется по смещению строк — это безопасно, потому что `continue-on-error` и `if:` запрещены отдельно |
| AC-11 | Гейт исполняется и стоит до деплоя (поведенчески) | Actions → deploy-worker → **Run workflow** (ветка `main`) → job зелёный; в логе шаг «Тесты воркера» → `88 / 88` и он выше шагов «Проверить секреты» / «Собрать wrangler.toml» / `Deploy`. Это реальный деплой текущего `main` — код тот же |
| AC-12 | Конфиг сцеплен с моком `css:check` (R1) | `node --input-type=module -e 'import fs from "node:fs"; const m = await import("./js/config.js"); const pats=[...fs.readFileSync("tools/css-baseline.mjs","utf8").matchAll(/urlPattern:\s*"([^"]+)"/g)].map(x=>x[1]); if(!pats.includes(m.RUN_PROXY_URL)){console.log("FAIL",pats);process.exit(1)} console.log("OK",m.RUN_PROXY_URL)'` → `OK https://…/api/run` |
| AC-13 | `config.js` достижим статическим графом SW (S-08) | скрипт §8.1.1 → `OK: 65+ модулей, js/config.js достижим`; до правок — `FAIL: js/config.js не достижим` (проверено: сейчас 65 модулей, `runner.js` достижим) |
| AC-14 | Версии импортов конфига совпадают с `index.html` (S-12, V-01) | скрипт §8.1.2 → **до Ш3:** `FAIL [] vs 0.253` и **exit 1** (проверено); **после:** `OK <версия>` и **exit 0**. Смотреть код возврата, а не только текст |
| AC-15 | Конфиг без состояния (S-03) | скрипт §8.1.3 → `OK: только константы`; проверено на копиях: `let x` ловится, комментарий без `window.`/`document.` — не ложно |
| AC-16 | Диапазон диффа (ничего лишнего) | после коммитов: `git diff --name-only origin/main...HEAD`; до коммита: `git status --porcelain` (имена файлов). В обоих случаях вывод ⊆ {`js/config.js`, `js/runner.js`, `js/cloud.js`, `js/perf.js`, `tests/runner.test.mjs`, `.github/workflows/deploy-worker.yml`, `.github/workflows/tests.yml`}; пустой вывод — тоже OK. Без базы критерий пуст по построению (V-03) |
| AC-17 | Офлайн не сломан | статическая часть — AC-13; ручной сценарий: DevTools offline → задача практики → сообщение «Нет сети: запустить Java в браузере нельзя…» (`js/runner.js:203`) |
| AC-18 | Гейт для раннера в CI (S-09, V-02) | `grep -c 'run: node tests/runner.test.mjs' .github/workflows/tests.yml` → `1` (полный `grep -c 'runner.test.mjs'` даст `2` — строки `name:` и `run:`, это норма, ожидать `1` нельзя); в run workflow `tests` шаг присутствует и зелёный |

Негативная проверка «красный тест блокирует деплой» — **не AC**, а однократная ручная процедура §7.3
с записью результата в #98 (решение лида).

### 8.1. Скрипты для AC-13, AC-14, AC-15 (запускать из корня репозитория)

**8.1.1. Достижимость `js/config.js` в графе импортов (AC-13).** Повторяет обход `sw.js:49–61`.

```bash
node --input-type=module -e '
import { readFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
const seen = new Set(["js/app.js"]); const queue = ["js/app.js"];
while (queue.length) {
  const file = queue.pop().split("?")[0];
  if (!existsSync(file)) continue;
  for (const m of readFileSync(file, "utf8").matchAll(/(?:from|import)\s*["\x27]([^"\x27]+)["\x27]/g)) {
    if (!m[1].startsWith(".")) continue;
    const p = new URL(m[1].split("?")[0], pathToFileURL(process.cwd() + "/" + file)).pathname.replace(process.cwd() + "/", "");
    if (!seen.has(p)) { seen.add(p); queue.push(p); }
  }
}
const ok = [...seen].some((p) => p.endsWith("js/config.js"));
console.log(ok ? `OK: ${seen.size} модулей, js/config.js достижим` : `FAIL: js/config.js не достижим (${seen.size} модулей)`);
process.exit(ok ? 0 : 1);'
```

**8.1.2. Версии импортов конфига (AC-14).** Три потребителя, три вхождения `config.js?v=`,
все равны версии из подвала `index.html`. Скрипт **выставляет код возврата** (V-01): без этого
`FAIL` печатался, а exit был 0.

```bash
node -e 'const fs=require("fs");const v=fs.readFileSync("index.html","utf8").match(/footer__version[^>]*>([\d.]+)</)[1];const s=["js/runner.js","js/cloud.js","js/perf.js"].map(f=>fs.readFileSync(f,"utf8")).join("");const h=[...s.matchAll(/config\.js\?v=([\d.]+)/g)].map(m=>m[1]);const ok=h.length===3&&h.every(x=>x===v);console.log(ok?"OK "+v:"FAIL "+JSON.stringify(h)+" vs "+v);process.exit(ok?0:1)'
```

Проверено на `f83e8ee`: `FAIL [] vs 0.253`, **exit 1**. После Ш3 — `OK <версия>`, exit 0.

**8.1.3. Конфиг без состояния (AC-15).** Комментарии тоже проверяются: поэтому в шапке конфига
и нет `window.`/`document.` с точкой (иначе ложное срабатывание — проверено).

```bash
node -e 'const fs=require("fs"); if(!fs.existsSync("js/config.js")){console.log("FAIL: нет js/config.js");process.exit(1)}
const s=fs.readFileSync("js/config.js","utf8");
const bad=[/^[ \t]*(let|var) /m, /\bwindow\./, /\bdocument\./, /\bfetch\(/].filter((re)=>re.test(s)).map(String);
console.log(bad.length===0?"OK: только константы":"FAIL: "+bad.join(", "));
process.exit(bad.length===0?0:1)'
```

Проверено на копиях: чистый файл → `OK: только константы`, exit 0; файл с `let x = 1;` → `FAIL: /^[ \t]*(let|var) /m`, exit 1.

Три скрипта на `f83e8ee`: 8.1.1 → `65 модулей, runner.js достижим, config.js нет`, exit 1;
8.1.2 → `FAIL [] vs 0.253`, **exit 1**; 8.1.3 → `FAIL: нет js/config.js`, exit 1. То есть «до» они
красные по делу, а не по синтаксису.

## 9. Открытые вопросы

1. **Кто и когда делает негативную проверку гейта** (§7.3): по умолчанию — разработчик сразу после
   вливания Ш1, результат в #98. Если лид делает сам — подтвердить.
2. **Бэклог M9-остатка**: завести отдельными пунктами «post-deploy smoke `/api/health`» и
   «`wrangler rollback` в runbook» (сейчас зафиксировано как «не в этом ТЗ»)?
3. **`tests.yml` как required check**: branch protection не проверялась. Если `tests` не обязателен,
   ценность Ш4 падает до «видно в PR, но merge не блокирует». Проверяет лид.
4. **Протухший пин `?v=0.170`** в `tests/home-hero.test.mjs:41–45` — чинить отдельной задачей или
   попутно в Ш3? Рекомендация аналитика: отдельной (вне скоупа #98).

## 10. Версия

- **v0.3** / 2026-12-10 / аналитик / правки по ревью v0.2 («принять с правками»): V-01…V-08, см. §0.3.
  Изменены: титул и статус, §0.3 (новый), §0.2 (баннер npm), §5.3 (R-04, `sw.js:63–65`), §7 (bump у Ш1),
  §8 (AC-10, AC-14, AC-16, AC-18), §8.1.2 (код возврата), §10.
  **Код и §4 не менялись.**
- **v0.2** / 2026-12-10 / аналитик / правки по ревью v0.1 (S-01…S-15) и решениям лида (§0.1).
- v0.1 / 2026-12-10 / аналитик / первая версия: факты, правки, тесты, риски.

Код не менялся, коммитов от аналитика нет, issue #98 не закрывался, секреты не печатались.
