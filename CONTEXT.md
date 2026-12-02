# Контекст проекта

Обновлено 2026-12-02, версия **v46**. Кратко для продолжения работы.

## Что это

Тренажёр по Java для перехода в QA Automation: квиз по темам, интервальные повторения,
практика кода, экзамен. Статический сайт без сборки: HTML + CSS + ES-модули.
Цель — Middle QA Automation за 4–6 месяцев; программа курса разобрана в
[docs/COURSE-MAP.md](docs/COURSE-MAP.md).

| | |
|---|---|
| Папка | `default-workspace/java-quiz/` |
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |

## Структура

```
index.html, sw.js, manifest, css/styles.css
js/app.js        экраны, состояние, события
js/data.js       LESSONS, TOPICS, ALL_QUESTIONS
js/practice.js   PRACTICE_LEVELS, PRACTICE_TASKS (уровни 0–1)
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
docs/            ANALYSIS, COURSE-MAP, COURSE (исходник программы)
```

## Данные

- 4 лекции, 14 тем, 132 вопроса. Вопрос: `q`, `options[4]`, `correct`, `explain`,
  опционально `code`, `wrong[4]`.
- Практика: 22 задачи — уровень 0 (10, первые шаги), уровень 1 (4, классы и методы),
  уровень 2 (8, ветвления и циклы).
  Подсказки на уровне 0 все сразу, на уровне 1 — по одной.
- Задача: `id`, `level`, `title`, `description`, `starter`, `solution`, `hints[]`,
  `check {type, value, notContains?, codeIncludes?}`.

## Хранение

| Ключ | Что |
|---|---|
| `java-quiz.v1` | `topics[id]={best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | `"topicId:index": {streak, due, seen}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка лекции |
| `java-quiz.practice.v1` | `{taskId: {code, solved}}` |

**Синхронизация:** Mini App → `POST /api/progress` → Worker → D1. Подпись `initData`
проверяется на сервере; токен только в секретах Cloudflare. Слияние при старте
(темы `max`, SRS по большей серии, задачи объединением), запись через 2 с.

## Фичи

- навигация «Темы / Практика / Прогресс», скрывается в тесте;
- разбор неверных вариантов, пояснения, SRS (1→3→7→21→60 дней, ошибка → +10 мин);
- экзамен 20 вопросов / 20 минут, подтверждение выхода; черновик темы;
- перенос прогресса ссылкой; практика с проверкой по выводу и «Показать решение»;
- Mini App: своя шапка скрыта, системный «назад», вибрация, плашка облака;
- «Мой прогресс»: сводка, темы по лекциям, «Стоит подтянуть».

## Тесты и CI

- `npm test` — 20 data + 7 check + 9 share + 8 cloud.
- `node tests/smoke.mjs` — 20 сценариев в headless Chrome (сам поднимает сервер).
- CI: GitHub Actions на push/PR (data, check, share, cloud).
- Локально: `python3 -m http.server 8123` (ES-модули не грузятся с `file://`).

## Релиз

```bash
node tools/bump.mjs 37   # ?v=37 в импортах, кэш SW, версия в подвале
git add -A && git commit -m "..." && git push
```

## Правило содержания

Банк вопросов строится **по материалам лекций**. Дополнительные вопросы допустимы,
но тема помечается: `source` в `data.js` — «лекция 0/1/2», «черновик», «нужна сверка».
В карточке темы это видно бейджем.

## Решения и нюансы

- Java в лекции 0 названа «низкоуровневой» — в вопросе оговорено обратное.
- GC не отменяет утечек; дефолты полей ≠ локальные переменные — учтено.
- Код практики уходит на wandbox.org — личное не писать.
- CloudStorage на iOS не работает (issue #273) — синхронизация через Worker.
- Mini App открывается «шторкой»: отступ 8 px, в expanded — 56 px + safe area.
- Токен бота — только в секретах Cloudflare, не в коде и не в переписке.

## История

- **01.12**: v1 (6 тем / 50 вопросов), ссылка с прогрессом, экзамен, PWA, лекция 0,
  вкладки лекций, переезд на `ward93-ux`.
- **02.12**: тесты + CI, офлайн, практика кода, лекция 2, экран прогресса,
  network-first; Mini App (viewport, BackButton, haptics); CloudStorage → Worker + D1;
  v36 — уровень 1 практики и разбор программы курса.

## Дальше

1. **Лекция 3 «Классы и методы»**: 2 темы (~20 вопросов), 4 задачи, уровень 1 → уровень 2.
2. Далее по [docs/COURSE-MAP.md](docs/COURSE-MAP.md): объекты → static/final → условия →
   ООП → коллекции → Object → исключения → лямбды → многопоточность → JUnit.
3. Бэклог: `MainButton`, системные диалоги, светлая тема, стрик дней.
