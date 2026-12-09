# Фичи Java Time — реестр

Обновлено 9 декабря 2026, версия приложения **0.251**. Один список: что умеет
приложение, где это лежит, в каком состоянии и чем проверено.

**Статусы:** `готово` — работает в проде и покрыто проверками; `в работе` — есть
задача и макет/ТЗ; `план` — задача есть, кода нет; `выкл` — код есть, но выключено.

**Правило:** новая фича — новая строка. Меняется поведение — правится «Что».
Ссылка на тест обязательна: описание без проверки расходится с кодом.

## Обучение

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| Лекции | 6 лекций, 20 тем, конспект с блоками | `js/screens/lecture.js`, `js/lecture-model.js`, `js/data.js`, `js/lectures.js` | готово (0.213) | `lecture.test`, `lecture-model`, `lecture-css` |
| Конспект / итоги | сводка лекции, маршрут дальше | `js/screens/summary.js` | готово | `summary.test` |
| Экран лекции | 4 карточки, 4 шага, состояния, guard конспекта, 320 | `js/screens/lecture.js`, `js/lecture-model.js`, `css/styles.css` | готово (0.191) | `lecture-model`, `lecture-css`, `summary`, `smoke` |
| Квиз | 178 вопросов, разбор ответа, серии | `js/screens/quiz.js`, `js/quiz-flow.js` | готово (0.215) | `quiz.test`, `quiz-flow`, `quiz-css` |
| Реестр экранов | единый render/nav/explanation/restore, 864 теста | `js/screen-registry.js`, `js/app.js`, `js/events.js` | готово (0.217) | `screen-registry`, smoke |
| Вывод задачи | превью, оверлей, копирование вынесены из practice.js | `js/screens/task-output.js` | готово (0.218) | smoke |
| Результат проверки | missingCode, diff, ошибки вынесены | `js/screens/task-result.js` | готово (0.219) | tests, smoke |
| Проверка задачи | runTaskCheck, pending/error/success вынесены | `js/screens/task-check.js` | готово (0.220) | tests, smoke |
| Хаб практики | списки/фильтры/фокус вынесены | `js/screens/practice-hub.js` | готово (0.222) | practice-hub, smoke |
| Task-session | редактор, входы/выходы, действия, проверка | `js/screens/task-session.js`, `practice.js` | готово (0.223) | tests, smoke |
| RUM | `/api/perf`, D1 `perf_events`, тестовые замеры отделены | `worker/src/index.js`, `js/perf.js` | готово (0.226) | worker, smoke |
| TTI | baseline 2.77 с; warm RUM 43–307 мс; cold-наблюдение открыто | `docs/performance-baseline.md` | P2-наблюдение (0.226) | manual |
| Практика-веха | первая практика между 04 и 05, hero 05 | `js/screens/home.js`, `css/styles.css` | готово (0.228) | home-hero, smoke |
| Результат | итог, протокол, разбор ошибок | `renderResult` в `js/screens/quiz.js` | готово | `result.test` |
| Экзамен | порог 75 %, разблокирует практику и «Разбор» | `js/screens/quiz.js` (`state.exam*`) | готово | `quiz.test`, `result.test` |
| SRS вопросов | интервалы 1→3→7→21→60, карточка «пора повторить» | `js/storage.js`, `js/screens/quiz.js` | готово | `srs.test` |

## Практика

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| Задачи практики | 34 задачи, редактор, проверка по выводу | `js/screens/practice.js`, `js/practice.js`, `js/task-editor.js` | готово (0.227) | `practice-task.test`, `practice-task-css`, `check.test` |
| Панель вставки | символы только при фокусе в коде; подсказка переноса убрана | `js/task-editor.js`, `js/screens/practice.js`, `css/styles.css` | готово (0.193) | `practice-task-css`, `smoke` |
| P0 результата | результат сам в видимой зоне; превью 8 строк + «Показать всё» | `js/screens/practice.js`, `css/styles.css` | готово (0.195) | `practice-task-css`, `smoke` |
| Следующая задача | «Дальше» — следующая нерешённая в контексте; task→task | `js/app.js`, `js/events.js`, `js/practice-state.js`, `js/screens/practice.js` | готово (0.197) | `practice-hub`, `smoke` |
| Строка результата | 64 px, статус, действия, панель, stale, 320 | `js/screens/practice.js`, `css/styles.css` | готово (0.200) | `practice-task-css`, `smoke` |
| Выход из результата | topbar «Выйти», «К практике» в шапке панели, один статус, draft flush | `js/app.js`, `js/events.js`, `js/screens/practice.js`, `css/styles.css` | готово (0.205) | `practice-task-css`, `smoke` |
| Fullscreen-выход | в fullscreen topbar «Свернуть», затем «Выйти» | `js/app.js`, `js/task-editor.js` | готово (0.206) | `smoke` |
| Один редактор | «К задаче» + «Условие» в topbar, без ⤢, ошибки к коду/строке | `index.html`, `js/app.js`, `js/task-editor.js`, `js/screens/practice.js`, `css/styles.css` | готово (0.207) | `practice-task-css`, `smoke` |
| Стабилизация | шапка, full-вывод, бренд, «не сохранено», guards | `js/app.js`, `js/events.js`, `js/screens/practice.js`, `js/storage.js`, `js/lecture-state.js` | готово (0.208) | `smoke` |
| Runtime 0.207 | редактор, условие, full-вывод, history back | `tests/smoke.mjs` | готово (0.209) | `smoke` |
| Контракт курса | manifest, next lecture, canonical practice 9, валидатор дублей | `js/course-manifest.js`, `js/screens/lecture.js`, `js/practice-state.js` | готово (0.210) | `course-manifest` |
| Облачная очередь | queued-слот, pending до последнего снимка, повтор после in-flight | `js/cloud.js` | готово (0.211) | `cloud` |
| Сброс | resetAt как поколение; офлайн-снимок не отменяет reset; clearAll при remote reset | `js/cloud.js`, `js/cloud-setup.js`, `worker/src/index.js`, `js/storage.js` | готово (0.212) | `cloud`, `worker`, `srs` |
| Full-вывод и условие | full-экран вывода, копирование, панель условия | `js/screens/practice.js`, `css/styles.css` | готово (0.201) | `practice-task-css`, `smoke` |
| Номера строк | жёлоб 30/26, active/error, компиляция, тап по номеру | `js/task-editor.js`, `js/screens/practice.js`, `css/styles.css` | готово (0.203) | `practice-task-css`, `smoke` |
| Подсветка и fullscreen | Java-токены, fullscreen без условия/заголовка | `js/code-highlight.js`, `js/task-editor.js`, `css/styles.css` | готово (0.203) | `code-highlight`, `practice-task-css` |
| Первая практика | блок из 10 задач после лекции 4, 6 обязательных | `js/practice-blocks.js`, `js/screens/block.js` | готово | `practice-block.test` |
| Запуск кода | Judge0 → прокси → Wandbox/Paiza, кириллица, ошибки javac | `js/runner.js`, `js/compile-hints.js`, воркер `/api/run` | готово | `runner.test`, `compile-hints`, `worker.test` |
| Хаб практики | два контекста, сводка, чипы, «Продолжить», секции, строка-блок | `js/screens/practice.js`, `js/practice-state.js`, `css/styles.css` | готово (0.190) | `practice-hub.test`, `smoke` |
| SRS задач | 3/7/14/30, провал → завтра, подсказка/решение не засчитываются | `js/practice-srs.js`, `js/storage.js` | готово (0.190) | `practice-srs.test`, `practice-task.test` |
| Навигация практики | контексты, история, возврат с фокусом, reload, BackButton | `js/app.js`, `js/events.js`, `js/navigation.js` | готово (0.190) | `navigation.test`, `smoke` |
| Задачи «с нуля» | новые типы заданий | — | план (#86) | — |
| QA-трек | Git, API, UI, SQL, CI | — | план (#49) | — |

## «Разбор»

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| Хаб | «5 минут сегодня», разделы, подсказка | `js/screens/explanation.js` | готово | `explanation.test` |
| Термины | 95 терминов, наборы | `js/explanation-content.js` | готово | `explanation.test` |
| Код | 15 сниппетов, режимы «Вывод» и «По строкам» | `js/screens/explanation-code.js`, `js/explanation-code-flow.js` | готово | `explanation-code.test` |
| Фразы | 59 фраз, ситуации и карточки | `js/screens/explanation-phrase.js` | готово | `explanation-phrase.test` |
| Смешанная сессия | 3 термина + 1 код + 3 ситуации | `js/screens/explanation-mixed.js` | готово | `explanation-mixed.test` |
| SRS «Разбора» | 1→3→7→21→60, ошибка +10 минут | `js/explanation-srs-state.js` | готово | `explanation-srs.test` |
| Типографика «Разбора» | 16/14/11, код 12; квиз — scoped | `css/styles.css` | готово (0.194) | `quiz-css`, `smoke` |
| Preview | `?preview=razbor\|code\|phrases` без записи прогресса | `js/app.js` | готово | `explanation*.test` |

## Прогресс и данные

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| Экран прогресса | сводка, темы, карта активности | `js/screens/progress.js`, `js/progress-model.js` | готово | `progress-model`, `progress-css` |
| Дневная активность | серия дней, дневная цель | `js/progress-model.js`, `js/storage.js` | готово | `progress-model` |
| Облако | синхронизация снапшота через Telegram | `js/cloud.js`, `js/cloud-setup.js`, воркер `/api/progress` | готово | `cloud.test`, `worker.test` |
| Защита прогресса | баннер, копия битого блоба, запрет пустого пуша | `js/storage.js`, `js/app-shell.js` | готово (0.185) | `storage.test`, `shell.test` |
| Дневной план и серия | план на день, серия | — | план (#47) | — |

## Платформа

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| PWA / офлайн | манифест, service worker, кэш | `sw.js`, `manifest.webmanifest` | готово | `smoke`, `shell.test` |
| Тема | авто / светлая / тёмная, без вспышки | `js/theme.js`, `js/app-shell.js` | готово | `tokens.test`, `smoke` |
| Telegram Mini App | тема, safe-area, fullscreen | `js/telegram.js`, `js/app-shell.js` | готово (0.235) | `shell.test` |
| Fullscreen H2 | brandline 32 на home/lecture/progress; compact 44 только у задачи в режиме кода; 12 экранов без своего хрома (`H2_BARE_SCREENS`); подписи контекста в результате и «Разборе»; splash A2 без имени, min 1300 мс | `js/h2.js`, `js/splash.js`, `js/theme.js`, `js/telegram.js`, `js/app.js`, `css/styles.css` | готово (0.251) | `h2.test`, `h2:headless`, `splash:headless`, `smoke` |
| Практика по лестнице | разминка → собери метод → найди баг; 34 задачи, лестница по лекциям 3–6 и уровню 2 | `js/practice.js`, `js/practice-blocks.js` | готово (0.245) | `practice-block`, `practice-hub`, `practice-task` |
| Тесты контента | числа лекций/тем/вопросов/задач считаются из данных | `tests/counts.mjs` | готово (0.246) | `npm test` |
| Адреса API | четыре адреса Worker в одном конфиге, литералы запрещены тестом | `js/config.js` | готово (0.254) | `runner.test` (R-07′/R-08) |
| Проверка задач Java | компилятор + сверка вывода: 44 задачи, стартер не даёт ответ | `tools/tasks-java.mjs` | готово (0.252) | `npm run tasks:java`, CI `tasks` |
| Напоминания | письмо в Telegram при долгах | воркер `/api/remind`, `js/telegram.js` | готово | `worker.test` |
| Бот и ассеты | welcome 1200×630, аватар, уведомления | воркер `/api/telegram/*`, `docs/welcome.png` | готово | `worker.test` |
| Health и лимиты | `/api/health?deep=1`, 20/мин и 1000/день | воркер `/api/health`, `run_hits` | готово (0.184) | `worker.test` |

## Служебное

| Фича | Что | Где | Статус | Проверки |
|---|---|---|---|---|
| Админка | доска задач GitHub, вход по паролю | `admin/`, воркер `/api/admin/login`, `/api/backlog` | готово | `worker.test` |
| Доска: архив закрытых | закрытая задача ждёт проверки на проде, потом `archive`; архив отдельным файлом, снимок без обрезки на 100 | `admin/admin.js`, `tools/sync-backlog.mjs`, `tools/backlog-snapshot.mjs`, `backlog*.json` | готово (admin-3) | `backlog-snapshot` |
| Оболочка | подвал скрыт; версия строкой только в «Прогрессе»; нет резерва под док без дока | `index.html`, `css/styles.css`, `js/app.js` | готово (0.192) | `shell.test`, `smoke` |
| Релизы | бамп версии, тесты, пуш, ожидание Pages | `tools/release.mjs` | готово | `npm test` |
| CSS-страж и эталон | 28 состояний, запрет патчей и дублей | `tools/css-baseline.mjs`, `tests/css-structure.test.mjs` | готово (0.186) | `css-structure`, `css:check` |
| Бренд | знак `>_`, 28/24 px, без плитки | `docs/logo-final.html`, `css/styles.css` | готово (0.189) | `shell.test` |
| Дизайн-система | галерея компонентов | — | план (#45) | — |

## Где искать глубже

- курс и контент — `docs/COURSE-MAP.md`, `CONTEXT.md`;
- визуальный язык — `DESIGN.md`;
- API воркера — `worker/README.md`;
- требования волн — `design/*`, `docs/specs/`;
- что не сделано — `ROADMAP.md` и GitHub Issues.

## Границы 0.203

- **Full-вывод** не проверен на реальной задаче с >8 строками: на текущем контенте кнопка не появляется.
- **Подсветка** линейная: многострочные комментарии и токены, разорванные переносом, могут выглядеть неточно; текст и каретка не страдают.
- **Тап по номеру** при переносе считается по визуальным строкам; на длинных строках требует проверки.
- **320** плотный: secondary в строке результата скрывается, fullscreen занимает почти весь экран; проверять с реальной клавиатурой.
