# Контекст проекта

Обновлено 2026-12-09. Версия приложения **0.251**, админка **admin-3**, Worker — отдельный деплой. Контекст — единственный источник актуального состояния; подробности — в коде, README и git. Реестр фич — [docs/FEATURES.md](docs/FEATURES.md).

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз, повторения, практика, экзамен. Статика без сборки: HTML + CSS + ES-модули, PWA, Telegram Mini App. Цель — Middle QA Automation за 4–6 месяцев. Основной вход — Telegram Mini App на телефоне (390 px, тач, safe-area); десктоп и браузер рабочие, но не полируются.

| | |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Админка | https://ward93-ux.github.io/java-quiz/admin/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |
| Бот | @java_ur_bot |

## База (не удалять)

6 лекций, 20 тем, **178 вопросов**, **34 задачи практики** и **10 задач «Первой практики»**. В UI лекции 1–6, в `js/data.js` id 0–5.

| Курс | Темы (вопросов) |
|---|---|
| 1. Как выбрать язык | computer 9, languages 10, choosing 8 |
| 2. Java и её характеристики | basics 8, tools 8, bytecode 8, typing 11, styles 8, memory 8 |
| 3. Переменные и примитивы | variables 9, primitives 12, codesnips 12 |
| 4. Классы и методы | classes 10, methods 11 |
| 5. Объекты | objects 8, constructors 9, accessors 7 |
| 6. static, final, модификаторы доступа | static 9, final 7, access 6 |

Практика лекций: **8** (синтаксис), **6** (классы), **6** (объекты), **6** (static/final/доступ), **8** (условия и циклы). Все задачи собраны по лестнице «разминка → собери метод → найди баг»; стартеры проверены компилятором. Проверка — Judge0 (JDK 17) и Worker-резерв (Wandbox/Paiza); с части мобильных сетей внешние домены недоступны без VPN.

«Первая практика» (`js/practice-blocks.js`) — отдельный блок после лекции 4, не лекция 5: 10 задач `fp-t1…fp-t10`, 6 обязательных + 4 необязательных. Открытие — `exams['3'] >= 75`; завершение — все обязательные; состояние из `practice.v1` и `exams.v1`, новых ключей нет.

Программа — [docs/COURSE-MAP.md](docs/COURSE-MAP.md).

## Что сделано

- 0.185–0.212: стабильность прогресса, CSS-долг, редактор задачи, экран лекции, прогресс, квиз, облачная очередь и `resetAt`.
- 0.213–0.215: лекция 5 «Объекты» — конспект, 21 вопрос, экзамен, видео-сверка, +3 вопроса.
- 0.216–0.223: реестр экранов и архитектурный эпик #102; `practice.js` разделён на task-session/task-check/task-result/task-output; #109/#110 закрыты.
- 0.224–0.226: RUM `/api/perf`, D1 `perf_events`, тестовые замеры помечаются `is_test`.
- 0.227: практика лекции 5 — 6 задач (Car, Rectangle, Book, BankAccount, Point, Circle).
- 0.228: практика-веха между лекциями 4 и 5, hero ведёт в 05.
- 0.229: fix — проверка задачи снова открывает консоль результата.
- 0.230–0.231: #73 fullscreen — H2, compact 44, splash A2/N1, минимум 1000 мс.
- 0.232: H2 без пульта и своих exit-кнопок — brandline 32 + theme/cloud справа; выход нативной «∨» Telegram; анимация темы 150/180 мс.
- 0.233: splash без `Java Time`, минимум 1300 мс; первый вариант reveal подписи.
- **0.234: reveal 0.170 в H2** — label в потоке, кнопка раздвигается; splash min 1300.
- **0.235: анимация темы по 0.170** — label справа, иконка уезжает влево, кнопка растёт влево; возврат через 1 с.
- **admin-3: доска — «Ждёт проверки» и архив** — закрытые уходят в архив после проверки на проде; снимок без обрезки на 100 (#112).
- **0.236–0.244: практика по лестнице** — разминка / собери метод / найди баг; лекция 3 сокращена 12 → 8.
 - **0.236: лекция 6 «static, final, модификаторы доступа»** — конспект 11 блоков, 3 темы, 22 вопроса, 6 задач практики из ДЗ; транскрипты видео — `docs/lectures/lecture-6-*-source.md`.
- **0.237–0.245: практика по лестнице** — разминка / собери метод / найди баг; лекция 3 сокращена 12 → 8; баг-задачи: Library, GameSettings, Book, Point, BankAccount, секунды, разность, процент, дробное число, деление `double`; «собери метод»: University, Person, Rectangle, Circle, гипотенуза, температуры, скорость.
- **0.246: тесты считают контент из данных** — `tests/counts.mjs`, #113 закрыт.
- **0.248–0.251: хром H2 без шапки** — ADR-114: практика, quiz, summary, block, задача вне режима кода, результат и 7 экранов «Разбора» без compact; подписи контекста — `result-kicker`, кикеры сессий и разделов.
- **admin-3**: доска — «Ждёт проверки», архив отдельным файлом, снимок без обрезки на 100 (#112).
- Тёмная тема — эталон; светлая — производная. Контракт компонентов — `DESIGN.md` §14–§15.

## Telegram fullscreen #73 — выпущен

- Research: `design/specs/telegram-fullscreen-research.md` (SPEC_FINAL).
- ТЗ: `design/specs/h2-splash-implementation.md` v0.7, 46 AC.
- Решение/план: `telegram-fullscreen-decision.md`, `h2-splash-delivery-plan.md`.
- Вход: BotFather Main App → **Launch Mode = Fullscreen**; entry 32/44 — только fallback; menu/Worker URL не меняем.
- Home/lecture/progress: chrome-less, content **105 px** (430), выигрыш **+63**.
- Task/quiz/summary/result/practice/explanation: compact, content **149 px**, **+19**.
- Splash: A2 «Размерная линия» без имени `Java Time`, meta `теория · практика · квизы`, минимум **1300 мс**, reduced motion — статично 1,3 с.
- H2: brandline 32 с mark/`JAVA TIME` слева и theme/cloud справа; пульт и свои exit-кнопки убраны. Тема при клике показывает `свет/тьма/авто` на 1 с слева от иконки.
- Выход из fullscreen — **нативная «∨» Telegram**; своих кнопок «Свернуть» нет; приложение/задачу не закрывает.
- Бот: `/start` ведёт в fullscreen и даёт «Включить уведомления»; callback пишет `users.enabled=1` для нажавшего.
- Launch Mode включён; 0.251 live.

## #111 — P2-наблюдение

15 warm/cached запусков 0.226 (43–307 мс) не доказывают cold-start. Synthetic 2.77 с без VPN / 4.7–5.7 с с VPN. Нужны p75, разрезы `sw_controlled`/`nav_type`, ≥20 cold-замеров, триггер cold p75 > 2 с; публичный `/api/perf` укрепить. RUM остаётся. Отчёт — `docs/performance-baseline.md`.

## Практика

34 задачи по лекциям + «Первая практика» 10 задач.

- Хаб практики: два контекста — вся практика и практика лекции; сводка, чипы, «Продолжить», секции, «Первая практика».
- SRS задач: `practice[id].srs = {step, due}`, шкала **3/7/14/30**, провал → завтра; успех с подсказкой/решением не засчитывается; `srs` локальный, `solvedAt = max`.
- Схема 4: миграция 3→4; при ошибке записи версия не поднимается.
- «Продолжить» — `java-quiz.practice-last.v1`, вне снапшота.

## «Разбор» / «Объяснение кода»

Необязательный тренажёр после лекции 4, гейт `exams['3'] >= 75`; не лекция и ничего не блокирует.

- Хаб без вкладок: «5 минут», три раздела, тихая подсказка.
- Термины: 95, 10 наборов + «Все».
- Код: 15 сниппетов, 3 сессии; режимы «Вывод» и «По строкам».
- Фразы: 59, 11 групп, 7 порций; «Ситуации» и «Карточки».
- SRS: 1→3→7→21→60, ошибка +10 мин.
- Preview `?preview=razbor|code|phrases` — без записи.
- Ключи: `explanation.v1`, `explanation-code.v1`, `explanation-phrase.v2`, `explanation-srs.v1`; в snapshot/облако, `warmup` не едет.

## Архитектура

- `index.html`, `css/styles.css`; `js/app.js` + `screens/`, `quiz-flow.js`, `explanation-*.js`, `events.js`, `cloud.js`, `cloud-setup.js`, `telegram.js`, `h2.js`, `splash.js`.
- `telegram.js`: fullscreen state machine (`confirming`/pending/ALREADY/UNSUPPORTED), insets, fallback; H2 chrome — `h2.js`; splash — `splash.js`.
- `sw.js`, `manifest.webmanifest`; `admin/` — доска; `worker/` — Worker + D1; `tests/`, `tools/`, `content-source/`.
- `DESIGN.md` — дизайн; `AGENTS.md` — правила вёрстки.

## Хранение и облако

Основные ключи: `java-quiz.v1`, `.srs.v1`, `.daily.v1`, `.quizdaily.v1`, `.practice.v1`, `.draft.v1`, `.lecture.v1`, `.theme.v1`, `.pending.v1`, `.reset.v1`, `.updated.v1`; ключи «Разбора» — выше.

Snapshot ≤ 60 КБ; Worker ≤ 64 КБ. Слияние: темы `max`, SRS по серии, практика/дни объединением, «Разбор» по `max`, SRS по серии. Сброс — tombstone + `409 stale-after-reset`, чистит и «Разбор».

Worker: HMAC `initData`, `/api/progress`, `/api/remind`, `/api/backlog`; `list` — только кэш D1, `sync` — отдельно, `update` — точечно в GitHub.

## Доска бэклога

Доска — `admin/`, публичный снимок GitHub Issues. **Только ПК**: мобильная вёрстка и тач-таргеты в админке не прорабатываются. Закрытая задача не уходит в архив сама: после закрытия она в колонке «Ждёт проверки», проверили на проде без замечаний — «Проверил на проде — в архив» (метка `archive`), есть замечания — «Вернуть в бэклог». Архив — отдельный файл `backlog-archive.json` (шапка задачи без тела и комментариев), грузится по кнопке; `backlog.json` — только активные задачи и `archiveCount`. Снимок собирает `tools/sync-backlog.mjs` через `tools/backlog-snapshot.mjs`: все страницы GitHub, метки, комментарии только активным. Тест — `tests/backlog-snapshot.test.mjs`.

## Шапка, бренд, бот

Шапка — C «Курсор» (`>_`), без плитки. Fullscreen (`js/h2.js`): **brandline 32** на `home`/`lecture`/`progress` (знак, `JAVA TIME`, тема, облако) и **compact 44 только у задачи в режиме кода** («К задаче», «Условие»). Остальные 12 экранов — `H2_BARE_SCREENS`: своего хрома нет, работает системная «Назад». Тема: auto/light/dark, cross-fade 150 мс, цвета 180 мс, `is-theme-changing` 220 мс, reveal подписи 1 с. Контекст без шапки дают подписи: `result-kicker` («Лекция N · экзамен»), кикеры сессий «Разбора», разделы «Разбор · Термины/Код/Фразы». Облако: `synced/saving/offline/error/initial`, без точки. Бот: welcome 1200×630, аватар 512×512, `/api/telegram/send-file`; аватар — через BotFather.

## Тесты и релиз

- `npm test` — **936/0** (43 файла);
- `npm run smoke` — **119/119**;
- `h2:headless` — **36/37** (FAIL — CORS к Worker с локального стенда, не геометрия); `splash:headless` — **25/25**;
- `npm run css:check` — зелёный; входит в `tools/release.mjs` (с 0.251).
- Приложение — `node tools/release.mjs`; админка — `tools/admin-release.mjs`; Worker — GitHub Action при `worker/src/**`.
- Открытый бэклог — [ROADMAP.md](ROADMAP.md) и GitHub issues. На 09.12 открыто **27** задач. Артефакты ролей — `design/specs/`.

## Ближайшее

1. Лекция 6 (#41), затем 7–8 (#42–#43).
2. QA-трек (#49), типы заданий (#46).
3. Дневной план (#47), экзамен-симулятор (#48).
4. #111 RUM/cold-start; #10 CSP; #90/#96 провайдеры.
