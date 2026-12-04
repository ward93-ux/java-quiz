# Контекст проекта

Обновлено 2026-12-04. Версия приложения **0.169**, админка **admin-2**,
Worker — отдельный деплой. Контекст — единственный источник актуального
состояния; подробности — в коде, README и git.

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз, повторения, практика,
экзамен. Статика без сборки: HTML + CSS + ES-модули, PWA, Telegram Mini App.
Цель — Middle QA Automation за 4–6 месяцев. Основной вход — Telegram
Mini App на телефоне (390 px, тач, safe-area); десктоп и браузер
поддерживаются рабочими, но не полируются.

| | |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Админка | https://ward93-ux.github.io/java-quiz/admin/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |
| Бот | @java_ur_bot |

## База (не удалять)

4 лекции, 14 тем, **132 вопроса**, **26 задач практики** и **10 задач
«Первой практики»**. В UI лекции 1–4, в `js/data.js` id 0–3.

| Курс | Темы (вопросов) |
|---|---|
| 1. Как выбрать язык | computer 9, languages 10, choosing 8 |
| 2. Java и её характеристики | basics 8, tools 8, bytecode 8, typing 11, styles 8, memory 8 |
| 3. Переменные и примитивы | variables 9, primitives 12, codesnips 12 |
| 4. Классы и методы | classes 10, methods 11 |

Практика лекций: 12 (синтаксис), 6 (классы, `cls-t1…t6`), 8 (циклы,
`l1-t1…t8`). Проверка — Judge0 (JDK 17), резерв Wandbox.

«Первая практика» (`js/practice-blocks.js`) — отдельный блок после лекции 4,
не лекция 5: 10 задач `fp-t1…fp-t10`, 6 обязательных + 4 необязательных.
Открытие — `exams['3'] >= 75`; завершение — все обязательные; состояние
вычисляется из `practice.v1` и `exams.v1`, новых ключей нет.

Программа — [docs/COURSE-MAP.md](docs/COURSE-MAP.md). «Первая Java программа»
закрывает домашнее задание, но не заменяет лекцию 5.

## «Разбор» / «Объяснение кода»

Отдельный необязательный тренажёр после лекции 4, гейт `exams['3'] >= 75`.
Не лекция, не часть практики, ничего не блокирует.

- **Хаб**: без вкладок; «5 минут сегодня» (смешанная сессия 3 термина + 1 код
  + 3 ситуации), три A-карточки разделов, тихая подсказка.
- **Термины**: 95 терминов, 10 наборов и «Все термины».
- **Код**: 15 сниппетов в 3 сессиях по 5. Режим «Вывод» — вопрос «Что выведет
  этот код?»; режим «По строкам» — подсвеченная строка и 4 объяснения.
  Q8/Q10/Q13 помечены `needsReview` (закомментированные строки).
- **Фразы**: 59 фраз, 11 групп, 7 порций 9/9/9/8/8/8/8. Два режима:
  «Ситуации» (mastery) и «Карточки» (самооценка). «Разминка» убрана из UI.
- **SRS**: отдельный ключ, интервалы 1→3→7→21→60, ошибка +10 минут; карточка
  «Пора повторить» на хабе, сессия и сводка.
- **Preview** `?preview=razbor|code|phrases` — без записи прогресса.
- **Источник**: `content-source/phrase-situations.json` (59 ситуаций) + тест
  совпадения с runtime.

Прогресс: `explanation.v1`, `explanation-code.v1`, `explanation-phrase.v2`
(бакеты situations/cards/warmup), `explanation-srs.v1`. Всё входит в snapshot и
облако; `warmup` в облако не едет. `SCHEMA_VERSION = 3` не менялась.

## Структура

`index.html`, `css/styles.css`; `js/app.js` + `screens/` (block, explanation,
explanation-code, explanation-phrase, explanation-mixed, explanation-srs),
`quiz-flow.js`, `explanation-*.js`, `explanation-hub.js`, `explanation-srs-state.js`,
`events.js`, `cloud.js`, `cloud-setup.js`; `data.js`, `practice.js`,
`practice-blocks.js`, `storage.js`, `telegram.js`, `runner.js`, `share.js`;
`sw.js`, `manifest.webmanifest`; `admin/` — доска; `worker/` — Worker + D1;
`tests/`, `tools/`, `content-source/`, `docs/`. `DESIGN.md` — дизайн,
`AGENTS.md` — правила вёрстки.

## Хранение и облако

Основные ключи: `java-quiz.v1` (темы), `.srs.v1`, `.daily.v1`, `.quizdaily.v1`,
`.practice.v1`, `.draft.v1`, `.lecture.v1`, `.theme.v1`, `.pending.v1`,
`.reset.v1`, `.updated.v1`. Ключи «Разбора» — выше.

Snapshot ≤ 60 КБ; Worker ≤ 64 КБ. Слияние: темы `max`, SRS по серии, практика и
дни объединением, «Разбор» по `max` записей, SRS «Разбора» по серии. Сброс —
tombstone + `409 stale-after-reset`, чистит все ключи «Разбора».

Worker: HMAC `initData`, `/api/progress`, `/api/remind`, `/api/backlog`.
`list` отдаёт только кэш D1 (без GitHub-синка), пагинация через `limit`;
`sync` — отдельное явное обновление; `update` точечно пишет в GitHub.

## Админка и релизы

`/admin/`, пароль в секретах, сессия 12 ч. Колонки **Бэклог → Анализ →
Разработка → Закрыто** + **Архив**; переходы вперёд и назад, вопросы в карточке,
`done`, удаление только из архива.

Доска **local-first**: читает `backlog.json`/локальный кэш, не ждёт тяжёлый
API-list; перемещения оптимистичные, лежат в `pending` и досинхронизируются.
`backlog.json` обновляет `sync-backlog` Action.

Три независимых процесса:

- приложение — `node tools/release.mjs "..."` (bump app + SW + Pages);
- админка — `node tools/admin-release.mjs "..."` (только `admin-N`, версия app
  не меняется);
- Worker — GitHub Action `deploy-worker.yml` при изменениях `worker/src/**`.

## Шапка, бренд и бот

Шапка — концепция **C «Курсор»** (`>_`), без квадратной плитки и без чипа
«50 вопросов». Логотип — инлайн SVG, знак 28 px (24 compact). На телефоне
подпись «тренажёр по Java» скрыта; на широкой шапке — видна. Высота 68/54 px.

Тема: `auto` (полукруг), `light` (солнце), `dark` (месяц); подписи
`авто/свет/тьма`, переход по клику. В покое кнопка — только иконка 44×44,
подпись скрыта; по клику иконка меняется крест-фейдом, кнопка раздвигается
влево и подпись держится 1 с. Hover включается только на
`hover: hover and pointer: fine`, чтобы не залипал на тач-экранах.

Облако: `synced / saving / offline / error / initial`; смысл читается формой,
цвет — усиление. `offline` и `initial` эмитятся из `js/cloud-setup.js`.

Бот: welcome `docs/welcome.png` 1200×630 (Worker `?v=4`), аватар
`docs/bot-avatar.png` 512×512. Аватар в Telegram ставится через BotFather
`/setuserpic`; файл также можно отправить в чат через
`/api/telegram/send-file`.

## Тесты и состояние

`npm test` — **324 проверки**, `npm run smoke` — **105**. CI: `tests.yml`,
`deploy-worker.yml`, `sync-backlog.yml`. Аудит дизайна — `slop-audit`.

Открытый бэклог — [ROADMAP.md](ROADMAP.md) и GitHub issues. На 04.12 открыто
19 задач: контент лекций 5–8, QA-трек, продуктовая полировка, техдолг и
security перед публикацией. Завершённый эпик «Разбор» (#51) закрыт.

## Ближайшее

1. Лекции 5–8 (#40–#43), затем уровень 2 практики.
2. QA-трек (#49), типы заданий (#46).
3. Дневной план (#47), экзамен-симулятор (#48).
4. Техдолг и security: #4–#7, #10, #20, #24, #25, #36, #50.
