# Контекст проекта

Обновлено 2026-12-02, версия **0.80**.

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз по темам, интервальные
повторения, практика кода, экзамен. Статический сайт без сборки: HTML + CSS + ES-модули.
Цель — Middle QA Automation за 4–6 месяцев. Программа курса — [docs/COURSE-MAP.md](docs/COURSE-MAP.md).

| | |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |

## Содержание

4 лекции курса, 14 тем, 132 вопроса. В интерфейсе лекции нумеруются 1–4,
в `data.js` id остаются 0–3.

| Курс | Лекция в приложении | Темы (вопросов) |
|---|---|---|
| 1. Как выбрать язык | Лекция 1 | computer 9, languages 10, choosing 8 |
| 2. Java и её характеристики | Лекция 2 | basics 8, tools 8, bytecode 8, typing 11, styles 8, memory 8 |
| 3. Переменные и примитивы | Лекция 3 | variables 9, primitives 12, codesnips 12 |
| 4. Классы и методы | Лекция 4 | classes 10, methods 11 |

Правило: **вопросы строятся по конспектам лекций**. Конспекты — в `лекции/`
(`лекция-0…3.txt`; номера файлов не совпадают с номерами курса).
Поле `source` у темы хранит номер лекции, дополнения помечаются в `explain`.

## Практика

26 задач, сгруппированы по лекциям курса: 12 (лекция 3, переменные),
6 (лекция 4, классы и методы), 8 (лекция 9, условия и циклы — впереди).
У каждой задачи `difficulty` 1–3 и `minutes`, подсказки 1–3 штук и свёрнуты;
проверка через Judge0, резерв — Wandbox.

| Уровень | Тема | Задач |
|---|---|---|
| 0 | Синтаксис и переменные | 12 |
| 1 | Классы и методы | 6 (`cls-t1…t6`) |
| 2 | Условия и циклы | 8 (`l1-t1…t8`) |

Задача: `id`, `level`, `title`, `description`, `starter`, `solution`, `hints[]`,
`check {type, value, notContains?, codeIncludes?}`. Подсказки свёрнуты в
`<details>` и открываются по желанию; уровень 0 — все сразу, 1+ — по одной.

## Структура

```
index.html, sw.js, manifest.webmanifest
css/styles.css        токены, тёмная и светлая темы
js/app.js             экраны, состояние, события
js/data.js            LESSONS, TOPICS, ALL_QUESTIONS
js/practice.js        PRACTICE_LEVELS, PRACTICE_TASKS
js/cloud.js           синхронизация: load/save/merge, очередь
js/telegram.js        viewport, BackButton, closing, haptics
js/theme.js           авто/светлая/тёмная
js/storage.js         прогресс, SRS, черновики, практика, маркер сброса
js/share.js           ссылка #p=
js/ui.js              модалки (focus-trap), тосты, баннер
js/runner.js          запуск Java: Judge0, резерв Wandbox
js/icons.js           контурные SVG
js/util.js            escapeHtml, shuffle, plural, formatTime
js/vendor/            Telegram WebApp SDK (локально, MIT)
worker/               Cloudflare Worker + D1
tests/                data, check, share, cloud, worker, smoke
tools/                bump.mjs, release.mjs, make_icons.py
DESIGN.md, AGENTS.md, .agents/skills/  дизайн-контракт и скилл /unprompted
```

## Хранение и синхронизация

| Ключ | Что |
|---|---|
| `java-quiz.v1` | `topics[id]={best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | `"topicId:index": {streak, due, seen}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка (id 0–3) |
| `java-quiz.practice.v1` | `{taskId: {code, solved}}` |
| `java-quiz.theme.v1` | `auto` / `light` / `dark` |
| `java-quiz.daily.v1` | активность по дням `{YYYY-MM-DD: N}`, хранится 90 дней |
| `java-quiz.quizdaily.v1` | ответы и верные по дням `{YYYY-MM-DD: {n, c}}` |
| `java-quiz.pending.v1` | есть несохранённые изменения |
| `java-quiz.reset.v1` | был сброс, старое облако не подтягивать |

Telegram: `POST /api/progress` → Worker → D1, подпись `initData` проверяется на
сервере, токен только в секретах Cloudflare. Слияние при старте: темы `max`,
SRS по большей серии, задачи объединением. Запись через 2 с; при ошибке —
пометка и повторы 2/10/60 с, досыл при возврате сети, приложения и запуске.
Сброс ставит маркер: пока пустой снимок не записан, старое облако не возвращается.

Напоминания: `POST /api/remind` (`mode: get|set`) хранит подписку в таблице
`users` (D1); Cron Worker раз в час присылает в Telegram «Пора повторить: N»
для просроченных SRS, не чаще раза в 20 часов. Нужен Start у бота, иначе
Telegram не даст написать.

## Фичи

- навигация «Темы / Практика / Прогресс», липкая шапка, сжатие при прокрутке;
- разбор неверных вариантов, пояснения, SRS (1→3→7→21→60 дней, ошибка → +10 мин);
- экзамен 20 вопросов / 20 минут; по выбранной лекции — только её вопросы;
  подтверждение выхода; черновик темы;
- экран вопроса: полоса прогресса, «твой выбор», разбор в три блока;
- результат: кольцо процента, главная кнопка, компактный разбор ошибок;
- «Мой прогресс»: сводка с точностью за неделю и дельтой, «последняя активность»
  в шапке, спарклайн (сегодня, серия, неделя), «Следующие шаги», список тем
  с меткой цели 80% и переходом на тренировку, «Ещё» (экзамен, поделиться,
  напоминания, сброс);
- практика: Wandbox, «Показать решение»; ссылка `#p=`; офлайн через SW;
- баннер повторений — янтарный акцент, иконка «повтор» перерисована в стиле набора;
  текст акцентом на мягких подложках использует `--accent-on-soft` (AA в обеих темах);
- темы: авто/светлая/тёмная, синхронизация цветов Telegram;
- доступность: focus-trap, Esc, возврат фокуса, `aria-pressed`, стрелки вкладок,
  `prefers-reduced-motion`.

## Тесты и CI

- `npm test` — 20 data + 7 check + 15 srs + 9 share + 11 cloud + 34 worker.
- `node tests/smoke.mjs` — 20 сценариев в headless Chrome (сам поднимает сервер).
- CI: GitHub Actions на push/PR (data, check, srs, share, cloud, worker).
- Локально: `python3 -m http.server 8123` (ES-модули не грузятся с `file://`).

## Релиз

```bash
npm run release "сообщение коммита"
```

`tools/release.mjs`: bump → тесты → коммит → пуш → ждёт, пока сайт отдаст версию.
Если Pages упал (бывает сбой образа Jekyll) — подскажет команду перезапуска.

## Решения и нюансы

- Java в лекции 1 названа «низкоуровневой» — в вопросах уточняется, что она
  высокоуровневая, но «ниже» Python по JVM и деталям.
- CloudStorage в Telegram на iOS не работает (issue #273) — синхронизация через Worker.
- Mini App: лого и название в шапке, системный «назад», вибрация; отступ шапки
  под кнопки Telegram только в fullscreen.
- Иконки — контурные SVG вручную; новые темы брать из Lucide/Tabler.
- Токен бота — только в секретах Cloudflare, не в коде и не в переписке.
- Код практики уходит на wandbox.org — личное не писать.

## История

- **01.12**: v1 (6 тем / 50 вопросов), ссылка с прогрессом, экзамен, PWA,
  вкладки лекций, переезд на `ward93-ux`.
- **02.12**: тесты + CI, офлайн, практика, лекция 2, прогресс, network-first;
  Mini App (viewport, BackButton, haptics); CloudStorage → Worker + D1;
  лекции 1–4 по конспектам; практика уровней 0–2; Java Time; дизайн-скилл,
  иконки, плоский список тем, типографика, цвета, навигация, мобильный,
  экран вопроса и результата, движение, доступность, светлая тема.

## Дальше

1. Лекция 5 «Первая Java программа» — усилить `codesnips`.
2. Лекции 6–7 «Объекты» — конструкторы, геттеры/сеттеры, `this`.
3. Лекция 8 «static/final», лекция 9 «Условия и циклы» — открыть уровень 2.
4. Далее по [docs/COURSE-MAP.md](docs/COURSE-MAP.md).
5. Бэклог — [ROADMAP.md](ROADMAP.md), дизайн — [DESIGN.md](DESIGN.md).
