# Контекст проекта

Обновлено 2026-12-03, версия **0.82**.

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз, интервальные повторения,
практика кода, экзамен. Статический сайт без сборки: HTML + CSS + ES-модули,
PWA, Telegram Mini App. Цель — Middle QA Automation за 4–6 месяцев.
Программа курса — [docs/COURSE-MAP.md](docs/COURSE-MAP.md).

| | |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |

## Содержание

4 лекции, 14 тем, 132 вопроса. В интерфейсе лекции 1–4, в `data.js` id 0–3.

| Курс | Темы (вопросов) |
|---|---|
| 1. Как выбрать язык | computer 9, languages 10, choosing 8 |
| 2. Java и её характеристики | basics 8, tools 8, bytecode 8, typing 11, styles 8, memory 8 |
| 3. Переменные и примитивы | variables 9, primitives 12, codesnips 12 |
| 4. Классы и методы | classes 10, methods 11 |

Правило: **вопросы строятся по конспектам**. Конспекты — `лекции/лекция-0…3.txt`;
номера файлов не совпадают с номерами курса. Поле `source` — номер лекции,
дополнения помечены в `explain`.

## Практика

26 задач по лекциям: 12 (лекция 3, переменные), 6 (лекция 4, классы и методы),
8 (лекция 9, условия и циклы — впереди). У каждой `difficulty` 1–3, `minutes`,
1–3 свёрнутые подсказки.

| Уровень | Тема | Задач |
|---|---|---|
| 0 | Синтаксис и переменные | 12 |
| 1 | Классы и методы | 6 (`cls-t1…t6`) |
| 2 | Условия и циклы | 8 (`l1-t1…t8`) |

Задача: `id, level, lecture, difficulty, minutes, title, description, starter,
solution, hints[], check {type, value, notContains?, codeIncludes?}`.
Проверка вывода — Judge0 (JDK 17), резерв — Wandbox.

## Структура

Статика без сборки: `js/app.js` (экраны), `js/data.js` (вопросы), `js/practice.js`
(задачи), `js/storage.js` (прогресс, SRS, активность), `js/cloud.js` (sync и
напоминания), `js/telegram.js`, `js/theme.js`, `js/runner.js` (Judge0 → Wandbox),
`js/ui.js`, `js/share.js`, `js/icons.js`, `js/util.js`, `css/styles.css`,
`sw.js` + `manifest.webmanifest`. Отдельно: `worker/`, `tests/`, `tools/`,
`docs/`, `.agents/skills/`, `AGENTS.md`, `DESIGN.md`. Подробнее — README.

## Хранение

| Ключ | Что |
|---|---|
| `java-quiz.v1` | темы `{best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | `"topicId:index": {streak, due, seen}` |
| `java-quiz.daily.v1` | активность `{YYYY-MM-DD: N}` за 90 дней |
| `java-quiz.quizdaily.v1` | ответы и верные `{YYYY-MM-DD: {n,c}}` |
| `java-quiz.practice.v1` | `{taskId: {code, solved}}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка (0–3) |
| `java-quiz.theme.v1` | `auto` / `light` / `dark` |
| `java-quiz.pending.v1` | есть несохранённые изменения |
| `java-quiz.reset.v1` | время сброса (tombstone), старое облако не подтягивать |
| `java-quiz.updated.v1` | время последнего локального изменения |

## Синхронизация и напоминания

Telegram: `POST /api/progress` → Worker → D1; подпись `initData` проверяется на
сервере, токен только в секретах Cloudflare. Слияние: темы `max`, SRS по большей
серии (при равенстве — поздний срок), задачи и дни объединением, активность по
максимуму. Запись через 2 с; ошибка → пометка и повторы 2/10/60 с, досыл при
возврате сети/приложения. Сброс пишет tombstone `resetAt` в снимок: устройство со старыми данными видит,
что сброс новее его `updatedAt`, и принимает пустое состояние вместо слияния
(остаётся редкий случай, если на втором устройстве успели позаниматься после
сброса — вынесено в бэклог).

Бэклог: `POST /api/backlog` (`list/create/state/labels/create-label`), доступ
только владельцу (`OWNER_ID`), GitHub через `GITHUB_TOKEN` Worker'а.
Скилл управления — `.dsh/skills/java-quiz-backlog/SKILL.md`.

Напоминания: `POST /api/remind` (`get|set`), таблица `users` в D1; Cron раз в час
пишет «Пора повторить: N» при просроченных SRS, не чаще раза в 20 часов.
Нужен Start у бота. Деплой — [worker/README.md](worker/README.md).

## Фичи

- темы и вкладки лекций, вопрос с разбором, экзамен по лекции, черновик;
- SRS 1→3→7→21→60 дней (серия только после срока, ошибка → +10 мин);
- результат: кольцо, главная кнопка, разбор; прогресс: точность за неделю,
  активность 14 дней, «Следующие шаги», цель 80%;
- практика 26 задач по лекциям, свёрнутые подсказки, разбор вывода;
- синхронизация и напоминания, ссылка `#p=`, офлайн, темы авто/светлая/тёмная;
- доступность: focus-trap, Esc, возврат фокуса, `aria`, стрелки вкладок,
  `prefers-reduced-motion`.

## Тесты, релиз

- `npm test` — 20 data + 7 check + 18 srs + 9 share + 11 cloud + 45 worker.
- `node tests/smoke.mjs` — 20 сценариев в headless Chrome.
- CI: GitHub Actions — юнит-тесты (data, check, srs, share, cloud, worker)
  и smoke в headless Chrome (Playwright).
- Локально: `python3 -m http.server 8123`.
- Релиз: `npm run release "сообщение"` — bump → тесты → коммит → пуш → ждёт версию.

## Решения

- Java в лекции 1 названа «низкоуровневой» — в вопросах уточняется, что она
  высокоуровневая, но «ниже» Python по JVM.
- CloudStorage в iOS не работает (issue #273) → Worker + D1.
- Mini App: лого в шапке, системный «назад», вибрация, подтверждение закрытия.
- Логотип — исходный: залитая чашка на тёмной плитке; новые эксперименты
  со знаком отклонены, история в git (0.78–0.79).
- Иконки — контурные SVG вручную; новые темы брать из Lucide/Tabler.
- Токен бота — только в секретах Cloudflare.
- Код практики уходит на Judge0/Wandbox — личное не писать.

## История

- **01.12**: v1, прогресс, экзамен, PWA, переезд на `ward93-ux`.
- **02.12–03.12**: тесты и CI, офлайн, практика, лекции 1–4, Mini App, Worker+D1,
  дизайн-система (иконки, темы, мобильный, доступность, светлая тема), практика
  по лекциям, экзамен по лекции, активность, напоминания, P1–P2 прогресса.

## Дальше

1. Лекция 5 — усилить `codesnips`.
2. Лекции 6–7 «Объекты», лекция 8 «static/final», лекция 9 «Условия и циклы» —
   открыть уровень 2 практики.
3. Далее — [docs/COURSE-MAP.md](docs/COURSE-MAP.md); бэклог — [ROADMAP.md](ROADMAP.md);
   дизайн — [DESIGN.md](DESIGN.md).
