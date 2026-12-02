# Контекст проекта

Сжатая версия для продолжения работы. Обновлено 2026-12-02.

## Что это

Тренажёр по основам Java для перехода в QA Automation. Статический сайт без сборки:
HTML + CSS + ES-модули. Конспекты лекций — в `../лекции/`.

| | |
|---|---|
| Папка | `default-workspace/java-quiz/` |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` (алиас в `~/.ssh/config`) |

## Структура

```
index.html              каркас + верхняя навигация + версия в подвале
sw.js                   service worker: network-first для кода, cache-first для иконок
manifest.webmanifest    PWA
css/styles.css          тёмная тема, адаптив, навигация, практика
js/data.js              LESSONS, TOPICS, ALL_QUESTIONS
js/practice.js          задачи практики по уровням
js/runner.js            запуск Java через Wandbox + сравнение вывода
js/storage.js           прогресс, SRS, черновики, фильтр лекций, практика
js/share.js             прогресс в ссылку #p=
js/ui.js                модалки, тосты, баннер обновления
js/util.js              escapeHtml, shuffle, plural, formatTime
js/app.js               состояние, экраны, переходы, события
tests/                  data.test.mjs, check.test.mjs (CI), smoke.mjs
tools/make_icons.py     генератор иконок
practice/               задачи уровня 0 для локального запуска
```

## Данные

- `LESSONS` — 3 лекции (0, 1, 2).
- `TOPICS` — 11 тем, у каждой `lesson`; 102 вопроса.
- Вопрос: `q`, `options[4]`, `correct`, `explain`, опционально `code` и `wrong[4]`
  (`null` на месте верного варианта).
- Практика: `id`, `level`, `title`, `description`, `starter`, `solution`, `hints[]`,
  `check {type: exact|containsAll, value, notContains?, codeIncludes?}`.

## localStorage

| Ключ | Что |
|---|---|
| `java-quiz.v1` | прогресс: `topics[id]={best,attempts}`, `attempts`, `correct` |
| `java-quiz.srs.v1` | повторения: `"topicId:index": {streak, due, seen}` |
| `java-quiz.draft.v1` | черновик темы |
| `java-quiz.lecture.v1` | активная вкладка лекции |
| `java-quiz.practice.v1` | код и статус задач: `{taskId: {code, solved}}` |

## Фичи

- навигация «Темы / Практика / Прогресс», липкая, скрывается в тесте;
- практика: фидбэк + пояснение, разбор неверных вариантов (`wrong`), SRS;
- экзамен: 20 вопросов / 20 минут, таймаут, подтверждение выхода;
- черновик незаконченной темы, продолжение с места;
- перенос прогресса ссылкой: темы (`best = max`), точность и решённые задачи практики; офлайн через SW;
- Telegram Mini App: прогресс в Cloudflare D1 через Worker (`/api/progress`),
  проверка подписи initData на сервере, слияние при старте, плашка синхронизации;
  токен бота хранится только в секретах Cloudflare;
- практика кода: 10 коротких задач, Wandbox, «Показать решение»;
- экран «Мой прогресс»: сводка, темы по лекциям, «Стоит подтянуть».

## Тесты и CI

- `npm test` — 20 проверок данных и логики (без браузера).
- `npm run smoke` — 20 сценариев в headless Chrome (сам поднимает сервер и профиль).
- CI: GitHub Actions на push/PR, только data-тесты.
- Локальный запуск: `python3 -m http.server 8123` (ES-модули не грузятся с `file://`).

## История

- **01.12**: v1 — 6 тем / 50 вопросов, деплой на vouba; ссылка с прогрессом;
  спринт 1 (черновик, экзамен, PWA-иконки); лекция 0 (+19 вопросов); вкладки лекций;
  переезд на `ward93-ux`.
- **02.12**: спринт 4 (тесты + CI); офлайн (SW); практика кода (10 задач);
  лекция 2 (+21 вопрос); спринт 6 (код-вопросы, разбор вариантов);
  экран «Мой прогресс»; навигация + network-first (фикс «старой версии»).

## Нюансы

- В лекции 0 Java названа «низкоуровневой» — в вопросе оговорено, что она высокоуровневая.
- GC не отменяет утечек — сформулировано в вопросах.
- Дефолтные значения полей ≠ локальные переменные — отмечено в пояснениях.
- Код практики уходит на wandbox.org — не писать личное.
- При релизе менять `CACHE` в `sw.js` и версию в подвале `index.html`.

## Дальше

См. `ROADMAP.md` и `GOALS.md`.
