# Worker синхронизации прогресса

Хранит прогресс в Cloudflare D1, проверяет подпись `initData` от Telegram.

## Что нужно

- аккаунт Cloudflare (бесплатный, без карты);
- токен бота (BotFather → `/revoke` → новый);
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
```

### 3. Привязка базы к Worker

Worker → **Settings** → **Bindings** → **Add** → **D1 database**:

- Variable name: `DB`
- Database: `java-quiz`

### 4. Секрет с токеном

Worker → **Settings** → **Variables and secrets** → **Add**:

- Type: **Secret**
- Name: `BOT_TOKEN`
- Value: новый токен бота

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

## Ограничения

- тело запроса ≤ 64 КБ;
- `auth_date` не старше 7 дней;
- D1 free: 5 ГБ, 100 000 записей в день.
