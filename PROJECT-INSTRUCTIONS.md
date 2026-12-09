# Java Time — инструкция для нового агента

Это единственная точка входа для нового чата. Сначала прочитай этот файл, затем `CONTEXT.md`, `ROADMAP.md`, `docs/FEATURES.md`, `DESIGN.md` и `docs/COURSE-MAP.md`. Не меняй код, пока не проверишь `git status` и текущую задачу.

## 1. Проект

**Java Time** — русскоязычный тренажёр по Java для подготовки к Middle QA Automation.

- статический сайт без сборки: HTML + CSS + ES-модули;
- PWA + Telegram Mini App;
- 6 лекций, 20 тем, 178 вопросов, 34 задачи практики, 10 задач «Первой практики»;
- «Разбор»: 95 терминов, 15 код-разборов, 59 фраз, SRS;
- прогресс в localStorage + синхронизация через Cloudflare Worker + D1;
- админка бэклога на GitHub Issues / local-first доска;
- основной вход — Telegram Mini App на телефоне: 390 px, тач, safe-area, тёмная тема приоритет.

**Текущий релиз:** проверь `footer__version` на живом сайте. На момент записи — **0.251 live** (хром H2 без шапки, ADR-114), админка **admin-3**. Всегда сверяйся с `index.html`/живым URL, а не с этим текстом.

## 2. Расположение

```
/Users/vouba/Documents/deepseek-harness/default-workspace/
├── java-quiz/          # проект (рабочая папка агента)
├── course-source/      # исходники материалов вне git
├── лекции/             # конспекты вне git, НЕ удалять
└── designer-brief.txt
```

Рабочая папка: `/Users/vouba/Documents/deepseek-harness/default-workspace/java-quiz`.

## 3. Ссылки и доступы

| Что | Где |
|---|---|
| Сайт | https://ward93-ux.github.io/java-quiz/ |
| Админка | https://ward93-ux.github.io/java-quiz/admin/ |
| GitHub | https://github.com/ward93-ux/java-quiz |
| Remote | `git@github-ward:ward93-ux/java-quiz.git` |
| Worker | https://java-quiz-sync.u-vouba.workers.dev |
| Бот | @java_ur_bot |
| D1 | база `java-quiz`, id `fdc05ba6-9369-4bdb-84ee-175e8b7a0878`, binding `DB` |
| Cloudflare account | `39faf2e417975e0108ef481625918398` |

### Ключи и секреты — где лежат

- **`~/.dsh/.env`** — глобальные ключи машины: `CLOUDFLARE_API_TOKEN`, `GITHUB_TOKEN`. Загружать:
  ```bash
  set -a; . ~/.dsh/.env; set +a
  ```
  Не печатать, не коммитить, не пересылать в чат.
- **`.chrome-tmp/notify.key`** — локальный ключ `X-Notify-Key` для Telegram-уведомлений. В git не попадает; не печатать. Можно задать `NOTIFY_KEY` в env.
- **Cloudflare Worker secrets** — `BOT_TOKEN`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`, `NOTIFY_KEY`; лежат в Cloudflare, не в репозитории. Локально их нет.
- **Пароль админки** знает только владелец; не хардкодить.
- `worker/wrangler.toml` — локально/CI; не коммитить секреты.
- Если токена нет — сказать владельцу; не подменять «на глаз».

### D1 — читать можно, содержимое не выгружать

```bash
set -a; . ~/.dsh/.env; set +a
curl -sS -X POST \
 "https://api.cloudflare.com/client/v4/accounts/39faf2e417975e0108ef481625918398/d1/database/fdc05ba6-9369-4bdb-84ee-175e8b7a0878/query" \
 -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
 -H "Content-Type: application/json" \
 -d '{"sql":"SELECT COUNT(*) AS n FROM users"}'
```

Правила: читать агрегаты и состояние таблиц; **не выгружать** содержимое `progress`/`users`; в прод не писать без отдельной задачи; токен не печатать.

### Telegram-сообщения

```bash
node tools/notify.mjs "Текст сообщения"
node tools/notify.mjs --file /tmp/report.txt
```

Уходит через Worker `/api/telegram/notify`; ключ берётся из `.chrome-tmp/notify.key`, не печатается.

Если ошибка сети/таймаут:
- в РФ `workers.dev` часто недоступен без VPN — включить VPN;
- проверить `curl --noproxy '*' -sS https://java-quiz-sync.u-vouba.workers.dev/api/health`;
- системный PAC/прокси на Mac может ломать Node fetch; `--noproxy '*'` у curl помогает, для Node — выключить прокси/VPN;
- Worker считается живым, если `/api/health` отдаёт 200 с `db:true`.

Не отправлять секреты и персональные данные в Telegram.

## 4. Структура

```
index.html                 шапка, splash, док, точка входа
css/styles.css             все стили (секции, не дописывать в конец)
js/app.js                  роутинг, состояние, рендер
js/events.js               клики/клавиатура/history
js/screens/                home, lecture, block, practice, quiz, progress, explanation*
js/telegram.js             Telegram: fullscreen state machine, инсеты, кнопки
js/h2.js                   H2 brandline/compact, chrome metrics
js/splash.js               splash «Ось», тайминги, handoff, skip
js/theme.js                тема + is-theme-changing
js/storage.js              localStorage, snapshot, миграции
js/cloud.js, cloud-setup.js облако, очередь, состояния
js/data.js, practice*.js   контент (не менять без задачи)
worker/src/index.js        Worker API + D1 + Telegram
admin/                     доска бэклога
tests/                     Node/smoke/headless
tools/                     release.mjs, admin-release.mjs, notify.mjs
design/                    макеты, specs, baseline
docs/                      карта курса, handoff, QA, фичи
```

## 5. Команды

```bash
git status
npm test                 # 920 проверок
npm run smoke            # 119 сценариев, нужен Chrome
npm run css:check        # computed styles: 0 расхождений
npm run h2:headless      # 37 проверок H2
npm run splash:headless  # 25 проверок splash
npm run css:baseline     # переснять эталон (осознанное изменение)
```

Локальный сервер:

```bash
python3 -m http.server 8123
# http://127.0.0.1:8123/
```

Релиз приложения:

```bash
node tools/release.mjs "сообщение"
```

Админка:

```bash
node tools/admin-release.mjs "сообщение"
```

Worker деплоится GitHub Action при push в `worker/src/**`. Версию вручную не поднимать; `release.mjs` делает bump + SW + Pages.

## 6. Что нельзя трогать без отдельной задачи

- `js/data.js`, `js/practice.js`, `js/practice-blocks.js` — контент/задачи;
- `лекции/*.txt`, `course-source/` вне git;
- пороги 75%, порядок разблокировки, формат `java-quiz.*`;
- `docs/COURSE-MAP.md`;
- `docs/welcome.png`, `docs/bot-avatar.png`, `icons/icon-*`;
- секреты, `.env`, ключи;
- `worker/wrangler.toml` с секретами.

### Нумерация лекций и плана

В исходном плане Excel тема 5 — «Первая Java программа». В приложении она
реализована как **«Первая практика» после лекции 4**, а не как лекция 5.
Поэтому после 4-й лекции номера приложения на один меньше номеров Excel:

- Excel 5 → практика после лекции 4 (не лекция);
- Excel 6 «Объекты» и Excel 7 «Первое создание классов и объектов» → **лекция 5** «Объекты» (подтверждено владельцем: теория и практика обеих тем внутри неё);
- Excel 8 «Static final модификаторы доступа» → **лекция 6** «static, final, модификаторы доступа» (0.236);
- Excel 9 «Условия и циклы» → **лекция 7** (следующая).

Это сознательное решение, а не ошибка нумерации. Не «исправлять» его без
отдельного решения владельца. Подробная карта — `docs/COURSE-MAP.md`, §7.

## 7. Правила работы

1. Сначала `git status`, `CONTEXT.md`, `ROADMAP.md`; не начинать с кода.
2. Один писатель; не менять чужие зоны без задачи.
3. Один вопрос владельцу за раз; не выдавать пачку решений.
4. Макет утверждает владелец **до** кода; показывать кадры картинками/HTML, ждать «ок».
5. Для UI: 390 px эталон, 320 floor, тап ≥44, dark first, без hover-only.
6. **В git — только сайт и документы о нём.** Исходники (расшифровки, ДЗ, списки ситуаций), макеты, скриншоты, ТЗ и отчёты ролей, скиллы `.agents/` живут на компьютере и перечислены в `.gitignore`. Не коммитить сырьё и рабочие артефакты.
7. CSS: новый стиль в секцию компонента; после правки — `css:check`; осознанное изменение — отдельный baseline.
8. Данные и облачный формат — контракт; менять только с миграцией и тестом.
9. После релиза — обновить docs/issue/board, отправить Telegram.
10. Не печатать секреты; не коммитить `.env`, токены, `.chrome-tmp`.
10. Закрытая задача сначала ждёт проверки на проде: без замечаний — «Проверил на проде — в архив» (метка `archive`), с замечанием — «Вернуть в бэклог». Сама в архив не уезжает.

## 8. YouTube и видео лекций

- `tools/youtube-transcript.py` — выгрузка субтитров по URL/id в markdown с таймкодами;
- гид по субтитрам — локально, вне git;
- готовый пример — расшифровка лекции и её ревью; лежат локально, вне git.

Сырые транскрипты не коммитить без решения владельца; автосубтитры сверять
с печатным конспектом.

## 9. Агенты и скиллы

В DSH нет «постоянных» агентов проекта: есть **роли и скиллы**, а конкретные subagent-имена создаются на сессию. Не полагайся на имя из старого чата; смотри `list_agents` и создавай/переиспользуй.

Запуск:

```text
subagent(name:"analyst", prompt:"Загрузи skill dev-team-workflow, роль аналитик...")
send_message(agent:"developer", message:"...")
```

Правило: **любой внешний агент сначала загружает свой скилл через `skill` и подтверждает это**. Без подтверждения результат не принимать.

| Роль | Скилл | Что делает |
|---|---|---|
| Аналитик | `dev-team-workflow` (analyst) | ТЗ, числа, состояния, AC, риски |
| Скептик | `dev-team-workflow` (skeptic) | Ищет противоречия/невыполнимые AC |
| Разработчик | `dev-team-workflow` (developer) | Код строго по ТЗ, тесты |
| Тестировщик | `dev-team-workflow` (tester) | Автослой → изменения → риски → глазами |
| UI-дизайнер | `web-app-ux-ui-mobile-designer` | Экраны, состояния, 390/320 |
| Логотипный дизайнер | `web-logo-designer` | Знак, айдентика, splash-бренд |
| Архитектор | `web-app-architect` | ADR, надёжность, данные, стоимость |
| Чистка | `context-cleanup` | Документы/мусор, не код |

Порядок фичи: аналитик → скептик → гейт → разработчик → тестировщик → релиз. Крупную задачу резать на фазы с отдельными релизами. Артефакты ролей — файлами локально (вне git), не в чате.

## 10. Что уже сделано по #73

- research по fullscreen;
- ТЗ по splash (v0.7);
- 0.230–0.235: H2 brandline, splash A2 без имени, 1300 мс, анимация темы 0.170;
- 0.236: лекция 6 «static, final, модификаторы доступа»;
- 0.237–0.245: практика по лестнице; лекция 3 сокращена 12 → 8;
- 0.246: тесты считают контент из данных (#113);
- 0.248–0.251: ADR-114 — своя шапка только brandline (home/lecture/progress) и compact у задачи в режиме кода; 12 экранов без хрома, подписи контекста;
- Launch Mode Telegram = Fullscreen; entry 32/44 — fallback; своих exit-кнопок нет, выход нативной «∨»;
- `/start` ведёт в fullscreen + «Включить уведомления»;
- Worker live, build `64dc86f`; без VPN в РФ `workers.dev` может быть недоступен.

## 11. Ближайший план

1. Добить 0.234 (анимация темы) и проверить на телефоне.
2. Лекция 6 (#41) — конспект, вопросы, экзамен, практика; затем 7–8.
3. QA-хвост: splash 1,3 с, handoff, клавиатура 320, старый SW.
4. #111 RUM/cold-start; #10 CSP; #97/#95 безопасность.
5. Worker в РФ — отдельная задача: домен/VPS, если облако/код должны работать без VPN.

## 12. Проверка перед ответом

- `git status` чист/понятен;
- `npm test` и профильные headless зелёные;
- версия в footer совпадает с docs;
- issue/board обновлены;
- Telegram-сообщение отправлено, если это релиз/блокер.
