# Контекст проекта

Обновлено 2026-12-03, версия **0.140**.

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз, повторения, практика,
экзамен. Статика без сборки: HTML + CSS + ES-модули, PWA, Telegram Mini App.
Цель — Middle QA Automation за 4–6 месяцев.

| | |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Админка | https://ward93-ux.github.io/java-quiz/admin/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |
| Бот | @java_ur_bot |

## База (не удалять)

4 лекции, 14 тем, **132 вопроса**, **26 задач**. В UI лекции 1–4, в
`js/data.js` id 0–3.

| Курс | Темы (вопросов) |
|---|---|
| 1. Как выбрать язык | computer 9, languages 10, choosing 8 |
| 2. Java и её характеристики | basics 8, tools 8, bytecode 8, typing 11, styles 8, memory 8 |
| 3. Переменные и примитивы | variables 9, primitives 12, codesnips 12 |
| 4. Классы и методы | classes 10, methods 11 |

Вопросы строятся по конспектам `лекции/лекция-0…3.txt` (номера файлов не
совпадают с курсами). `source` — номер лекции, дополнения — в `explain`.

Практика: 12 (синтаксис), 6 (классы, `cls-t1…t6`), 8 (циклы, `l1-t1…t8`).
Схема: `id, level, lecture, difficulty, minutes, title, description, starter,
solution, hints[], check {type, value, notContains?, codeIncludes?}`.
Проверка — Judge0 (JDK 17), резерв Wandbox. Программа — [docs/COURSE-MAP.md](docs/COURSE-MAP.md).

## Структура

`index.html`, `css/styles.css`; `js/app.js` + `screens/`, `quiz-flow.js`,
`events.js`, `cloud-setup.js`, `app-shell.js`; `data.js`, `practice.js`,
`storage.js` (`SCHEMA_VERSION = 3`), `cloud.js`, `telegram.js`, `runner.js`,
`share.js`, `icons.js` + `icons/sprite.svg`; `sw.js`, `manifest.webmanifest`;
`admin/` — доска; `worker/` — Worker + D1; `tests/`, `tools/`, `docs/`.
`DESIGN.md` — дизайн, `AGENTS.md` — правила вёрстки.

## Хранение

`java-quiz.v1` (темы), `.srs.v1` (SRS), `.daily.v1` (90 дней), `.quizdaily.v1`,
`.practice.v1` (код и solved), `.draft.v1`, `.lecture.v1`, `.theme.v1`,
`.pending.v1`, `.reset.v1` (tombstone), `.updated.v1`.

## Telegram и синхронизация

Вход: `/start` → текст, затем фото «Прибор» с кнопкой «Открыть тренажёр»;
меню «Java Time»; команды `/start /app /review /progress`; deep links
`?start=review|progress` и `start_param`.

Worker + D1: `POST /api/progress` (HMAC `initData`, токены только в секретах),
снимок ≤ 60 КБ, код практики в облако не уходит. Слияние: темы `max`, SRS по
серии (при равенстве — поздний срок), задачи/дни объединением. Сохранение через
2 с, повторы 2/10/60 с. Сброс: tombstone + `409 stale-after-reset`.

Напоминания: `/api/remind`, Cron раз в час, троттлинг 20 ч, кнопки «Повторить
сейчас» и «Выключить». Вопрос и ответ из админки приходят владельцу в Telegram
со ссылкой на доску; ответы агента — с пометкой «Ответ». Бот: `/api/telegram/webhook` (секрет из
`ADMIN_SESSION_SECRET`), `/api/telegram/setup` — меню/команды/описания,
`/api/telegram/send-file` — файл владельцу. Деплой — [worker/README.md](worker/README.md).

## Админка

`/admin/`, пароль в секретах, сессия 12 ч. Колонки **Бэклог → Анализ →
Разработка → Закрыто** + **Архив**. Метки `status:analysis`,
`status:development`, `archive`. Вопрос из бэклога переводит в анализ; «В архив»
закрывает задачу и карточку; в архиве — «Вернуть» и «Удалить навсегда»
(GraphQL, только архивные). Доска читает `backlog.json` (Action), мутации — Worker.

## Фичи и решения

Темы/вкладки, разбор, экзамен, черновик; обучение по лекциям: карточки лекций: две колонки на десктопе, компактный список на телефоне; закреплённый возврат; сброс скролла; практика внутри лекции, конспект отдельным экраном, темы 75%, экзамен 75%, практика карточкой; SRS 1→3→7→21→60 (серия после срока,
ошибка → +10 мин); прогресс: точность, активность 14 дней, цель 75%; терминальный результат; офлайн,
темы, доступность.

- Java в лекции 1 названа «низкоуровневой» — в вопросах уточняется.
- CloudStorage в iOS не работает (#273) → Worker + D1.
- Логотип — чашка на плитке, центрирование transform; аватар бота —
  `docs/bot-avatar.png` (BotFather вручную).
- Код практики уходит на Judge0/Wandbox — личное не писать.

## Тесты и релиз

`npm test` — **157 проверок** (data 20, content 8, check 7, srs 18, share 9,
cloud 15, storage 8, lecture 5, navigation 8, worker 59). `npm run smoke` — **36**. CI: `tests.yml` (юнит, аудит,
smoke), `deploy-worker.yml`, `sync-backlog.yml`. Релиз: `npm run release` —
bump → тесты → коммит → rebase → push → ждёт Pages. Если Action закоммитил
`backlog.json` и конфликт — брать сгенерированный файл.

## История и дальше

01.12 — v1, прогресс, экзамен, PWA. 02–03.12 — тесты, офлайн, практика,
лекции 1–4, Mini App, Worker+D1, дизайн, напоминания. 03.12 — админка/архив, Telegram-вход и бот, обучение по лекциям, редизайн
задачи и результата, релизы 0.111–0.140.

1. Лекции 5–9 (#39–#43) по [docs/COURSE-MAP.md](docs/COURSE-MAP.md), затем уровень 2.
2. Фундамент: валидация контента (#44), дизайн-система (#45), QA-типы (#46).
3. Дальше — дневной план (#47), экзамен-симулятор (#48), QA-трек (#49).
4. Бэклог — [ROADMAP.md](ROADMAP.md), дизайн — [DESIGN.md](DESIGN.md).
