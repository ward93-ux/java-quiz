# Java Time — инструкция для нового агента

Это единственная точка входа для нового чата/бота. Сначала прочитай этот файл,
затем `CONTEXT.md`, `ROADMAP.md`, `DESIGN.md`, `docs/COURSE-MAP.md`.
Не начинай менять код, пока не проверишь `git status` и не поймёшь текущую задачу.

## 1. Что за проект

**Java Time** — русскоязычный тренажёр по Java для подготовки к Middle QA Automation.

- статический сайт без сборки: HTML + CSS + ES-модули;
- PWA + Telegram Mini App;
- 4 лекции, 14 тем, 132 вопроса, 35 задач практики, 10 задач «Первой практики»;
- «Разбор»: 95 терминов, 15 код-разборов, 59 фраз, SRS;
- прогресс в localStorage, синхронизация через Cloudflare Worker + D1;
- админка бэклога на GitHub Issues;
- цель — пройти курс «Переход в QA Auto» за 4–6 месяцев.

**Основной вход — Telegram Mini App на телефоне.** Всё проектируем и проверяем
под мобильный Telegram (390 px, тач, safe-area, тема TG); десктоп и обычный
браузер поддерживаем рабочими, но силы и полировку туда не тратим.

## 2. Расположение

```
/Users/vouba/Documents/deepseek-harness/default-workspace/
├── java-quiz/                  # проект
├── course-source/              # исходные материалы (вне git проекта)
├── лекции/                     # конспекты вне проекта, НЕ удалять
└── designer-brief.txt          # бриф/инструкции дизайнера
```

Рабочая папка для агента: `/Users/vouba/Documents/deepseek-harness/default-workspace/java-quiz`.

## 3. Ссылки и доступы

| Что | Где |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Админка | https://ward93-ux.github.io/java-quiz/admin/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |
| Worker | https://java-quiz-sync.u-vouba.workers.dev |
| Telegram-бот | `@java_ur_bot` |
| D1 | база `java-quiz`, binding `DB` |
| GitHub Actions | `tests`, `deploy-worker`, `sync-backlog` |

Доступы:

- `GITHUB_TOKEN` лежит в `~/.dsh/.env`; **не печатать и не коммитить**;
- `BOT_TOKEN`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`,
  `CLOUDFLARE_API_TOKEN`, `D1_DATABASE_ID` — в секретах Cloudflare/GitHub;
  в локальном env их нет;
- пароль админки знает владелец; не хардкодить в репозиторий;
- для `setMyProfilePhoto` и Bot API нужен токен; локально его нет.
  Аватар отправляется в чат через `/api/telegram/send-file`, затем ставится
  владельцем через BotFather `/setuserpic`.

## 4. Версия и текущее состояние

- приложение: **0.188** (`footer__version`);
- админка: **admin-2** (`admin.js?v=admin-2`);
- Worker: свой, деплой через wrangler;
- 33 открытых задачи;
- 684 проверки (34 файла), smoke 105, CI зелёный;
- редизайн волнами: 0.171 фундамент (токены, шапка 52, док), 0.172 хотфикс
  кириллицы, 0.173 квиз и результат, 0.174 лекция и конспект, 0.175 прогресс;
- шапка — концепция C «Курсор» (`>_`), без плитки и без чипа «50 вопросов»;
- бот: welcome 1200×630 (`?v=4`), аватар 512×512;
- утверждённые макеты и дизайн-документ — `design/`; промежуточные ТЗ не хранятся.

## 5. Что нельзя трогать без отдельной задачи

- `js/data.js` — 132 вопроса, 14 тем, 4 лекции;
- `js/practice.js` — 35 задач;
- `js/practice-blocks.js` — 10 задач «Первой практики»;
- `лекции/*.txt` и `course-source/` вне репозитория;
- пороги 75%, порядок разблокировки лекций/практик/экзаменов;
- `docs/COURSE-MAP.md` — программа курса;
- `docs/welcome.png`, `docs/bot-avatar.png`, `icons/icon-*` — финальные ассеты;
- `.env`, секреты, токены;
- `worker/wrangler.toml` — только CI/локально, не коммитить.

## 6. Структура кода

```
index.html                 шапка, док, точка входа
css/styles.css             все стили
js/app.js                  роутинг, состояние, рендер
js/events.js               клики/клавиатура/история
js/screens/                home, lecture, block, practice, quiz, progress,
                           explanation*, explanation-srs
js/quiz-flow.js            квиз/экзамен/повторение
js/explanation-*.js        хаб, разделы, потоки, SRS
js/lecture-model.js        модель лекции: статус, лист причин
js/progress-model.js       модель прогресса: сводка, спарклайн, шаги
js/storage.js              localStorage, snapshot, миграции
js/cloud.js                слияние, API, очередь
js/cloud-setup.js          облако + Telegram + состояния
js/icons.js                <use> из icons/sprite.svg
icons/sprite.svg           иконки, включая theme-* и cloud-*
js/data.js, practice*.js   контент
admin/                     доска бэклога (local-first)
worker/src/index.js        Worker API + D1 + Telegram
tests/                     Node-тесты
tools/                     bump, release, admin-release
content-source/            канонические ситуации
docs/                      карта курса и скриншоты
```

## 7. Контент

- 95 терминов в 10 наборах;
- 15 код-разборов в 3 сессиях; два режима: вывод и «по строкам»;
- 59 фраз, 11 групп, 7 порций; режимы «Ситуации» и «Карточки»;
- 59 ситуаций: `content-source/phrase-situations.json` — канонический источник;
- «Разбор» открывается после `exams['3'] >= 75`, ничего не гейтит;
- preview `?preview=razbor|code|phrases` не пишет прогресс;
- SRS «Разбора»: интервалы 1→3→7→21→60, ошибка +10 минут.

## 8. Хранение и облако

Ключи: `java-quiz.v1`, `.srs.v1`, `.daily.v1`, `.quizdaily.v1`,
`.practice.v1`, `.draft.v1`, `.lecture.v1`, `.theme.v1`, `.pending.v1`,
`.reset.v1`, `.updated.v1`; «Разбор»: `.explanation.v1`,
`.explanation-code.v1`, `.explanation-phrase.v2`, `.explanation-srs.v1`.

- snapshot ≤ 60 КБ, Worker ≤ 64 КБ;
- merge: темы/SRS/практика/дни; «Разбор» по max; сброс — tombstone + 409;
- `warmup` остаётся в storage, но в облако не едет;
- Worker `list` — только D1-кэш, пагинация `limit`; `sync` отдельно;
- админка local-first: `backlog.json`/кэш + pending-очередь, не ждёт list.

## 9. Релизы

Три независимых процесса:

```bash
# приложение (bump + SW + Pages)
node tools/release.mjs "сообщение"

# админка (только admin-N, версия app не меняется)
node tools/admin-release.mjs "сообщение"

# Worker — автоматически при push в worker/src/**,
# workflow deploy-worker.yml
```

Не запускай `release.mjs` для изменений только в `admin/` или `worker/`.
Не поднимай версию вручную.

## 10. Тесты и проверки

```bash
npm test                 # 684 проверки
npm run smoke            # 105 сценариев, нужен Chrome
npm run css:check        # computed-стили: 0 расхождений с эталоном
npm run css:baseline     # переснять эталон (только осознанное изменение)
node .agents/skills/unprompted/scripts/slop-audit.mjs --strict index.html css/styles.css
```

Smoke запускается локально с сервером/Chrome; CI делает это сам.
Перед релизом обязательны `npm test`, smoke/аудит по задаче.

**CSS-правило.** Новый стиль — в секцию компонента, не в конец файла.
После правки `css/styles.css` — `npm run css:check` (эталон: 7 экранов ×
390/320 × тёмная/светлая = 28 состояний, `design/baseline/css.json`).
Осознанное изменение внешнего вида — отдельный коммит с `npm run css:baseline`
и объяснением в сообщении. `tests/css-structure.test.mjs` входит в `npm test`:
новые маркеры `PILOT/WAVE` и новые дубли простых классов падают; известные
перечислены в baseline теста и сокращаются при каждом схлопывании.

## 11. Инструменты и ИИ

- DSH workspace: `/Users/vouba/Documents/deepseek-harness/default-workspace`;
- глобальные скиллы: `.dsh/skills/` — `context-cleanup`, `web-logo-designer`,
  `web-app-ux-ui-mobile-designer`, `dev-team-workflow`; проектные `.agents/skills/`
  DSH автоматически не видит;
- `context-cleanup` — чистка проекта, не истории чата;
- `web-logo-designer` — знак/айдентика, `web-app-ux-ui-mobile-designer` — экраны,
  флоу и ревью мобильного веба; оба не пишут код приложения;
- утверждённые макеты и дизайн-документ: `design/` (в репозитории);
  краткий контракт компонентов — `DESIGN.md` §14; промежуточные ТЗ не хранятся;
- `dev-team-workflow` — разработка фичи по макету: аналитик → скептик → разработчик
  → тестировщик → деплой, с гейтами; умеет работать одной ролью, если указать её
  в начале запроса;
- отдельного API-ключа LLM в репозитории нет;
- для браузера: Chrome headless/CDP; локальный сервер:
  `python3 -m http.server 8123` из `java-quiz/`.

## 12. Открытый бэклог

Крупное:

- лекции 5–8 (#40–#43), затем уровень 2;
- QA-трек (#49), типы заданий (#46);
- дневной план (#47), экзамен-симулятор (#48);
- техдолг: #4–#7, #10, #24, #25, #36;
- дизайн-система (#45).

Полный список — `ROADMAP.md` и GitHub Issues.

## 13. Правила работы агента

1. Сначала `git status`, `CONTEXT.md`, `ROADMAP.md`; не начинать с кода.
2. Один писатель; не менять чужие зоны без задачи.
3. Не печатать секреты; не коммитить `.env`, токены, `worker/wrangler.toml`.
4. Не менять `js/data.js`, `practice.js`, пороги и разблокировки без явной задачи.
5. Для UI: макет — контракт; не «улучшать» тексты/иконки по вкусу.
6. **Макет волны утверждает владелец ДО кода.** Показываем кадры в чате
   (картинками, не ссылкой), ждём «ок» или правки. Без явного «ок» разработка
   не начинается — даже если кадры входят в общий утверждённый пакет.
   Утверждение одной волны не утверждает следующие.
7. UI решаем под Telegram Mini App на телефоне: 390 px — эталон, тач-таргеты
   ≥ 44 px, без hover-only эффектов, safe-area и полноэкранный режим TG.
   Десктоп и браузер — поддержка, не цель; отдельные проверки под них не
   добавляем, если не просили.
8. Не ломать функционал и данные. Ключи `java-quiz.*`, форма снимка и
   облачный формат — контракт: любой редизайн или рефакторинг обязан работать
   на старых данных. Меняешь модель данных — миграция в `migrateStorage`,
   подъём `SCHEMA_VERSION`, совместимость со старым снимком и тест на неё.
   UI не опирается на новые ключи до миграции.
9. После релиза закрывать выполненные задачи на доске.
10. Если задача неясна — коротко уточнить у владельца, не додумывать.
11. CSS: новый стиль — в секцию компонента, не в конец файла; после правки
    `css/styles.css` — `npm run css:check`.

## 14. Промт для нового бота

Скопируй в новый чат:

> Ты новый агент проекта **Java Time**.  
> Рабочая папка: `/Users/vouba/Documents/deepseek-harness/default-workspace/java-quiz`.  
> Сначала прочитай `PROJECT-INSTRUCTIONS.md`, затем `CONTEXT.md`, `ROADMAP.md`,
> `DESIGN.md` и `docs/COURSE-MAP.md`.  
> Не меняй `js/data.js`, `practice.js`, пороги разблокировок и секреты без
> отдельной задачи. Секреты не печатай.  
> Текущая версия 0.188, админка admin-2, Worker build `81e609a`.  
> Работаем по правилам из инструкции.  
> Моя задача: **[сюда задачу]**.  
> Перед изменениями покажи план и затронутые файлы; после — тесты и итог.

## 15. Быстрый чек-лист нового агента

- [ ] прочитал `PROJECT-INSTRUCTIONS.md`, `CONTEXT.md`, `ROADMAP.md`;
- [ ] `git status` чистый или понял локальные изменения;
- [ ] знаю версию приложения/админки/Worker;
- [ ] не трогаю данные, пороги и секреты;
- [ ] понимаю, какой процесс релиза нужен (app/admin/worker);
- [ ] после работы: тесты, diff, закрытие задачи.
