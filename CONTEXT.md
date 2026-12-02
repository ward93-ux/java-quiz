# Контекст проекта

Обновлено 2026-12-02, версия **v49**. Кратко для продолжения работы.

## Что это

Тренажёр по Java для курса «Переход в QA Auto»: квиз по темам, интервальные
повторения, практика кода, экзамен. Статический сайт без сборки: HTML + CSS + ES-модули.
Цель — Middle QA Automation за 4–6 месяцев; программа курса — в
[docs/COURSE-MAP.md](docs/COURSE-MAP.md).

| | |
|---|---|
| Папка | `default-workspace/java-quiz/` |
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |

## Содержание

4 лекции курса, 14 тем, 132 вопроса. В интерфейсе лекции нумеруются 1–4,
внутри `data.js` id остаются 0–3.

| Курс | Лекция в приложении | Темы |
|---|---|---|
| 1. Как выбрать язык | Лекция 1 | computer, languages, choosing |
| 2. Java и её характеристики | Лекция 2 | basics, tools, bytecode, typing, styles, memory |
| 3. Переменные и примитивы | Лекция 3 | variables, primitives, codesnips |
| 4. Классы и методы | Лекция 4 | classes, methods |

**Правило содержания:** банк вопросов строится по конспектам лекций
(`лекции/лекция-1…4.txt`). Дополнения допустимы, но помечаются в `explain`.
У темы есть поле `source` — номер лекции; на карточке оно показывается бейджем,
если источник не подтверждён.

## Практика

22 задачи, проверка через Wandbox по выводу программы.

| Уровень | Тема | Задач |
|---|---|---|
| 0 | Первые шаги | 10 |
| 1 | Классы и методы | 4 (`cls-t1…t4`) |
| 2 | Ветвления и циклы | 8 (`l1-t1…t8`, id сохранены) |

Задача: `id`, `level`, `title`, `description`, `starter`, `solution`, `hints[]`,
`check {type, value, notContains?, codeIncludes?}`. Подсказки: уровень 0 — все,
уровень 1+ — по одной.

## Структура

```
index.html, sw.js, manifest.webmanifest, css/styles.css
js/app.js        экраны, состояние, события
js/data.js       LESSONS, TOPICS, ALL_QUESTIONS
js/practice.js   PRACTICE_LEVELS, PRACTICE_TASKS
js/cloud.js      синхронизация: load/save/merge
js/telegram.js   viewport, BackButton, closing, haptics
js/storage.js    прогресс, SRS, черновики, практика
js/share.js      ссылка #p=
js/ui.js         модалки, тосты, баннер обновления
js/runner.js     запуск Java через Wandbox
js/util.js       escapeHtml, shuffle, plural, formatTime
js/vendor/       Telegram WebApp SDK (локально, MIT)
worker/          Cloudflare Worker + D1
tests/           data, check, share, cloud, smoke
tools/bump.mjs   версии ресурсов, кэш, подвал
tools/release.mjs релиз: bump → тесты → пуш → проверка живой версии
DESIGN.md        дизайн-контракт (архетип instrument)
.agents/skills/  скилл /unprompted: аудит, контраст, архетипы
лекции/          конспекты лекция-0…3.txt (номера файлов ≠ номерам курса)
```

## Хранение и синхронизация

| Ключ | Что |
|---|---|
| `java-quiz.v1` | `topics[id]={best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | `"topicId:index": {streak, due, seen}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка лекции (id 0–3) |
| `java-quiz.practice.v1` | `{taskId: {code, solved}}` |

В Telegram прогресс уходит в `POST /api/progress` → Worker → D1. Подпись `initData`
проверяется на сервере, токен бота только в секретах Cloudflare. Слияние при старте:
темы `max`, SRS по большей серии, задачи объединением. Запись — через 2 с после изменения. При ошибке ставится пометка в
`localStorage` (`java-quiz.pending.v1`), повторы через 2/10/60 с, досыл при возврате
сети, возврате в приложение и при следующем запуске.
Вне Telegram всё локально, перенос — ссылкой `#p=`.

## Фичи

- навигация «Темы / Практика / Прогресс», скрывается в тесте;
- разбор неверных вариантов, пояснения, SRS (1→3→7→21→60 дней, ошибка → +10 мин);
- экзамен 20 вопросов / 20 минут, подтверждение выхода; черновик темы;
- практика с проверкой по выводу и «Показать решение»;
- Mini App: лого и название в шапке, системный «назад», вибрация, статус облака;
- «Мой прогресс»: сводка, темы по лекциям, «Стоит подтянуть».

## Дизайн

Направление — `instrument`: тёмный приборный интерфейс, один янтарный акцент,
контурные SVG-иконки (14 тем + повторение/все темы/экзамен), без эмодзи.
Темы — плоский список с хайрлайн-разделителями: иконка, название, процент справа,
описание и строка «вопросы / действие». Цвета — только через токены (`--accent`, `--ok`, `--bad`, `--border-strong`,
`--code-bg` и т.д.), состояния ответа различаются цветом **и** формой.
Шапка закреплена сверху и сжимается при прокрутке (логотип меньше, подпись
скрывается), высота пишется в `--topbar-h`. Вкладки лекций прокручиваются,
активная подъезжает в центр, у краёв — маска-затухание. Типографика: токены `--fs-*`, крупный
заголовок вопроса 20–24 px с трекингом `-0.02em`, моно-цифры для чисел и таймера. Контракт — [DESIGN.md](DESIGN.md).
Проверки:

```bash
node .agents/skills/unprompted/scripts/slop-audit.mjs index.html css/styles.css
node .agents/skills/unprompted-a11y/scripts/contrast-check.mjs --fg "#8b9aab" --bg "#0b0f14"
```

Текущий результат: Craft Score 96/100 (A), контраст 6.69:1 (AA).
Одно предупреждение — ложное: правило U-11 ловит `@media (min-width: 721px)`.

## Тесты и CI

- `npm test` — 20 data + 7 check + 9 share + 11 cloud + 16 worker.
- `node tests/smoke.mjs` — 20 сценариев в headless Chrome (сам поднимает сервер).
- CI: GitHub Actions на push/PR (data, check, share, cloud).
- Локально: `python3 -m http.server 8123` (ES-модули не грузятся с `file://`).

## Релиз

```bash
npm run release "сообщение коммита"
```

Скрипт `tools/release.mjs` поднимает версию, прогоняет тесты, коммитит, пушит
и ждёт, пока сайт начнёт отдавать новую версию. Если сборка Pages упала
(бывает сбой загрузки образа Jekyll) — скажет, что делать. Вручную:
`node tools/bump.mjs 54` + `git add -A && git commit && git push`.

## Решения и нюансы

- Банк вопросов — из лекций; дополнительные вопросы помечаются в пояснении.
- Java в лекции 1 названа «низкоуровневой» — в вопросах уточняется, что это
  высокоуровневый язык, но «ниже» Python по JVM и деталям.
- CloudStorage в Telegram на iOS не работает (issue #273) — синхронизация через Worker.
- Mini App открывается «шторкой»; отступ 8 px, в expanded — 56 px + safe area.
- Токен бота — только в секретах Cloudflare, не в коде и не в переписке.
- Код практики уходит на wandbox.org — личное не писать.

## История

- **01.12**: v1 (6 тем / 50 вопросов), ссылка с прогрессом, экзамен, PWA, лекция 0,
  вкладки лекций, переезд на `ward93-ux`.
- **02.12**: тесты + CI, офлайн, практика кода, лекция 2, экран прогресса,
  network-first; Mini App (viewport, BackButton, haptics); CloudStorage → Worker + D1;
  лекции 1–4 выровнены по конспектам; практика уровней 0–2; проект переименован в Java Time.

## Дальше

1. **Лекция 5 «Первая Java программа»** — тема `codesnips` пока частичная.
2. **Лекции 6–7 «Объекты»** — конструкторы, геттеры/сеттеры, `this`.
3. **Лекция 8 «static/final»**, **лекция 9 «Условия и циклы»** — открывает уровень 2.
4. Далее по [docs/COURSE-MAP.md](docs/COURSE-MAP.md): ООП → данные → коллекции →
   `Object` → исключения → лямбды → многопоточность → JUnit.
5. Бэклог и порядок работ — в [ROADMAP.md](ROADMAP.md).
