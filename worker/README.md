# Worker синхронизации прогресса

Хранит прогресс в Cloudflare D1, проверяет подпись `initData` от Telegram и
присылает напоминания о просроченных повторениях.

## Что нужно

- аккаунт Cloudflare (бесплатный, без карты);
- токен бота (BotFather → `/revoke` → новый);
- переменная `ALLOWED_ORIGINS` (опционально): домены через запятую, откуда разрешён
  доступ к Worker. По умолчанию `https://ward93-ux.github.io`.
- секрет `IP_SALT` — случайная строка для хеширования IP в счётчиках `/api/run`.
  Без него сырой IP всё равно не сохраняется, но соль обязательна в проде.
- база D1 и Worker.

## Настройка

### 1. Worker

Workers & Pages → **Create application** → **Create Worker** → имя `java-quiz-sync` → **Deploy**.

### 2. База D1

Workers & Pages → **D1 SQL Database** → **Create** → имя `java-quiz` → создать.

Открыть базу → **Console** → вставить содержимое `schema.sql` → **Execute**:

```sql
CREATE TABLE IF NOT EXISTS progress (
  user_id INTEGER PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 0,
  last_reminded INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backlog_cache (
  repo TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  synced_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS run_hits (
  key TEXT NOT NULL,
  window_kind TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_kind, window_start)
);

CREATE TABLE IF NOT EXISTS run_stats (
  day TEXT NOT NULL,
  provider TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  ms_sum INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, provider)
);

CREATE TABLE IF NOT EXISTS provider_state (
  provider TEXT PRIMARY KEY,
  last_ok INTEGER,
  last_ms INTEGER,
  last_kind TEXT,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT
);
```

### 3. Привязка базы к Worker

Worker → **Settings** → **Bindings** → **Add** → **D1 database**:

- Variable name: `DB`
- Database: `java-quiz`

### 4. Секреты и переменные

Worker → **Settings** → **Variables and secrets** → **Add**:

- Type: **Secret**
- Name: `BOT_TOKEN`
- Value: новый токен бота

Там же добавь секрет `IP_SALT` (случайная строка, например `openssl rand -hex 32`):
им хешируются IP в счётчиках `/api/run`.

Переменные лимитов `/api/run` — обычные **Text**-переменные (не секреты), все
опциональны:

| Переменная | По умолчанию | Что задаёт |
|---|---|---|
| `RUN_ENABLED` | `1` | `0` — полностью выключить запуск кода (kill switch) |
| `RUN_PER_MIN` | `20` | запусков в минуту с одного IP |
| `RUN_PER_HOUR` | `200` | запусков в час с одного IP |
| `RUN_PER_DAY` | `100` | запусков в сутки с одного IP |
| `RUN_DAY_GLOBAL` | `1000` | запусков в сутки на весь Worker |

Для heartbeat и алертов (#94) нужны те же `BOT_TOKEN` и `OWNER_ID` — числовой
Telegram id владельца (Text-переменная). Если `OWNER_ID` не задан, Worker берёт
`user_id` последнего пользователя из `users`; без получателя сообщения просто
не отправляются.

### 5. Код

Worker → **Edit code** → удалить всё → вставить `src/index.js` → **Deploy**.

### 6. Проверка

Открыть в браузере:

```
https://java-quiz-sync.<ваш-поддомен>.workers.dev/api/health
```

Должно быть: `{"ok":true}`.

## API

`POST /api/progress`

```json
{ "initData": "...", "mode": "load" }
{ "initData": "...", "mode": "save", "progress": { ... } }
```

Ответы:

```json
{ "progress": {...} | null, "updatedAt": "..." }
{ "ok": true, "updatedAt": "..." }
```

Ошибки: `401 unauthorized`, `400 bad-json`, `413 too-large`, `405 method-not-allowed`.

Сохранение (`mode: save`) возвращает **409 `stale-after-reset`**, если в облаке уже
лежит сброс новее присланного снимка (`stored.resetAt > progress.resetAt` и
`progress.updatedAt < stored.resetAt`). Клиент в этом случае принимает облачный
сброс вместо перезаписи.

`POST /api/admin/login`

```json
{ "password": "..." }
```

Ответ: `{ ok: true, token: "...", expiresIn: 43200000 }`. Токен — HMAC-подписанная
сессия на 12 часов, передаётся как `Authorization: Bearer <token>`.

Требуемые секреты Worker:

- `ADMIN_PASSWORD_HASH` — SHA-256 от пароля (hex, нижний регистр);
- `ADMIN_SESSION_SECRET` — случайная строка 32+ символа для подписи сессий;
- `GITHUB_TOKEN` — fine-grained PAT с правом **Issues: read/write** на `java-quiz`.

Хэш пароля:

```sh
read -rs -p "пароль: " P
printf '%s' "$P" | shasum -a 256 | cut -d' ' -f1   # → ADMIN_PASSWORD_HASH
openssl rand -hex 32                                # → ADMIN_SESSION_SECRET
```

`POST /api/backlog` — требует `Authorization: Bearer` от логина (или `token` в теле). Действия: `list` (без тел задач, чтобы ответ был < 16 КБ), `issue` (полное описание одной задачи), `create`, `update` (метки и состояние атомарно), `comment`, `delete` (только `archive`, через GraphQL), `state`, `labels`, `create-label`.

`POST /api/remind`

```json
{ "initData": "...", "mode": "get" }
{ "initData": "...", "mode": "set", "enabled": true }
```

Ответы:

```json
{ "ok": true, "enabled": false, "due": 0 }
{ "ok": true, "enabled": true }
```

`due` — сколько вопросов просрочено прямо сейчас. Ошибки:
`401 unauthorized`, `400 bad-json`, `400 bad-body`, `400 bad-mode`,
`400 bad-enabled`, `413 too-large`, `405 method-not-allowed`.

`POST /api/run` — прокси запуска Java на Wandbox/Paiza (браузеру мешает CORS
у провайдеров). Запрос:

```json
{ "source": "class Main { ... }" }
```

Порядок проверок: `Origin` → `Content-Type` → `RUN_ENABLED` → лимит по IP →
глобальный потолок → провайдеры.

| Ситуация | Ответ |
|---|---|
| `Origin` есть, но его нет в `ALLOWED_ORIGINS` | `403 forbidden-origin`, тело не читается |
| `Content-Type` не `application/json` | `415 unsupported-media-type` |
| `RUN_ENABLED=0` | `503 disabled`, провайдеры не вызываются |
| превышен лимит по IP (мин/час/сутки) | `429 rate-limited` + `Retry-After` (секунды) |
| превышен `RUN_DAY_GLOBAL` | `503 {"error":"busy"}` + `Retry-After` |
| пустой исходник / длиннее 20 000 символов | `400 empty-source` / `413 too-long` |

Запрос без `Origin` (curl, Telegram WebView) не блокируется — для него работает
лимит. `OPTIONS /api/run` возвращает `204` только для разрешённого `Origin`.

Лимиты хранятся в D1 `run_hits`: ключ — `sha256(CF-Connecting-IP + IP_SALT)` или
`global`, `window_kind` — `min` / `hour` / `day`, `window_start` — начало окна
(UTC). Сырой IP в базу и логи не попадает. Cron раз в час удаляет записи старше
2 суток.

На каждый запуск пишется JSON-лог и одна строка агрегата `run_stats`:

```json
{"event":"run","provider":"wandbox","ok":true,"kind":"ok","ms":812,"bytes":113}
```

В `run_stats` кроме провайдеров есть два служебных значения `provider`:

- `gate` — отказ на входе: лимит по IP (`429`), глобальный потолок или
  `RUN_ENABLED=0` (`503`). Показывает, сколько запусков отсекает защита;
- `busy` — запуск дошёл до провайдеров, но не ответил ни один (`503 busy`).

Исходный код в лог не пишется. Посмотреть логи: `npx wrangler tail`.

### `GET /api/health`

Без параметров отдаёт прежние флаги:

```json
{ "ok": true, "db": true, "auth": true, "admin": true, "build": "dev" }
```

`GET /api/health?deep=1` добавляет состояние запуска (ответ с
`Cache-Control: no-store`):

```json
{
  "ok": true, "db": true, "auth": true, "admin": true, "build": "dev",
  "runEnabled": true,
  "providers": {
    "wandbox": { "lastOk": 1796806800000, "ageSec": 42, "lastMs": 812, "lastKind": "ok" },
    "paiza":   { "lastOk": null, "ageSec": null, "lastMs": null, "lastKind": "timeout" }
  },
  "today": { "runs": 42, "ok": 40, "busy": 1, "gate": 3 }
}
```

- `providers` — из таблицы `provider_state`: время последнего **успеха**
  (`lastOk`, мс) и его возраст (`ageSec`), длительность последнего успешного
  запуска (`lastMs`) и тип последнего исхода (`lastKind`:
  `ok` / `compile` / `runtime` / `timeout` / `http` / `busy`);
- `today` — срез `run_stats` за текущие сутки UTC: `runs` — запуски,
  дошедшие до провайдеров, `ok` — из них успешных, `busy` — отказы обоих
  провайдеров, `gate` — отказы на входе;
- `runEnabled` — значение `RUN_ENABLED` из `runConfig` (kill switch).

Секретов, IP и исходного кода в ответе нет: `provider_state` хранит только
время, длительность и тип исхода.

## Напоминания

Раз в час Cron Trigger проверяет пользователей с включёнными напоминаниями.
Если в `srs` есть просроченные вопросы (`due <= Date.now()`) и с прошлого
напоминания прошло больше 20 часов, бот присылает одно сообщение с кнопкой Mini App.

### Точка входа из Telegram

Один раз после деплоя Worker вызови настройку (нужна админ-сессия):

```bash
curl -X POST https://java-quiz-sync.u-vouba.workers.dev/api/telegram/setup \
  -H 'content-type: text/plain' \
  -d '{"password":"..."}'
```

Или отправь `{ "token": "<admin session token>" }`. Endpoint сам вызовет
`setWebhook`, `setChatMenuButton` (кнопка Mini App), `setMyCommands`,
`setMyDescription`, `setMyShortDescription`. Секрет webhook выводится из
`ADMIN_SESSION_SECRET` — при его смене повтори настройку.

Роуты бота: `POST /api/telegram/webhook` (секрет из `ADMIN_SESSION_SECRET`),
`POST /api/telegram/send-file` (отправить файл владельцу, только админ) и
`POST /api/telegram/notify` (текст владельцу, ключ `X-Notify-Key` = секрет `NOTIFY_KEY`).

```bash
curl -X POST https://java-quiz-sync.u-vouba.workers.dev/api/telegram/notify \
  -H "Content-Type: application/json" \
  -H "X-Notify-Key: $NOTIFY_KEY" \
  -d '{"text":"Волна готова"}'
```

Удобная обёртка: `node tools/notify.mjs "текст"` (ключ из `.chrome-tmp/notify.key`).

`notify` нужен, чтобы агент или CI сообщал о готовности релиза без админ-доступа:
`send-file` умеет только файлы и требует админ-сессию.

`/start` присылает текст и фото с одной кнопкой «Открыть тренажёр»;
`/app`, `/review`, `/progress` — быстрые команды. Напоминания приходят
с кнопками «Повторить сейчас» и «Выключить напоминания».

### Start у бота

Telegram не даёт боту написать первым: сообщение можно отправить только в чат,
который пользователь открыл сам. Поэтому перед включением напоминаний нужно
нажать **Start** (или отправить `/start`) у бота.

`chat_id` личного чата равен `user_id` из `initData`, отдельной колонки в базе
не нужно. Если пользователь не начинал диалог, Bot API ответит `ok: false`,
Worker не обновит `last_reminded` и попробует снова через час.

### Схема

Применить обновлённую схему (добавлена таблица `users`):

```bash
npx wrangler d1 execute java-quiz --file=worker/schema.sql --remote
```

В дашборде то же самое: D1 → база `java-quiz` → **Console** → вставить
`schema.sql` → **Execute**.

### Cron Trigger

Если деплоите через `wrangler` и у вас есть `wrangler.toml`, добавьте в него
блок:

```toml
[triggers]
crons = ["0 * * * *"]
```

Или в дашборде: Worker → **Settings** → **Triggers** → **Cron Triggers** →
**Add Cron Trigger** → `0 * * * *`.

### Heartbeat и алерт

Тот же Cron раз в час, кроме напоминаний, шлёт владельцу (`OWNER_ID`) два вида
сообщений. Оба — только при работающем `BOT_TOKEN`; сбой отправки не мешает
напоминаниям.

**Heartbeat — раз в сутки в 09:00 UTC.** Короткий отчёт за текущие сутки UTC:

```
Java Quiz, 2026-12-09 (UTC)
Запусков: 42, ok: 40, busy: 1 (2%), gate: 3
wandbox: 4 мин назад, 812 мс
paiza: 2 ч назад, 1530 мс
```

`busy` — доля запусков, где не ответил ни один провайдер; `gate` — отказы на
входе. Возраст — от последнего успеха. Факт отправки хранится в `meta` под
ключом `heartbeat:YYYY-MM-DD`, поэтому повторный запуск в тот же день молчит.

**Алерт о деградации — не чаще раза в час.** Отправляется, если:

- за последний час провайдеров вызывали (`updated_at` в `provider_state`), и
- у **обоих** `last_ok` пустой или старше 30 минут.

Текст: «Алерт: оба провайдера запуска не отвечают» и по каждому провайдеру
возраст последнего успеха и тип последней ошибки. Если запусков не было —
алерта нет: ночная тишина не считается деградацией. Антиспам — ключ
`alert:providers` в `meta` (unix-мс последней отправки).

### Деплой

Основной путь — GitHub Actions: `.github/workflows/deploy-worker.yml`.

Один раз добавь в GitHub → Settings → Secrets and variables → Actions три секрета:

| Секрет | Где взять |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare → My Profile → API Tokens → шаблон **Edit Cloudflare Workers**, плюс `Account → D1 → Edit` (без него не развернуть D1-биндинг и не выполнить `wrangler d1 execute`). Свой токен: Workers Scripts: Edit + D1: Edit + Account Settings: Read |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare → Workers & Pages → справа Account ID |
| `D1_DATABASE_ID` | Cloudflare → Storage & Databases → D1 → база `java-quiz` → Database ID |

После этого: Actions → **deploy-worker** → **Run workflow**. Дальше любой пуш
в `worker/src/**` деплоит автоматически.

### Восстановление базы

D1 Time Travel включён всегда и бесплатен: откат на любую минуту за последние
7 дней (Workers Free) или 30 дней (Workers Paid). Отдельные бэкапы не нужны.

```bash
cd worker
npx wrangler d1 time-travel info DB                      # текущий букмарк
npx wrangler d1 time-travel restore DB --timestamp=<unix|RFC3339>
```

Восстановление перезаписывает базу на месте и печатает предыдущий букмарк —
им можно откатить сам откат. Нужен архив дольше окна — экспорт в R2 через
Workflows: https://developers.cloudflare.com/workflows/examples/backup-d1/

Токен живёт в двух местах: в секретах GitHub (деплой) и в `~/.dsh/.env`
(`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `D1_DATABASE_ID`) — чтобы
агент мог читать D1 запросами. При перевыпуске обновить оба, потом удалить
старый.

Важно: деплой кода не удаляет секреты Worker (`BOT_TOKEN`, `OWNER_ID`,
`GITHUB_TOKEN`, `ADMIN_PASSWORD_HASH`, `ADMIN_SESSION_SECRET`) и сохраняет
Cron Trigger `0 * * * *` — они описаны в CI-конфиге.

Ручной деплой (если нужно локально):

```bash
cp worker/wrangler.toml.example worker/wrangler.toml
# подставить database_id
npx wrangler deploy
```

`worker/wrangler.toml` в git не коммитится — CI собирает его из секретов.

### Проверка

`POST /api/remind` требует настоящий `initData` из `Telegram.WebApp`:

```bash
curl -X POST https://java-quiz-sync.<ваш-поддомен>.workers.dev/api/remind \
  -H 'content-type: application/json' \
  -d '{"initData":"<initData>","mode":"get"}'
```

Ответ: `{"ok":true,"enabled":false,"due":0}`. Сам `set` сообщение не отправляет —
после включения напоминаний и появления просроченных вопросов ближайший запуск
Cron отправит его. Факт доставки виден в чате Telegram, а запросы и ошибки
Worker — в логе:

```bash
npx wrangler tail
```

Проверить расписание локально, не ожидая часа:

```bash
npx wrangler dev --test-scheduled
curl "http://localhost:8787/__scheduled?cron=0+*+*+*+*"
```

## Ограничения

- тело запроса ≤ 64 КБ;
- исходник на `/api/run` ≤ 20 000 символов;
- `auth_date` не старше 7 дней;
- `/api/run`: 20/мин, 200/час и 100/сутки с одного IP, 1 000/сутки на Worker;
- D1 free: 5 ГБ, 100 000 записей в день (запуск кода — до 8 записей).
