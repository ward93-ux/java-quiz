# Контекст проекта

Обновлено 2026-12-02, версия **v36**. Кратко для продолжения работы.

## Что это

Тренажёр по Java для перехода в QA Automation: квиз по темам, интервальные повторения,
практика кода, экзамен. Статический сайт без сборки: HTML + CSS + ES-модули.

Цель пользователя — Middle QA Automation за 4–6 месяцев; программа курса разобрана
в [docs/COURSE-MAP.md](docs/COURSE-MAP.md).

| | |
|---|---|
| Папка | `default-workspace/java-quiz/` |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |

## Структура

```
index.html              каркас, нижняя навигация, версия в подвале
sw.js                   service worker: network-first для кода, кэш иконок
css/styles.css          тёмная тема, адаптив, Telegram-режим
js/app.js               состояние, экраны, переходы, обработчики
js/data.js              LESSONS, TOPICS, ALL_QUESTIONS
js/practice.js          PRACTICE_LEVELS, PRACTICE_TASKS (уровни 0–1)
js/cloud.js             синхронизация через Worker (load/save/merge)
js/telegram.js          viewport, BackButton, closing confirmation, haptics
js/storage.js           прогресс, SRS, черновики, фильтр, практика
js/share.js             ссылка с прогрессом #p=
js/ui.js                модалки, тосты, баннер обновления
js/runner.js            запуск Java через Wandbox
js/util.js              escapeHtml, shuffle, plural, formatTime
js/vendor/              Telegram WebApp SDK (локально, MIT)
worker/                 Cloudflare Worker + D1 (синхронизация)
tests/                  data, check, share, cloud, smoke
tools/bump.mjs          версии ресурсов, кэш, подвал
docs/                   ANALYSIS, COURSE-MAP, COURSE (исходник программы)
```

## Данные

- `LESSONS` — 3 лекции (0, 1, 2). `TOPICS` — 11 тем, 102 вопроса.
- Вопрос: `q`, `options[4]`, `correct`, `explain`, опционально `code`, `wrong[4]`.
- Практика: 18 задач — уровень 0 (10, первые шаги), уровень 1 (8, ветвления и циклы).
- Задача: `id`, `level`, `title`, `description`, `starter`, `solution`, `hints[]`,
  `check {type, value, notContains?, codeIncludes?}`.
- Подсказки: уровень 0 — все сразу, уровень 1 — по одной.

## Хранение

| Ключ | Что |
|---|---|
| `java-quiz.v1` | прогресс: `topics[id]={best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | повторения: `"topicId:index": {streak, due, seen}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка лекции |
| `java-quiz.practice.v1` | `{taskId: {code, solved}}` |

**Синхронизация:** Telegram Mini App → `POST /api/progress` → Cloudflare Worker →
D1. Подпись `initData` проверяется на сервере (HMAC, токен только в секретах Cloudflare).
При старте локальный и облачный снимки сливаются; запись через 2 с после изменения.
Правила: темы — `best=max`, SRS — по большей серии, задачи — объединение решённых.

## Фичи

- навигация «Темы / Практика / Прогресс», скрывается в тесте;
- разбор неверных вариантов, пояснения, SRS (1→3→7→21→60 дней, ошибка → +10 мин);
- экзамен 20 вопросов / 20 минут, подтверждение выхода;
- черновик незаконченной темы;
- перенос прогресса ссылкой (темы, точность, задачи с кодом);
- практика кода: Wandbox, «Показать решение», проверка по выводу;
- Mini App: своя шапка скрыта (в Telegram своя), системная кнопка «назад», вибрация;
- экран «Мой прогресс»: сводка, темы по лекциям, «Стоит подтянуть».

## Тесты и CI

- `npm test` — 20 data + 7 check + 9 share + 8 cloud.
- `node tests/smoke.mjs` — 20 сценариев в headless Chrome (сам поднимает сервер).
- CI: GitHub Actions на push/PR (data, check, share, cloud); smoke — локально.
- Локально: `python3 -m http.server 8123` (ES-модули не грузятся с `file://`).

## Релиз

```bash
node tools/bump.mjs 37   # ?v=37 во всех импортах, кэш SW, версия в подвале
git add -A && git commit -m "..." && git push
```

GitHub Pages подхватывает за ~1 минуту (HTML может кэшироваться до 10 минут).

## Решения и нюансы

- Java в лекции 0 названа «низкоуровневой» — в вопросе оговорено, что она высокоуровневая.
- GC не отменяет утечек; дефолтные значения полей ≠ локальные переменные — учтено.
- Код практики уходит на wandbox.org — личное туда не писать.
- CloudStorage в Telegram на iOS не работает (issue #273) — отказались в пользу Worker.
- Mini App открывается «шторкой»; отступ сверху 8 px, expanded — 56 px + safe area.
- Токен бота нельзя хранить в коде и переписке — только в секретах Cloudflare.

## История (кратко)

- **01.12**: v1 (6 тем / 50 вопросов), ссылка с прогрессом, экзамен, PWA, лекция 0,
  вкладки лекций, переезд на `ward93-ux`.
- **02.12**: тесты + CI, офлайн (SW), практика кода, лекция 2, экран прогресса,
  network-first (фикс «старой версии»); Telegram Mini App: viewport, BackButton, haptics;
  CloudStorage не заработал → Worker + D1; v36 — практика уровня 1 и разбор программы курса.

## Дальше

1. **Лекция 3 «Классы и методы»** — 2 темы (~20 вопросов), 4 задачи практики,
   текущий уровень 1 перенести в уровень 2.
2. Далее по [docs/COURSE-MAP.md](docs/COURSE-MAP.md): объекты → static/final →
   условия и циклы → ООП → коллекции → Object → исключения → лямбды → многопоточность → JUnit.
3. Бэклог: `MainButton`, системные диалоги, светлая тема, стрик дней.
