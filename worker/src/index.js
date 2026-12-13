/* Cloudflare Worker: синхронизация прогресса Java Quiz.
   Проверяет initData от Telegram и хранит снимок прогресса в D1.

   Переменные окружения:
     BOT_TOKEN — токен бота (секрет)
     DB        — привязка D1 (база java-quiz)
     IP_SALT   — секрет для хеширования IP в счётчиках /api/run
     RUN_ENABLED, RUN_PER_MIN, RUN_PER_HOUR, RUN_PER_DAY, RUN_DAY_GLOBAL —
       лимиты /api/run (значения по умолчанию — в RUN_DEFAULTS)

   Схема:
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
     run_hits / run_stats — счётчики и агрегаты запусков кода;
     provider_state — последний успех/ошибка Wandbox и Paiza;
     meta — ключи планировщика (heartbeat, антиспам алертов).

   Напоминания о просроченных повторениях шлёт Cron Trigger раз в час.
   В 09:00 UTC он же отправляет суточный heartbeat и алерт о деградации. */

import { closeStaleQuizzes, handleQuizUpdate, maybeSendDailyQuiz } from "./quiz-runtime.js";

const DEFAULT_ORIGIN = "https://javatime.ru";
const APP_URL = "https://javatime.ru/";
const FULLSCREEN_URL = "https://t.me/java_ur_bot/javatime?mode=fullscreen";
const MAX_BODY = 64 * 1024;
const AUTH_TTL = 7 * 24 * 60 * 60;
const REMIND_INTERVAL = 20 * 60 * 60 * 1000;

const allowedOrigins = (env) =>
  String((env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGIN)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

/* Чужой/пустой Origin не должен получать ACAO первого разрешённого домена:
   иначе браузер пишет CORS-ошибку, а в аналитике остаётся 200. */
const isOriginAllowed = (env, origin) =>
  Boolean(origin) && allowedOrigins(env).includes(origin);

/* Синхронизация: для этих маршрутов CORS строгий (403 без ACAO). */
const SYNC_PATHS = new Set(["/api/progress", "/api/remind", "/api/run"]);

const cors = (response, env, request) => {
  const origin = request ? request.headers.get("Origin") : "";
  if (isOriginAllowed(env, origin)) {
    response.headers.set("Access-Control-Allow-Origin", origin);
  }
  response.headers.set("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
  response.headers.set("Access-Control-Max-Age", "600");
  response.headers.set("Access-Control-Expose-Headers", "X-Request-Id");
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Vary", "Origin");
  return response;
};

/* Возраст подписи initData в днях — для отладки 401 без содержимого. */
const initDataAgeDays = (initData) => {
  try {
    const authDate = Number(new URLSearchParams(initData || "").get("auth_date") || 0);
    if (!authDate) return null;
    const days = (Date.now() / 1000 - authDate) / 86400;
    return Math.max(0, Math.round(days * 10) / 10);
  } catch (error) {
    return null;
  }
};

/* Один sync-лог на запрос: режим, байты, секции, причина полного снимка,
   коды. В тестах и локально без BUILD молчим, чтобы не засорять вывод. */
const logSync = (env, request, info) => {
  if (!env || !env.BUILD) return;
  try {
    const field = (value) => (value === undefined ? null : value);
    console.log(
      JSON.stringify({
        event: "sync",
        route: info.route,
        mode: info.mode || null,
        status: info.status || null,
        ms: info.startedAt ? Date.now() - info.startedAt : null,
        origin: request.headers.get("Origin") || "",
        build: env.BUILD,
        initAgeDays: initDataAgeDays(info.initData),
        bytes: field(info.bytes),
        kind: field(info.kind),
        why: field(info.why),
        base: field(info.base),
        baseReset: field(info.baseReset),
        rev: field(info.rev),
        sections: field(info.sections),
        patchBytes: field(info.patchBytes),
        setCount: field(info.setCount),
        delCount: field(info.delCount),
        skipped: field(info.skipped),
        error: field(info.error),
        client: field(info.client),
      })
    );
  } catch (error) {
    /* лог не должен ломать sync */
  }
};

const withSyncLog = async (route, request, env, fn) => {
  const startedAt = Date.now();
  const info = { route, startedAt, mode: null, initData: "", bytes: null };
  const response = await fn(info);
  logSync(env, request, { ...info, status: response.status });
  return response;
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

const toHex = (buffer) =>
  [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");

const hmac = async (keyBytes, message) => {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes instanceof Uint8Array ? keyBytes : new Uint8Array(keyBytes),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
};

const verifyInitData = async (initData, botToken) => {
  if (!initData || !botToken) return null;

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return null;

  params.delete("hash");
  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");

  const secret = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  const computed = toHex(await hmac(secret, dataCheckString));

  if (computed !== hash) return null;

  const authDate = Number(params.get("auth_date") || 0);
  if (!authDate || Date.now() / 1000 - authDate > AUTH_TTL) return null;

  try {
    const user = JSON.parse(params.get("user") || "null");
    if (!user || !user.id) return null;
    return user;
  } catch (error) {
    return null;
  }
};

/* ---------- Напоминания ---------- */

const parseProgressData = (raw) => {
  try {
    const data = JSON.parse(raw);
    return data && typeof data === "object" ? data : null;
  } catch (error) {
    return null;
  }
};

const countDue = (data, now = Date.now()) => {
  const srs = data && data.srs;
  if (!srs || typeof srs !== "object") return 0;

  let due = 0;
  for (const record of Object.values(srs)) {
    if (record && typeof record.due === "number" && record.due <= now) due += 1;
  }
  return due;
};

const questionsWord = (count) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return "вопрос";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "вопроса";
  return "вопросов";
};

const reminderText = (due) => `Пора повторить: ${due} ${questionsWord(due)} по Java.`;

const reminderKeyboard = {
  inline_keyboard: [
    [{ text: "Повторить сейчас", web_app: { url: `${APP_URL}?start=review` } }],
    [{ text: "Открыть приложение", web_app: { url: APP_URL } }],
  ],
};

const sendReminder = async (botToken, userId, due) => {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: userId,
      text: reminderText(due),
      disable_web_page_preview: true,
      reply_markup: reminderKeyboard,
    }),
  });

  const result = await response.json().catch(() => null);
  return Boolean(result && result.ok);
};

const telegramApi = async (env, method, payload) => {
  const token = env.BOT_TOKEN;
  if (!token) {
    const error = new Error("no-bot-token");
    error.status = 0;
    throw error;
  }

  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || !data || !data.ok) {
    const error = new Error(`telegram-${method}`);
    error.status = response.status || 0;
    throw error;
  }
  return data.result;
};

const ownerChatId = async (env, preferred) => {
  const direct = Number(preferred) || Number(env.OWNER_ID);
  if (direct) return direct;

  if (!env.DB) return 0;
  try {
    const row = await env.DB.prepare(
      "SELECT user_id FROM users ORDER BY updated_at DESC LIMIT 1"
    ).first();
    return row ? Number(row.user_id) || 0 : 0;
  } catch (error) {
    return 0;
  }
};

const notifyQuestion = async (env, number, question, kind = "question") => {
  if (!env.BOT_TOKEN) return { ok: false, reason: "no-bot-token" };

  const chatId = await ownerChatId(env);
  if (!chatId) return { ok: false, reason: "no-chat" };

  const repo = env.GITHUB_REPO || DEFAULT_REPO;
  let title = `#${number}`;
  try {
    const issue = await github(env, `/repos/${repo}/issues/${number}`);
    if (issue && issue.title) title = issue.title;
  } catch (error) {
    /* уведомление не должно ломать комментарий */
  }

  const excerpt = String(question || "").trim().slice(0, 500);
  const adminUrl = `${APP_URL}admin/`;
  const label = kind === "answer" ? "Ответ" : "Новый вопрос";

  try {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: `${label} по задаче #${number}\n${title}\n\n${excerpt}\n\n${adminUrl}`,
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [[{ text: "Открыть доску", url: adminUrl }]],
      },
    });
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: `telegram-${error.status || 0}` };
  }
};

const telegramSecret = async (env) => {
  if (!env || !env.ADMIN_SESSION_SECRET) return "";
  return sha256Hex(`telegram:${env.ADMIN_SESSION_SECRET}`);
};

const WELCOME_IMAGE = `${APP_URL}docs/welcome.png?v=4`;

const WELCOME_TEXT = `Привет. Сколько времени?

Время Java.

Лекции, вопросы с разбором и задачи по коду — плюс повторения, чтобы всё не выветрилось. Когда пора повторить — напомню.

Открывай тренажёр кнопкой ниже.`;

const welcomeKeyboard = {
  inline_keyboard: [
    [{ text: "Открыть тренажёр", url: FULLSCREEN_URL }],
    [{ text: "Включить уведомления", callback_data: "remind:on" }],
  ],
};

const handleTelegramUpdate = async (env, update) => {
  /* Квиз обрабатывает только свои апдейты; остальное уходит дальше. */
  try {
    if (await handleQuizUpdate(env, update)) return;
  } catch (error) {
    /* сбой квиза не должен ломать напоминания */
  }

  const callback = update && update.callback_query;
  if (callback) {
    const isOn = callback.data === "remind:on";
    const isOff = callback.data === "remind:off";
    if ((isOn || isOff) && env.DB) {
      try {
        if (isOn) {
          await env.DB.prepare(
            `INSERT INTO users (user_id, enabled, last_reminded, updated_at)
             VALUES (?, ?, 0, ?)
             ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`
          )
            .bind(callback.from.id, 1, new Date().toISOString())
            .run();
        } else {
          await env.DB.prepare("UPDATE users SET enabled = 0, updated_at = ? WHERE user_id = ?")
            .bind(new Date().toISOString(), callback.from.id)
            .run();
        }
      } catch (error) {
        /* ignore */
      }
    }
    await telegramApi(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: isOn ? "Уведомления включены" : "Напоминания выключены",
    }).catch(() => {});
    return;
  }

  const message = update && update.message;
  if (!message || !message.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();
  const command = text.split(/\s+/)[0];

  if (command === "/start") {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: WELCOME_TEXT,
      disable_web_page_preview: true,
    }).catch(() => {});

    try {
      await telegramApi(env, "sendPhoto", {
        chat_id: chatId,
        photo: WELCOME_IMAGE,
        disable_notification: true,
        reply_markup: welcomeKeyboard,
      });
    } catch (error) {
      await telegramApi(env, "sendMessage", {
        chat_id: chatId,
        text: "Открывай тренажёр:",
        reply_markup: welcomeKeyboard,
      }).catch(() => {});
    }
    return;
  }

  if (command === "/app") {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: "Открывай тренажёр:",
      reply_markup: { inline_keyboard: [[{ text: "Открыть", url: FULLSCREEN_URL }]] },
    }).catch(() => {});
    return;
  }

  if (command === "/progress") {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: "Твой прогресс:",
      reply_markup: {
        inline_keyboard: [[{ text: "Открыть прогресс", web_app: { url: `${APP_URL}?start=progress` } }]],
      },
    }).catch(() => {});
    return;
  }

  if (command === "/review") {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text: "Повторение:",
      reply_markup: {
        inline_keyboard: [[{ text: "Начать повторение", web_app: { url: `${APP_URL}?start=review` } }]],
      },
    }).catch(() => {});
  }
};

const handleTelegramWebhook = async (request, env) => {
  if (request.method !== "POST") return json({ error: "method-not-allowed" }, 405);

  const secret = await telegramSecret(env);
  if (!secret) return json({ error: "not-configured" }, 503);

  const provided = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (provided !== secret) return json({ error: "unauthorized" }, 401);

  const update = await request.json().catch(() => null);
  if (update) await handleTelegramUpdate(env, update);
  return json({ ok: true });
};


/* Прокси для запуска кода: браузеру мешает CORS у Wandbox/Paiza,
   поэтому резервные провайдеры вызываем со своего воркера. */
const WANDBOX_ENDPOINT = "https://wandbox.org/api/compile.json";
const WANDBOX_COMPILER = "openjdk-jdk-22+36";
const WANDBOX_RUNTIME =
  "-Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 -Dsun.stderr.encoding=UTF-8";
const PAIZA_CREATE = "https://api.paiza.io/runners/create";
const PAIZA_DETAILS = "https://api.paiza.io/runners/get_details";
/* Judge0 CE: третья попытка — не в основном забеге, а с задержкой, чтобы
   не жечь бесплатную квоту, когда Wandbox/Paiza и так отвечают. */
const JUDGE0_ENDPOINT = "https://ce.judge0.com";
const JUDGE0_LANGUAGE = 91; /* Java (JDK 17.0.6) */
const RUN_MAX_SOURCE = 20000;

/* Лимиты /api/run. Окна фиксированные, привязаны к UTC, чтобы не зависеть
   от времени запроса. Значения по умолчанию переопределяются env. */
const WINDOW_MIN = 60 * 1000;
const WINDOW_HOUR = 60 * 60 * 1000;
const WINDOW_DAY = 24 * 60 * 60 * 1000;
const RUN_HITS_TTL = 2 * 24 * 60 * 60 * 1000;
const RUN_DEFAULTS = {
  perMin: 20,
  perHour: 200,
  perDay: 100,
  dayGlobal: 1000,
};

const limitInt = (value, fallback) => {
  if (value === undefined || value === null || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
};

const runConfig = (env) => {
  const enabledFlag = String((env && env.RUN_ENABLED) ?? "1").trim().toLowerCase();
  return {
    enabled: !["0", "false", "off"].includes(enabledFlag),
    perMin: limitInt(env && env.RUN_PER_MIN, RUN_DEFAULTS.perMin),
    perHour: limitInt(env && env.RUN_PER_HOUR, RUN_DEFAULTS.perHour),
    perDay: limitInt(env && env.RUN_PER_DAY, RUN_DEFAULTS.perDay),
    dayGlobal: limitInt(env && env.RUN_DAY_GLOBAL, RUN_DEFAULTS.dayGlobal),
  };
};

const windowStart = (now, size) => Math.floor(now / size) * size;

const secondsToNextWindow = (now, size) =>
  Math.max(1, Math.ceil((windowStart(now, size) + size - now) / 1000));

/* В D1 попадает только соль + хеш: сырой IP не храним и не логируем. */
const runClientKey = async (request, env) => {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  return sha256Hex(`${ip}${String((env && env.IP_SALT) || "")}`);
};

const consumeQuota = async (env, key, kind, start) => {
  const row = await env.DB.prepare(
    `INSERT INTO run_hits (key, window_kind, window_start, count)
     VALUES (?, ?, ?, 1)
     ON CONFLICT(key, window_kind, window_start) DO UPDATE SET count = count + 1
     RETURNING count`
  )
    .bind(key, kind, start)
    .first();
  return Number(row && row.count) || 0;
};

const rateLimited = (now, size) => {
  const response = json({ error: "rate-limited" }, 429);
  response.headers.set("Retry-After", String(secondsToNextWindow(now, size)));
  return response;
};

const globalBusy = (now) => {
  const response = json({ error: "busy" }, 503);
  response.headers.set("Retry-After", String(secondsToNextWindow(now, WINDOW_DAY)));
  return response;
};

/* Один инкремент на запуск: задел под #94, пока без отдельного API. */
const recordRunStat = async (env, { provider, ok, ms, at }) => {
  if (!env || !env.DB) return;
  const day = new Date(at).toISOString().slice(0, 10);
  await env.DB.prepare(
    `INSERT INTO run_stats (day, provider, ok, total, ms_sum)
     VALUES (?, ?, ?, 1, ?)
     ON CONFLICT(day, provider) DO UPDATE SET
       total = total + 1,
       ok = ok + excluded.ok,
       ms_sum = ms_sum + excluded.ms_sum`
  )
    .bind(day, provider, ok ? 1 : 0, Math.max(0, Math.round(ms)))
    .run();
};

/* ---------- Наблюдаемость (#94): состояние провайдеров и срезы run_stats ---------- */

const PROVIDER_NAMES = ["wandbox", "paiza", "judge0"];
const GATE_PROVIDER = "gate";
const BUSY_PROVIDER = "busy";

const utcDay = (at) => new Date(at).toISOString().slice(0, 10);

const emptyToday = () => ({ runs: 0, ok: 0, busy: 0, gate: 0 });
const emptyProvider = () => ({ lastOk: null, ageSec: null, lastMs: null, lastKind: null });

/* Отказ на входе: лимит по IP, глобальный потолок или kill switch.
   Считаем отдельной строкой 'gate', чтобы видеть, сколько людей отсекает лимит. */
const recordGate = async (env, at) => {
  if (!env || !env.DB) return;
  try {
    await recordRunStat(env, {
      provider: GATE_PROVIDER,
      ok: false,
      ms: 0,
      at: at || Date.now(),
    });
  } catch (error) {
    /* счётчик отказов не должен мешать ответу клиенту */
  }
};

/* Ошибки провайдера → last_kind. HTTP 429/503 — провайдер перегружен (busy),
   остальные HTTP и сетевые ошибки — http, обрыв по таймауту — timeout. */
const providerErrorKind = (error) => {
  const message = String((error && error.message) || "");
  if ((error && error.name === "AbortError") || /timeout/i.test(message)) return "timeout";
  const match = /^http-(\d+)$/.exec(message);
  if (match) return ["429", "503"].includes(match[1]) ? "busy" : "http";
  if (error && error.name === "TypeError") return "http";
  return "busy";
};

/* Одна строка на провайдера. COALESCE сохраняет last_ok/last_ms при ошибке:
   health показывает возраст последнего успеха, а не последней попытки. */
const recordProviderState = async (env, { provider, ok, ms, kind, at }) => {
  if (!env || !env.DB || !PROVIDER_NAMES.includes(provider)) return;
  const stamp = at || Date.now();
  await env.DB.prepare(
    `INSERT INTO provider_state (provider, last_ok, last_ms, last_kind, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET
       last_ok = COALESCE(excluded.last_ok, provider_state.last_ok),
       last_ms = COALESCE(excluded.last_ms, provider_state.last_ms),
       last_kind = excluded.last_kind,
       updated_at = excluded.updated_at`
  )
    .bind(
      provider,
      ok ? stamp : null,
      ok ? Math.max(0, Math.round(Number(ms) || 0)) : null,
      ok ? "ok" : String(kind || "busy"),
      stamp
    )
    .run();
};

const trackProviderState = (env, ctx, state) => {
  const pending = recordProviderState(env, state).catch(() => {});
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(pending);
    return null;
  }
  return pending;
};

/* Обёртка вокруг вызова провайдера: пишет состояние и не глотает ошибку. */
const trackProvider = async (env, ctx, provider, run) => {
  const startedAt = Date.now();
  try {
    const result = await run();
    const ok = Boolean(result && result.ok === true);
    const pending = trackProviderState(env, ctx, {
      provider,
      ok,
      ms: Date.now() - startedAt,
      kind: ok ? "ok" : String((result && result.kind) || "runtime"),
      at: Date.now(),
    });
    if (pending) await pending;
    return result;
  } catch (error) {
    const pending = trackProviderState(env, ctx, {
      provider,
      ok: false,
      ms: Date.now() - startedAt,
      kind: providerErrorKind(error),
      at: Date.now(),
    });
    if (pending) await pending;
    throw error;
  }
};

/* Срез run_stats за сутки UTC. 'gate' и 'busy' — исходы запроса, а не
   провайдеры: в runs они не входят, чтобы не считать дважды. */
const readRunStats = async (env, day) => {
  const today = emptyToday();
  if (!env || !env.DB) return today;

  const result = await env.DB.prepare(
    "SELECT provider, ok, total FROM run_stats WHERE day = ?"
  )
    .bind(day)
    .all();
  const rows = (result && result.results) || [];

  for (const row of rows) {
    const total = Number(row.total) || 0;
    if (row.provider === GATE_PROVIDER) {
      today.gate += total;
    } else if (row.provider === BUSY_PROVIDER) {
      today.busy += total;
    } else {
      today.runs += total;
      today.ok += Number(row.ok) || 0;
    }
  }
  return today;
};

const readProviderRows = async (env) => {
  if (!env || !env.DB) return [];
  const result = await env.DB.prepare(
    "SELECT provider, last_ok, last_ms, last_kind, updated_at FROM provider_state"
  ).all();
  const rows = (result && result.results) || [];
  return rows.filter((row) => row && PROVIDER_NAMES.includes(row.provider));
};

const shapeProviders = (rows, now) => {
  const providers = {};
  for (const name of PROVIDER_NAMES) {
    const row = rows.find((item) => item.provider === name);
    const lastOk =
      row && row.last_ok !== null && row.last_ok !== undefined ? Number(row.last_ok) : null;
    const lastMs =
      row && row.last_ms !== null && row.last_ms !== undefined ? Number(row.last_ms) : null;
    providers[name] = {
      lastOk,
      ageSec: lastOk ? Math.max(0, Math.round((now - lastOk) / 1000)) : null,
      lastMs,
      lastKind: row && row.last_kind ? String(row.last_kind) : null,
    };
  }
  return providers;
};

const health = async (env, url) => {
  /* SELECT 1, а не «привязана ли DB»: health должен ловить мёртвую D1.
     Без привязки DB считаем сервис живым, но db:false. */
  let dbOk = false;
  if (env && env.DB) {
    try {
      await env.DB.prepare("SELECT 1").first();
      dbOk = true;
    } catch (error) {
      dbOk = false;
    }
  }

  const base = {
    ok: dbOk || !(env && env.DB),
    db: dbOk,
    auth: Boolean(env.BOT_TOKEN),
    admin: Boolean(env.ADMIN_PASSWORD_HASH && env.ADMIN_SESSION_SECRET),
    build: (env && env.BUILD) || "dev",
  };

  if (!base.ok) {
    const response = json({ ...base, error: "db-unavailable" }, 503);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  if (url.searchParams.get("deep") !== "1") {
    const response = json(base);
    response.headers.set("Cache-Control", "no-store");
    return response;
  }

  const now = Date.now();
  let providers = { wandbox: emptyProvider(), paiza: emptyProvider() };
  let today = emptyToday();

  if (env && env.DB) {
    try {
      providers = shapeProviders(await readProviderRows(env), now);
    } catch (error) {
      /* health не должен падать из-за D1 */
    }
    try {
      today = await readRunStats(env, utcDay(now));
    } catch (error) {
      /* health не должен падать из-за D1 */
    }
  }

  const response = json({
    ...base,
    providers,
    today,
    runEnabled: runConfig(env).enabled,
  });
  response.headers.set("Cache-Control", "no-store");
  return response;
};

const logRun = ({ provider, ok, kind, ms, bytes }) => {
  console.log(JSON.stringify({ event: "run", provider, ok, kind, ms, bytes }));
};

const fetchJson = async (url, options = {}, timeoutMs = 25000) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (!response.ok) throw new Error(`http-${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
};

const runOnWandbox = async (source) => {
  const data = await fetchJson(WANDBOX_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      compiler: WANDBOX_COMPILER,
      code: source,
      "runtime-option-raw": WANDBOX_RUNTIME,
    }),
  });

  if (data.compiler_error) {
    return { ok: false, kind: "compile", message: data.compiler_error, output: "" };
  }
  if (data.program_error) {
    return { ok: false, kind: "runtime", message: data.program_error, output: data.program_output || "" };
  }
  return { ok: true, output: data.program_output || "" };
};

const runOnPaiza = async (source) => {
  const created = await fetchJson(
    PAIZA_CREATE,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ source_code: source, language: "java", api_key: "guest" }).toString(),
    },
    15000
  );

  const id = created && created.id;
  if (!id) throw new Error("no-id");

  const startedAt = Date.now();
  while (Date.now() - startedAt < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const raw = await fetchJson(
      `${PAIZA_DETAILS}?id=${encodeURIComponent(id)}&api_key=guest`,
      {},
      8000
    );
    const details = Array.isArray(raw) ? raw[0] : raw;
    if (!details || details.status !== "completed") continue;

    if (details.build_result && details.build_result !== "success") {
      return { ok: false, kind: "compile", message: details.build_stderr || "Ошибка компиляции", output: "" };
    }
    if (details.result !== "success") {
      return { ok: false, kind: "runtime", message: details.stderr || "Ошибка выполнения", output: details.stdout || "" };
    }
    return { ok: true, output: details.stdout || "" };
  }

  throw new Error("timeout");
};

const runOnJudge0 = async (source) => {
  const created = await fetchJson(
    `${JUDGE0_ENDPOINT}/submissions?base64_encoded=false&wait=false`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source_code: source, language_id: JUDGE0_LANGUAGE, stdin: "" }),
    },
    15000
  );

  const token = created && created.token;
  if (!token) throw new Error("no-token");

  const startedAt = Date.now();
  while (Date.now() - startedAt < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const data = await fetchJson(
      `${JUDGE0_ENDPOINT}/submissions/${encodeURIComponent(token)}?base64_encoded=false`,
      {},
      8000
    );
    const status = data && data.status && Number(data.status.id);
    if (!status || status <= 2) continue; /* 1 в очереди, 2 выполняется */
    if (status === 3) return { ok: true, output: data.stdout || "" };
    if (status === 6) {
      return { ok: false, kind: "compile", message: data.compile_output || "Ошибка компиляции", output: "" };
    }
    return {
      ok: false,
      kind: "runtime",
      message: data.stderr || data.message || "Ошибка выполнения",
      output: data.stdout || "",
    };
  }

  throw new Error("timeout");
};

/* Два провайдера одновременно: Wandbox бывает холодным (20+ с),
   Paiza отвечает быстро. Ждём первый успешный, ошибку отдаём, если оба упали.
   В результат добавляем имя выигравшего провайдера — только для лога. */
const raceProviders = (attempts) =>
  new Promise((resolve, reject) => {
    let pending = attempts.length;
    const results = [];
    const failures = [];
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      if (results.length) resolve(results[0]);
      else reject(failures[0] || new Error("all-failed"));
    };

    attempts.forEach((attempt) => {
      Promise.resolve()
        .then(attempt.run)
        .then((result) => {
          if (settled) return;
          if (result && result.ok) {
            settled = true;
            resolve({ ...result, provider: attempt.name });
          } else if (result) {
            results.push({ ...result, provider: attempt.name });
          }
        })
        .catch((error) => {
          if (error && typeof error === "object") error.provider = attempt.name;
          failures.push(error);
        })
        .finally(() => {
          pending -= 1;
          if (pending === 0) finish();
        });
    });
  });

const handleRun = async (request, env, ctx) => {
  /* 1. Origin проверяем до чтения тела: чужой сайт не должен даже
     запускать парсинг JSON. Запрос без Origin (curl, WebView) пропускаем —
     для него работает лимит. */
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigins(env).includes(origin)) {
    return json({ error: "forbidden-origin" }, 403);
  }

  if (request.method !== "POST") {
    return json({ error: "method-not-allowed" }, 405);
  }

  /* 2. Content-Type. application/json с параметрами (charset) разрешён. */
  const contentType = String(request.headers.get("Content-Type") || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return json({ error: "unsupported-media-type" }, 415);
  }

  /* 3. Kill switch: выключено — провайдеры не трогаем вовсе. */
  const config = runConfig(env);
  if (!config.enabled) {
    await recordGate(env, Date.now());
    return json({ error: "disabled" }, 503);
  }

  /* 4. Лимиты. Счётчики пишем до чтения тела: спам «плохими» запросами
     тоже не должен проходить бесплатно. */
  const now = Date.now();
  if (env && env.DB) {
    try {
      const key = await runClientKey(request, env);

      const perMinute = await consumeQuota(env, key, "min", windowStart(now, WINDOW_MIN));
      if (perMinute > config.perMin) {
        await recordGate(env, now);
        return rateLimited(now, WINDOW_MIN);
      }

      const perHour = await consumeQuota(env, key, "hour", windowStart(now, WINDOW_HOUR));
      if (perHour > config.perHour) {
        await recordGate(env, now);
        return rateLimited(now, WINDOW_HOUR);
      }

      const perDay = await consumeQuota(env, key, "day", windowStart(now, WINDOW_DAY));
      if (perDay > config.perDay) {
        await recordGate(env, now);
        return rateLimited(now, WINDOW_DAY);
      }

      const globalDay = await consumeQuota(env, "global", "day", windowStart(now, WINDOW_DAY));
      if (globalDay > config.dayGlobal) {
        await recordGate(env, now);
        return globalBusy(now);
      }
    } catch (error) {
      /* D1 недоступен — не раздаём бесплатные запуски. */
      return json({ error: "busy" }, 503);
    }
  }

  const { body, error } = await readBody(request);
  if (error) return error;

  const source = String(body.source || "");
  if (!source.trim()) return json({ error: "empty-source" }, 400);
  if (source.length > RUN_MAX_SOURCE) return json({ error: "too-long" }, 413);

  const startedAt = Date.now();
  const bytes = new TextEncoder().encode(source).length;

  const finish = (provider, result) => {
    const ms = Date.now() - startedAt;
    logRun({
      provider,
      ok: result.ok === true,
      kind: result.ok ? "ok" : result.kind || "error",
      ms,
      bytes,
    });
    const writes = [
      recordRunStat(env, {
        provider,
        ok: result.ok === true,
        ms,
        at: startedAt,
      }),
    ];
    /* 'busy' отдельной строкой: иначе отказ обоих провайдеров не отличить
       от ошибки компиляции. В today.runs эта строка не входит. */
    if (!result.ok && result.kind === "busy") {
      writes.push(
        recordRunStat(env, {
          provider: BUSY_PROVIDER,
          ok: false,
          ms: 0,
          at: startedAt,
        })
      );
    }
    const pending = Promise.all(writes).catch(() => {});
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(pending);
    return pending;
  };

  try {
    const raced = await raceProviders([
      {
        name: "wandbox",
        run: () => trackProvider(env, ctx, "wandbox", () => runOnWandbox(source)),
      },
      {
        name: "paiza",
        run: () => trackProvider(env, ctx, "paiza", () => runOnPaiza(source)),
      },
      {
        /* Стартует чуть позже: если первые два уже ответили, запрос не нужен. */
        name: "judge0",
        run: () =>
          trackProvider(env, ctx, "judge0", async () => {
            await new Promise((resolve) => setTimeout(resolve, 1200));
            return runOnJudge0(source);
          }),
      },
    ]);
    const { provider, ...result } = raced;
    const pending = finish(provider || "none", result);
    if (!(ctx && typeof ctx.waitUntil === "function")) await pending;
    return json(result);
  } catch (raceError) {
    const provider = (raceError && raceError.provider) || "none";
    const pending = finish(provider, { ok: false, kind: "busy" });
    if (!(ctx && typeof ctx.waitUntil === "function")) await pending;
    return json({ error: "busy" }, 503);
  }
};

const sendFileToOwner = async (request, env) => {
  const { body, error } = await readBody(request);
  if (error) return error;

  const authorized =
    (await verifyAdminSession(request, env)) || (await verifyAdminToken(body.token, env));
  if (!authorized) return json({ error: "unauthorized" }, 401);
  if (!env.BOT_TOKEN) return json({ error: "no-bot-token" }, 503);

  const url = String(body.url || `${APP_URL}docs/bot-avatar.png`);
  if (!url.startsWith(APP_URL)) return json({ error: "bad-url" }, 400);

  const chatId = await ownerChatId(env, body.chatId);
  if (!chatId) return json({ error: "no-chat" }, 409);

  await telegramApi(env, "sendDocument", {
    chat_id: chatId,
    document: url,
    caption: String(body.caption || ""),
  });

  return json({ ok: true, chatId });
};

/* Уведомление владельцу: агент или CI шлёт короткий текст в Telegram.
   Авторизация — отдельный ключ X-Notify-Key, чтобы не отдавать админ-доступ. */
const handleTelegramNotify = async (request, env) => {
  const { body, error } = await readBody(request);
  if (error) return error;

  const key = request.headers.get("X-Notify-Key") || "";
  if (!env.NOTIFY_KEY || key !== env.NOTIFY_KEY) return json({ error: "unauthorized" }, 401);
  if (!env.BOT_TOKEN) return json({ error: "no-bot-token" }, 503);

  const text = String(body.text || "").trim();
  if (!text) return json({ error: "empty-text" }, 400);
  if (text.length > 2000) return json({ error: "too-long" }, 413);

  const chatId = await ownerChatId(env, body.chatId);
  if (!chatId) return json({ error: "no-chat" }, 409);

  /* Необязательные кнопки — чтобы можно было проверить разметку через Worker
     (локальная сеть периодически не пускает api.telegram.org). */
  const payload = {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  };
  if (body.reply_markup && typeof body.reply_markup === "object") {
    payload.reply_markup = body.reply_markup;
  }
  await telegramApi(env, "sendMessage", payload);

  return json({ ok: true, chatId });
};

const handleTelegramSetup = async (request, env) => {
  const { body, error } = await readBody(request);
  if (error) return error;

  const authorized =
    (await verifyAdminSession(request, env)) || (await verifyAdminToken(body.token, env));
  if (!authorized) return json({ error: "unauthorized" }, 401);

  if (!env.BOT_TOKEN) return json({ error: "no-bot-token" }, 503);
  const secret = await telegramSecret(env);
  if (!secret) return json({ error: "no-session-secret" }, 503);

  const webhookUrl = new URL("/api/telegram/webhook", request.url).href;
  const results = {};

  const steps = [
    ["setWebhook", { url: webhookUrl, secret_token: secret, allowed_updates: ["message", "callback_query"] }],
    [
      "setChatMenuButton",
      { menu_button: { type: "web_app", text: "Java Time", web_app: { url: APP_URL } } },
    ],
    [
      "setMyCommands",
      {
        commands: [
          { command: "start", description: "Открыть тренажёр" },
          { command: "app", description: "Запустить Java Time" },
          { command: "review", description: "Повторить просроченное" },
          { command: "progress", description: "Мой прогресс" },
        ],
      },
    ],
    [
      "setMyDescription",
      {
        description:
          "Java Time — тренажёр по Java: 132 вопроса с разбором, 26 задач по коду и повторения по расписанию.",
      },
    ],
    [
      "setMyShortDescription",
      { short_description: "Тренажёр по Java: вопросы, практика и повторения." },
    ],
  ];

  for (const [method, payload] of steps) {
    try {
      await telegramApi(env, method, payload);
      results[method] = "ok";
    } catch (error) {
      results[method] = "error";
    }
  }

  return json({ ok: true, webhookUrl, results });
};

const handleRemind = async (request, env, info = {}) => {
  if (request.method !== "POST") {
    return json({ error: "method-not-allowed" }, 405);
  }

  const raw = await request.text();
  info.bytes = raw.length;
  if (raw.length > MAX_BODY) {
    return json({ error: "too-large" }, 413);
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    return json({ error: "bad-json" }, 400);
  }
  if (!body || typeof body !== "object") {
    return json({ error: "bad-body" }, 400);
  }
  info.mode = body.mode || null;
  info.initData = body.initData || "";

  const user = await verifyInitData(body.initData, env.BOT_TOKEN);
  if (!user) {
    return json({ error: "unauthorized" }, 401);
  }

  if (!env.DB) {
    return json({ error: "no-db" }, 500);
  }

  if (body.mode === "get") {
    const settings = await env.DB.prepare("SELECT enabled, last_reminded FROM users WHERE user_id = ?")
      .bind(user.id)
      .first();
    const row = await env.DB.prepare("SELECT data FROM progress WHERE user_id = ?")
      .bind(user.id)
      .first();

    return json({
      ok: true,
      enabled: Boolean(settings && settings.enabled),
      due: row ? countDue(parseProgressData(row.data)) : 0,
    });
  }

  if (body.mode === "set") {
    if (typeof body.enabled !== "boolean") {
      return json({ error: "bad-enabled" }, 400);
    }

    await env.DB.prepare(
      `INSERT INTO users (user_id, enabled, last_reminded, updated_at)
       VALUES (?, ?, 0, ?)
       ON CONFLICT(user_id) DO UPDATE SET enabled = excluded.enabled, updated_at = excluded.updated_at`
    )
      .bind(user.id, body.enabled ? 1 : 0, new Date().toISOString())
      .run();

    return json({ ok: true, enabled: body.enabled });
  }

  return json({ error: "bad-mode" }, 400);
};

/* Снимок может прийти сжатым (gzip + base64): на мобильных сетях большой
   POST-бандл теряется, а 19 КБ → 5 КБ заметно повышает шансы. Отдельного
   заголовка нет намеренно — иначе CORS-preflight, который в WebView не проходит. */
const decodeGzipJson = async (gz) => {
  const binary = atob(gz);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const text = await new Response(stream).text();
  if (text.length > MAX_BODY) throw new Error("too-large");
  return JSON.parse(text);
};

/* ---------- Инкрементальная синхронизация: приём патча (ТЗ-129, этап 1) ---------- */

const PATCH_MAX_DEL = 32;
const DAY_MS = 86400000;
/* Белый список удаляемых путей: только эти секции клиент умеет prune'ить. */
const DEL_PATH = /^(daily|quizDaily|series\.days)\.(\d{4}-\d{2}-\d{2})$/;
/* Сроки хранения совпадают с pruneDaily (90 дней) и pruneSeries (30 дней). */
const DEL_KEEP = { daily: 90, quizDaily: 90, "series.days": 30 };
/* Служебные ключи снимка: секциями быть не могут (ADR-129.2). */
const RESERVED_KEYS = new Set(["rev", "lastCid", "lastU", "resetAt"]);
const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);
/* Причины полного снимка из §6.6 ТЗ: всё остальное в why → null. */
const FULL_WHY = new Set([
  "no-base",
  "schema",
  "reset",
  "deletes",
  "size",
  "old-worker",
  "rejected",
  "rejected-del",
  "after-conflict",
  "patch-reset",
  "disabled",
]);
const DIAG_KINDS = new Set(["patch", "full", "full-gz", "none"]);
const DIAG_NUMBERS = ["bytes", "patchBytes", "base", "baseReset", "rev", "durMs"];

const isPlainObject = (value) =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isNonNegativeInt = (value) => Number.isInteger(value) && value >= 0;

/* rev старой записи (или мусора) читается как 0. */
const storedRev = (value) => (Number.isInteger(Number(value)) ? Number(value) : 0);

const fullWhy = (value) => (typeof value === "string" && FULL_WHY.has(value) ? value : null);

/* Индекс суток от 1970-01-01 по UTC. Обратная проверка отсекает даты, которые
   Date.parse нормализует (2026-02-30 → 2026-03-02). */
const dayIndex = (day) => {
  const parsed = Date.parse(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed)) return null;
  const index = Math.floor(parsed / DAY_MS);
  return new Date(index * DAY_MS).toISOString().slice(0, 10) === day ? index : null;
};

/* Валидация del: формат, дубли, длина, возраст. Запас в 1 день — из-за MSK/UTC,
   чтобы легальный prune не отвергался; последние 89/29 дней защищены. */
const validateDel = (del) => {
  if (del === undefined) return { error: null };
  if (!Array.isArray(del) || del.length > PATCH_MAX_DEL) return { error: "bad-patch-del" };
  const seen = new Set();
  const today = Math.floor(Date.now() / DAY_MS);
  for (const path of del) {
    const match = typeof path === "string" ? DEL_PATH.exec(path) : null;
    if (!match || seen.has(path)) return { error: "bad-patch-del" };
    seen.add(path);
    const index = dayIndex(match[2]);
    if (index === null || today - index < DEL_KEEP[match[1]] - 1) {
      return { error: "bad-patch-del" };
    }
  }
  return { error: null };
};

/* Глубокий обход d: зарезервированные ключи и ключи, ломающие прототип. */
const walkReserved = (value, depth = 0) => {
  if (depth > 64) return "bad-patch";
  if (Array.isArray(value)) {
    for (const item of value) {
      if (walkReserved(item, depth + 1)) return "bad-patch";
    }
    return null;
  }
  if (!isPlainObject(value)) return null;
  for (const [key, child] of Object.entries(value)) {
    if (RESERVED_KEYS.has(key) || DANGEROUS_KEYS.has(key)) return "bad-patch";
    if (walkReserved(child, depth + 1)) return "bad-patch";
  }
  return null;
};

/* d.practice.*.code на любом уровне → 400: код практики не уезжает в облако. */
const hasPracticeCode = (value, depth = 0) => {
  if (depth > 64) return true;
  if (Array.isArray(value)) return value.some((item) => hasPracticeCode(item, depth + 1));
  if (!isPlainObject(value)) return false;
  return Object.entries(value).some(
    ([key, child]) => key === "code" || hasPracticeCode(child, depth + 1)
  );
};

/* applyPatch(stored, patch) → { data, setCount, delCount, skipped }
   Граница функции (H4): только раскладка значений, удаления и счётчики.
   rev, валидация и запись — снаружи. Входы не мутируются: первый шаг — копия. */
export const applyPatch = (stored, patch) => {
  const counter = { set: 0, skipped: 0 };

  const mergeInto = (target, value) => {
    if (Array.isArray(value)) {
      counter.set += value.length;
      return value;
    }
    if (!value || typeof value !== "object") {
      counter.set += 1;
      return value;
    }
    if (Array.isArray(target)) {
      const next = target.slice();
      for (const [id, item] of Object.entries(value)) {
        const index = next.findIndex((entry) => entry && entry.id === id);
        if (index < 0) {
          counter.skipped += 1;
          continue;
        }
        next[index] = mergeInto(next[index], item);
      }
      return next;
    }
    const next = isPlainObject(target) ? { ...target } : {};
    for (const [key, child] of Object.entries(value)) {
      next[key] = mergeInto(next[key], child);
    }
    return next;
  };

  const data = JSON.parse(JSON.stringify(isPlainObject(stored) ? stored : {}));
  const d = isPlainObject(patch && patch.d) ? patch.d : {};
  for (const [key, value] of Object.entries(d)) {
    data[key] = mergeInto(data[key], value);
  }

  const removeDay = (section, day) => {
    if (!isPlainObject(section) || !(day in section)) return 0;
    delete section[day];
    return 1;
  };

  let delCount = 0;
  const del = patch && Array.isArray(patch.del) ? patch.del : [];
  for (const path of del) {
    const match = typeof path === "string" ? DEL_PATH.exec(path) : null;
    if (!match) continue; /* формат проверяет validateDel до раскладки */
    if (match[1] === "daily") delCount += removeDay(data.daily, match[2]);
    else if (match[1] === "quizDaily") delCount += removeDay(data.quizDaily, match[2]);
    else delCount += removeDay(data.series && data.series.days, match[2]);
  }

  return { data, setCount: counter.set, delCount, skipped: counter.skipped };
};

/* Диагностика клиента: в лог уходят только известные поля, строки обрезаются,
   огромные/неизвестные поля игнорируются (§6.10.2). */
const sanitizeDiag = (body) => {
  const client = {};
  const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
  const phase = text(body.phase, 8);
  if (phase === "save" || phase === "load") client.phase = phase;
  const code = text(body.code, 24);
  if (/^[a-z0-9-]+$/.test(code)) client.code = code;
  if (DIAG_KINDS.has(body.kind)) client.kind = body.kind;
  const why = text(body.why, 16);
  if (/^[a-z-]+$/.test(why)) client.why = why;
  if (Array.isArray(body.sections)) {
    client.sections = body.sections
      .filter((item) => typeof item === "string" && /^[a-z0-9_]{1,24}$/.test(item))
      .slice(0, 8);
  }
  for (const key of DIAG_NUMBERS) {
    const raw = body[key];
    if (raw === null || raw === undefined || raw === "") continue;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= 0 && value <= 1e9) client[key] = value;
  }
  return client;
};

/* Патч: порядок обязателен — SELECT → parse → поколение сброса → rev →
   валидация → applyPatch → del → rev+1 → CAS. */
const handlePatchSave = async (env, user, body, info, patch) => {
  info.kind = "patch";
  info.why = fullWhy(body.why);
  info.base = isNonNegativeInt(body.base) ? body.base : null;
  info.baseReset = isNonNegativeInt(body.baseReset) ? body.baseReset : null;
  info.patchBytes = new TextEncoder().encode(JSON.stringify(patch)).length;

  const existing = await env.DB.prepare("SELECT data FROM progress WHERE user_id = ?")
    .bind(user.id)
    .first();
  if (!existing) {
    info.error = "no-base";
    return json({ error: "no-base" }, 409);
  }

  let stored = null;
  try {
    stored = JSON.parse(existing.data);
  } catch (error) {
    stored = null;
  }
  if (!isPlainObject(stored)) {
    info.error = "no-base";
    return json({ error: "no-base" }, 409);
  }

  const base = body.base;
  const baseReset = body.baseReset;
  const existingRev = storedRev(stored.rev);
  const existingReset = Number(stored.resetAt) || 0;
  info.rev = existingRev;

  /* Поколение сброса — до rev и до CAS, на обеих ветках (B2). Иначе сброс
     с другого устройства вернулся бы конфликтом ревизии, а не сбросом. */
  if (!isNonNegativeInt(base) || !isNonNegativeInt(baseReset)) {
    info.error = "bad-patch";
    return json({ error: "bad-patch" }, 400);
  }
  if (existingReset > baseReset) {
    info.error = "stale-after-reset";
    return json({ error: "stale-after-reset", resetAt: existingReset }, 409);
  }
  if (existingReset < baseReset) {
    info.error = "patch-reset";
    return json({ error: "patch-reset" }, 409);
  }

  if (base !== existingRev) {
    info.error = "revision-conflict";
    return json({ error: "revision-conflict", rev: existingRev }, 409);
  }

  if (!isPlainObject(patch) || !isPlainObject(patch.d)) {
    info.error = "bad-patch";
    return json({ error: "bad-patch" }, 400);
  }
  const delCheck = validateDel(patch.del);
  if (delCheck.error) {
    info.error = delCheck.error;
    return json({ error: delCheck.error }, 400);
  }
  const walkError = walkReserved(patch.d) || (hasPracticeCode(patch.d.practice) ? "bad-patch" : null);
  if (walkError) {
    info.error = walkError;
    return json({ error: walkError }, 400);
  }

  info.sections = Object.keys(patch.d).slice(0, 8);

  const applied = applyPatch(stored, patch);
  if (applied.skipped > 0) {
    /* Набор id разреженной карты разошёлся с base: не частичное применение. */
    info.error = "bad-patch";
    info.skipped = applied.skipped;
    return json({ error: "bad-patch" }, 400);
  }

  const data = applied.data;
  data.rev = existingRev + 1;
  const serialized = JSON.stringify(data);
  if (serialized.length > MAX_BODY) {
    info.error = "too-large";
    return json({ error: "too-large" }, 413);
  }

  const now = new Date().toISOString();
  const result = await env.DB.prepare(
    "UPDATE progress SET data = ?, updated_at = ? WHERE user_id = ? AND data = ?"
  )
    .bind(serialized, now, user.id, existing.data)
    .run();
  const changes = result && result.meta ? Number(result.meta.changes) || 0 : 0;

  if (changes === 0) {
    /* Между SELECT и UPDATE строку успел переписать другой клиент. */
    const fresh = await env.DB.prepare("SELECT data FROM progress WHERE user_id = ?")
      .bind(user.id)
      .first();
    let freshRev = 0;
    if (fresh) {
      try {
        freshRev = storedRev(JSON.parse(fresh.data).rev);
      } catch (error) {
        freshRev = 0;
      }
    }
    info.error = "revision-conflict";
    info.rev = freshRev;
    return json({ error: "revision-conflict", rev: freshRev }, 409);
  }

  info.rev = data.rev;
  info.setCount = applied.setCount;
  info.delCount = applied.delCount;
  info.skipped = applied.skipped;
  return json({ ok: true, rev: data.rev, updatedAt: now });
};

/* Синхронизация снимка: mode:"load" | mode:"save" (полный снимок или патч).
   Патч добавляется обратно совместимо: старые тела {progress|gz} не меняются. */
const handleProgress = async (request, env, info = {}) => {
  if (request.method !== "POST") {
    return json({ error: "method-not-allowed" }, 405);
  }

  const raw = await request.text();
  /* bytes — в байтах UTF-8, а не в символах: кириллица в заголовках плана
     иначе занижает метрику размера тела. */
  info.bytes = new TextEncoder().encode(raw).length;
  if (info.bytes > MAX_BODY) {
    info.error = "too-large";
    return json({ error: "too-large" }, 413);
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    info.error = "bad-json";
    return json({ error: "bad-json" }, 400);
  }
  if (!body || typeof body !== "object") {
    info.error = "bad-body";
    return json({ error: "bad-body" }, 400);
  }
  info.mode = body.mode || null;
  info.initData = body.initData || "";

  const user = await verifyInitData(body.initData, env.BOT_TOKEN);
  if (!user) {
    info.error = "unauthorized";
    return json({ error: "unauthorized" }, 401);
  }

  if (body.mode === "load") {
    info.kind = "load";
    const row = await env.DB.prepare(
      "SELECT data, updated_at FROM progress WHERE user_id = ?"
    )
      .bind(user.id)
      .first();

    let progress = null;
    let rev = 0;
    if (row) {
      progress = JSON.parse(row.data);
      if (progress && typeof progress === "object") {
        rev = storedRev(progress.rev);
        /* rev — служебный: клиент видит его верхним уровнем, а progress
           остаётся байт-в-байт таким, каким его сохранили. */
        delete progress.rev;
      }
    }
    info.rev = rev;

    return json({
      progress,
      rev,
      updatedAt: row ? row.updated_at : null,
    });
  }

  if (body.mode === "save") {
    const hasPatch = body.patch !== undefined;
    /* patch несовместим с progress/gz в одном теле (400 bad-body). */
    if (hasPatch && (body.progress !== undefined || body.gz !== undefined)) {
      info.error = "bad-body";
      return json({ error: "bad-body" }, 400);
    }
    if (hasPatch) {
      return handlePatchSave(env, user, body, info, body.patch);
    }

    let progress = body.progress;
    let gzipped = false;
    if ((!progress || typeof progress !== "object") && typeof body.gz === "string") {
      try {
        progress = await decodeGzipJson(body.gz);
        gzipped = true;
      } catch (error) {
        info.error = "bad-gzip";
        return json({ error: "bad-gzip" }, 400);
      }
    }
    if (!progress || typeof progress !== "object") {
      info.error = "bad-progress";
      return json({ error: "bad-progress" }, 400);
    }

    if (JSON.stringify(progress).length > MAX_BODY) {
      info.error = "too-large";
      return json({ error: "too-large" }, 413);
    }

    const existing = await env.DB.prepare("SELECT data FROM progress WHERE user_id = ?")
      .bind(user.id)
      .first();

    let nextRev = 1;
    if (existing) {
      let stored = null;
      try {
        stored = JSON.parse(existing.data);
      } catch (error) {
        stored = null;
      }

      const storedReset = Number(stored && stored.resetAt) || 0;
      const incomingReset = Number(progress.resetAt) || 0;

      /* resetAt — поколение сброса. Снимок без этого поколения (старое
         офлайн-устройство) не может отменить уже случившийся сброс, даже
         если его updatedAt новее. */
      if (storedReset > incomingReset) {
        info.error = "stale-after-reset";
        return json({ error: "stale-after-reset", resetAt: storedReset }, 409);
      }
      nextRev = storedRev(stored && stored.rev) + 1;
    }

    /* rev — внутри data (не колонка D1): +1 на каждую принятую запись. */
    const data = JSON.stringify({ ...progress, rev: nextRev });
    if (data.length > MAX_BODY) {
      info.error = "too-large";
      return json({ error: "too-large" }, 413);
    }

    info.kind = gzipped ? "full-gz" : "full";
    info.why = fullWhy(body.why);
    info.base = null;
    info.baseReset = null;
    info.rev = nextRev;
    info.sections = null;

    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO progress (user_id, data, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
    )
      .bind(user.id, data, now)
      .run();

    return json({ ok: true, rev: nextRev, updatedAt: now });
  }

  /* Диагностический канал: ответ 200, полезные поля — в лог как client.
     Раньше такой mode падал в bad-mode, поэтому это расширение, не дубль. */
  if (typeof body.mode === "string" && body.mode.startsWith("diag-")) {
    info.client = sanitizeDiag(body);
    return json({ ok: true });
  }

  info.error = "bad-mode";
  return json({ error: "bad-mode" }, 400);
};

/* ---------- Heartbeat и алерты в Telegram (#94) ---------- */

const HEARTBEAT_HOUR_UTC = 9;
const PROVIDER_DEAD_MS = 30 * 60 * 1000;
const PROVIDER_ACTIVITY_MS = 60 * 60 * 1000;
const ALERT_COOLDOWN_MS = 60 * 60 * 1000;
const META_PROVIDER_ALERT = "alert:providers";

const metaGet = async (env, key) => {
  if (!env || !env.DB) return null;
  const row = await env.DB.prepare("SELECT value FROM meta WHERE key = ?").bind(key).first();
  return row && row.value !== null && row.value !== undefined ? String(row.value) : null;
};

const metaSet = async (env, key, value) => {
  if (!env || !env.DB) return;
  await env.DB.prepare(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  )
    .bind(key, String(value))
    .run();
};

const sendOwnerMessage = async (env, text) => {
  if (!env || !env.BOT_TOKEN) return false;
  const chatId = await ownerChatId(env);
  if (!chatId) return false;
  try {
    await telegramApi(env, "sendMessage", {
      chat_id: chatId,
      text,
      disable_web_page_preview: true,
    });
    return true;
  } catch (error) {
    return false;
  }
};

const formatAge = (ageMs) => {
  if (ageMs === null || ageMs === undefined) return "успеха не было";
  const minutes = Math.max(0, Math.round(Number(ageMs) / 60000));
  if (minutes < 1) return "только что";
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} ч ${rest} мин назад` : `${hours} ч назад`;
};

const formatMs = (ms) => (ms === null || ms === undefined ? "—" : `${Math.round(Number(ms))} мс`);

const heartbeatText = (day, today, providers, now) => {
  const busyPercent = today.runs > 0 ? Math.round((today.busy / today.runs) * 100) : 0;
  const lines = [
    `Java Quiz, ${day} (UTC)`,
    `Запусков: ${today.runs}, ok: ${today.ok}, busy: ${today.busy} (${busyPercent}%), gate: ${today.gate}`,
  ];
  for (const name of PROVIDER_NAMES) {
    const state = providers[name];
    lines.push(
      `${name}: ${formatAge(state.lastOk ? now - state.lastOk : null)}, ${formatMs(state.lastMs)}`
    );
  }
  return lines.join("\n");
};

const providerAlertText = (rows, now) => {
  const lines = ["Алерт: оба провайдера запуска не отвечают"];
  for (const name of PROVIDER_NAMES) {
    const row = rows.find((item) => item.provider === name);
    const lastOk =
      row && row.last_ok !== null && row.last_ok !== undefined ? Number(row.last_ok) : null;
    const kind = row && row.last_kind ? String(row.last_kind) : "нет данных";
    lines.push(`${name}: ${formatAge(lastOk ? now - lastOk : null)}, последняя ошибка: ${kind}`);
  }
  return lines.join("\n");
};

/* Раз в сутки в 09:00 UTC (Cron каждый час). Ключ в meta — чтобы повторный
   запуск в тот же день ничего не отправлял. */
const sendDailyHeartbeat = async (env, now) => {
  if (!env || !env.DB) return false;
  const day = utcDay(now);
  const key = `heartbeat:${day}`;
  if (await metaGet(env, key)) return false;

  const [today, rows] = await Promise.all([readRunStats(env, day), readProviderRows(env)]);
  const text = heartbeatText(day, today, shapeProviders(rows, now), now);
  if (!(await sendOwnerMessage(env, text))) return false;
  await metaSet(env, key, String(now));
  return true;
};

/* Оба провайдера молчат больше 30 минут, но за последний час их вызывали
   (updated_at) — значит, запуски были. Иначе не алертим: тишина ночью — норма. */
const alertBothProvidersDown = async (env, now) => {
  if (!env || !env.DB) return false;
  const rows = await readProviderRows(env);

  const recent = rows.some((row) => Number(row.updated_at) >= now - PROVIDER_ACTIVITY_MS);
  if (!recent) return false;

  const dead = PROVIDER_NAMES.every((name) => {
    const row = rows.find((item) => item.provider === name);
    if (!row) return true;
    const lastOk = row.last_ok === null || row.last_ok === undefined ? 0 : Number(row.last_ok);
    return !lastOk || now - lastOk > PROVIDER_DEAD_MS;
  });
  if (!dead) return false;

  const lastAlert = Number(await metaGet(env, META_PROVIDER_ALERT)) || 0;
  if (lastAlert && now - lastAlert < ALERT_COOLDOWN_MS) return false;

  if (!(await sendOwnerMessage(env, providerAlertText(rows, now)))) return false;
  await metaSet(env, META_PROVIDER_ALERT, String(now));
  return true;
};

const runScheduledTelemetry = async (env, now) => {
  if (!env || !env.DB || !env.BOT_TOKEN) return;
  if (new Date(now).getUTCHours() === HEARTBEAT_HOUR_UTC) {
    try {
      await sendDailyHeartbeat(env, now);
    } catch (error) {
      /* heartbeat не должен ломать напоминания */
    }
  }
  try {
    await alertBothProvidersDown(env, now);
  } catch (error) {
    /* алерт не должен ломать напоминания */
  }
};

const scheduled = async (event, env, ctx) => {
  if (!env || !env.DB) return;

  /* Счётчики лимитов нужны только на 2 суток (самое длинное окно — день). */
  try {
    await env.DB.prepare("DELETE FROM run_hits WHERE window_start < ?")
      .bind(Date.now() - RUN_HITS_TTL)
      .run();
  } catch (error) {
    /* чистка не критична для напоминаний */
  }

  if (!env.BOT_TOKEN) return;

  /* Cloudflare кладёт в event время срабатывания Cron; в ручном вызове его нет. */
  const scheduledAt = Number(event && event.scheduledTime) || Date.now();

  /* Квиз: дневной пост в 10:00 МСК и закрытие старых. Ошибки не мешают напоминаниям. */
  try {
    await maybeSendDailyQuiz(env, scheduledAt);
    await closeStaleQuizzes(env, APP_URL);
  } catch (error) {
    /* ignore */
  }
  try {
    await runScheduledTelemetry(env, scheduledAt);
  } catch (error) {
    /* наблюдаемость не должна ломать напоминания */
  }

  if (env.GITHUB_TOKEN) {
    const repo = env.GITHUB_REPO || DEFAULT_REPO;
    if (ctx && ctx.waitUntil) ctx.waitUntil(syncBacklog(env, repo).catch(() => {}));
  }

  let rows;
  try {
    const result = await env.DB.prepare(
      `SELECT u.user_id AS user_id, u.last_reminded AS last_reminded, p.data AS data
       FROM users u
       JOIN progress p ON p.user_id = u.user_id
       WHERE u.enabled = 1`
    ).all();
    rows = (result && result.results) || [];
  } catch (error) {
    return;
  }

  for (const row of rows) {
    try {
      const due = countDue(parseProgressData(row.data));
      if (due <= 0) continue;

      const lastReminded = Number(row.last_reminded) || 0;
      if (Date.now() - lastReminded <= REMIND_INTERVAL) continue;

      const sent = await sendReminder(env.BOT_TOKEN, row.user_id, due);
      if (!sent) continue;

      const now = Date.now();
      await env.DB.prepare("UPDATE users SET last_reminded = ?, updated_at = ? WHERE user_id = ?")
        .bind(now, new Date(now).toISOString(), row.user_id)
        .run();
    } catch (error) {
      /* сбой одного пользователя не мешает остальным */
    }
  }
};


/* ---------- Админка: вход по паролю и бэклог GitHub для владельца ---------- */

const GITHUB_API = "https://api.github.com";
const DEFAULT_REPO = "ward93-ux/java-quiz";
const ADMIN_SESSION_TTL = 12 * 60 * 60 * 1000;

const sha256Hex = async (value) =>
  toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(value))));

const constantTimeEqual = (a, b) => {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
};

const adminSession = async (env) => {
  const payload = btoa(JSON.stringify({ exp: Date.now() + ADMIN_SESSION_TTL }));
  const signature = toHex(await hmac(new TextEncoder().encode(env.ADMIN_SESSION_SECRET), payload));
  return `${payload}.${signature}`;
};

const verifyAdminToken = async (token, env) => {
  if (!env.ADMIN_SESSION_SECRET) return false;
  if (!token) return false;

  const [payload, signature] = String(token).split(".");
  if (!payload || !signature) return false;

  const expected = toHex(await hmac(new TextEncoder().encode(env.ADMIN_SESSION_SECRET), payload));
  if (!constantTimeEqual(expected, signature)) return false;

  try {
    const data = JSON.parse(atob(payload));
    return Number(data.exp) > Date.now();
  } catch (error) {
    return false;
  }
};

const verifyAdminSession = async (request, env) => {
  const header = request.headers.get("Authorization") || "";
  return verifyAdminToken(header.replace(/^Bearer\s+/i, "").trim(), env);
};

const readBody = async (request) => {
  if (request.method !== "POST") return { error: json({ error: "method-not-allowed" }, 405) };

  const raw = await request.text();
  if (raw.length > MAX_BODY) return { error: json({ error: "too-large" }, 413) };

  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== "object") return { error: json({ error: "bad-body" }, 400) };
    return { body };
  } catch (error) {
    return { error: json({ error: "bad-json" }, 400) };
  }
};

const handleAdminLogin = async (request, env) => {
  if (!env.ADMIN_PASSWORD_HASH || !env.ADMIN_SESSION_SECRET) {
    return json({ error: "not-configured" }, 503);
  }

  const { body, error } = await readBody(request);
  if (error) return error;

  const password = String(body.password || "");
  if (!password || password.length > 200) {
    return json({ error: "bad-credentials" }, 401);
  }

  const hash = await sha256Hex(password);
  if (!constantTimeEqual(hash, String(env.ADMIN_PASSWORD_HASH).toLowerCase())) {
    return json({ error: "bad-credentials" }, 401);
  }

  return json({ ok: true, token: await adminSession(env), expiresIn: ADMIN_SESSION_TTL });
};

const github = async (env, path, options = {}) => {
  const token = env.GITHUB_TOKEN;
  if (!token) {
    const error = new Error("no-github-token");
    error.status = 0;
    throw error;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const response = await fetch(`${GITHUB_API}${path}`, {
      ...options,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "java-quiz-backlog",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
      },
      signal: controller.signal,
    });

    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      data = null;
    }

    if (!response.ok) {
      const error = new Error(`github-${response.status}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timer);
  }
};

const graphql = async (env, query, variables = {}) => {
  const token = env.GITHUB_TOKEN;
  if (!token) {
    const error = new Error("no-github-token");
    error.status = 0;
    throw error;
  }

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "java-quiz-backlog",
    },
    body: JSON.stringify({ query, variables }),
  });

  const data = await response.json().catch(() => null);
  if (!response.ok || (data && Array.isArray(data.errors) && data.errors.length)) {
    const error = new Error("graphql-failed");
    error.status = response.status || 0;
    error.data = data;
    throw error;
  }
  return data ? data.data : null;
};

const normalizeComment = (comment) => ({
  author: (comment.user && comment.user.login) || "",
  body: (comment.body || "").slice(0, 2000),
  createdAt: comment.created_at,
  url: comment.html_url,
});

const normalizeIssue = (issue, withBody = false) => ({
  number: issue.number,
  title: issue.title,
  state: issue.state,
  labels: (issue.labels || []).map((label) => (typeof label === "string" ? label : label.name)),
  updatedAt: issue.updated_at,
  url: issue.html_url,
  ...(withBody
    ? { body: (issue.body || "").slice(0, 4000) }
    : { preview: (issue.body || "").replace(/\s+/g, " ").trim().slice(0, 140) }),
});

const BACKLOG_TTL = 5 * 60 * 1000;
let backlogTableReady = false;

const ensureBacklogTable = async (env) => {
  if (backlogTableReady || !env.DB) return;
  try {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS backlog_cache (repo TEXT PRIMARY KEY, data TEXT NOT NULL, synced_at INTEGER NOT NULL)"
    ).run();
    backlogTableReady = true;
  } catch (error) {
    /* таблицу создадим позже или она уже есть */
  }
};

const loadBacklogCache = async (env, repo) => {
  await ensureBacklogTable(env);
  try {
    const row = await env.DB.prepare("SELECT data, synced_at FROM backlog_cache WHERE repo = ?")
      .bind(repo)
      .first();
    if (!row) return null;
    const data = JSON.parse(row.data);
    return { issues: data.issues || [], labels: data.labels || [], syncedAt: Number(row.synced_at) || 0 };
  } catch (error) {
    return null;
  }
};

const saveBacklogCache = async (env, repo, issues, labels) => {
  await ensureBacklogTable(env);
  try {
    await env.DB.prepare(
      `INSERT INTO backlog_cache (repo, data, synced_at) VALUES (?, ?, ?)
       ON CONFLICT(repo) DO UPDATE SET data = excluded.data, synced_at = excluded.synced_at`
    )
      .bind(repo, JSON.stringify({ issues, labels }), Date.now())
      .run();
  } catch (error) {
    /* без кэша работаем как раньше */
  }
};

/* Одна страница на 100 задач резала хвост репозитория: открытые задачи старше
   сотни не попадали в кэш доски. Тянем все страницы, как и снимок backlog.json. */
const githubAll = async (env, url, maxPages = 30) => {
  const all = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const rows = await github(env, `${url}&page=${page}`);
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows);
    if (rows.length < 100) break;
  }
  return all;
};

const syncBacklog = async (env, repo) => {
  const issues = await githubAll(env, `/repos/${repo}/issues?state=all&per_page=100&sort=updated`);
  const labels = await github(env, `/repos/${repo}/labels?per_page=100`);

  const full = (issues || [])
    .filter((issue) => !issue.pull_request)
    .map((issue) => normalizeIssue(issue, true));
  const slim = (labels || []).map((label) => ({ name: label.name, color: label.color }));

  await saveBacklogCache(env, repo, full, slim);
  return { issues: full, labels: slim, syncedAt: Date.now() };
};

const previewIssue = (issue) => {
  const { body, comments, ...rest } = issue;
  return {
    ...rest,
    preview: (body || "").replace(/\s+/g, " ").trim().slice(0, 140),
  };
};

const updateBacklogCache = async (env, repo, updater) => {
  const cached = await loadBacklogCache(env, repo);
  if (!cached) return;
  try {
    const next = updater({ issues: [...cached.issues], labels: [...cached.labels] });
    if (next) await saveBacklogCache(env, repo, next.issues, next.labels);
  } catch (error) {
    /* ignore */
  }
};

/* Admin-only: сводка по базе пользователей. */
const handleAdminUsers = async (request, env) => {
  if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
  if (!(await verifyAdminSession(request, env))) return json({ error: "unauthorized" }, 401);

  const users = await env.DB.prepare("SELECT COUNT(*) AS total FROM users").first();
  const enabled = await env.DB.prepare(
    "SELECT COUNT(*) AS total FROM users WHERE enabled = 1"
  ).first();
  const progress = await env.DB.prepare("SELECT COUNT(*) AS total FROM progress").first();
  return json({
    ok: true,
    users: Number(users && users.total) || 0,
    enabled: Number(enabled && enabled.total) || 0,
    progress: Number(progress && progress.total) || 0,
  });
};

/* Admin-only: посмотреть пользователя и наличие progress по Telegram id. */
const handleAdminUser = async (request, env) => {
  if (request.method !== "GET") return json({ error: "method-not-allowed" }, 405);
  if (!(await verifyAdminSession(request, env))) return json({ error: "unauthorized" }, 401);

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return json({ error: "bad-id" }, 400);

  const user = await env.DB.prepare(
    "SELECT user_id, enabled, last_reminded, updated_at FROM users WHERE user_id = ?"
  )
    .bind(id)
    .first();
  const progress = await env.DB.prepare(
    "SELECT updated_at, length(data) AS bytes FROM progress WHERE user_id = ?"
  )
    .bind(id)
    .first();

  if (!user && !progress) return json({ ok: false, error: "not-found", id }, 404);
  return json({
    ok: true,
    id,
    user: user || null,
    progress: progress
      ? { updatedAt: progress.updated_at, bytes: Number(progress.bytes) || 0 }
      : null,
  });
};

const handleBacklog = async (request, env, ctx) => {
  const { body, error } = await readBody(request);
  if (error) return error;

  const authorized =
    (await verifyAdminSession(request, env)) || (await verifyAdminToken(body.token, env));
  if (!authorized) {
    return json({ error: "unauthorized" }, 401);
  }

  const repo = env.GITHUB_REPO || DEFAULT_REPO;

  try {
    if (body.action === "list") {
      let cached = await loadBacklogCache(env, repo);

      /* list — только чтение кэша. Никакого GitHub-синка в этом запросе:
         иначе список висит десятки секунд. Обновление кэша делает cron и
         отдельный sync-backlog workflow. */
      if (!cached) {
        return json({ ok: true, issues: [], labels: [], syncedAt: 0, syncing: true });
      }

      const allIssues = cached.issues.map(previewIssue);
      const limitRaw = Number(body.limit);
      const limit = Number.isFinite(limitRaw) && limitRaw > 0
        ? Math.min(100, Math.floor(limitRaw))
        : allIssues.length;
      return json({
        ok: true,
        issues: allIssues.slice(0, limit),
        total: allIssues.length,
        labels: cached.labels,
        syncedAt: cached.syncedAt,
      });
    }

    if (body.action === "count") {
      const cached = await loadBacklogCache(env, repo);
      return json({
        ok: true,
        count: cached ? cached.issues.length : 0,
        bytes: cached ? JSON.stringify(cached).length : 0,
        syncedAt: cached ? cached.syncedAt : 0,
      });
    }

    if (body.action === "sync") {
      const synced = await syncBacklog(env, repo);
      return json({
        ok: true,
        issues: synced.issues.map(previewIssue),
        labels: synced.labels,
        syncedAt: synced.syncedAt,
      });
    }

    if (body.action === "issue") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      let cached = await loadBacklogCache(env, repo);
      if (!cached) cached = await syncBacklog(env, repo).catch(() => null);
      const cachedIssue = cached && cached.issues.find((item) => item.number === number);
      if (cachedIssue) return json({ ok: true, issue: cachedIssue });

      const issue = await github(env, `/repos/${repo}/issues/${number}`);
      return json({ ok: true, issue: normalizeIssue(issue, true) });
    }

    if (body.action === "create") {
      const title = String(body.title || "").trim();
      if (title.length < 3) return json({ error: "bad-title" }, 400);

      const issue = await github(env, `/repos/${repo}/issues`, {
        method: "POST",
        body: JSON.stringify({
          title,
          body: String(body.body || "").slice(0, 20000),
          labels: Array.isArray(body.labels) ? body.labels.slice(0, 10) : [],
        }),
      });

      const full = normalizeIssue(issue, true);
      await updateBacklogCache(env, repo, (cache) => ({ ...cache, issues: [...cache.issues, full] }));
      return json({ ok: true, issue: normalizeIssue(issue) });
    }

    if (body.action === "state") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      const state = body.state === "closed" ? "closed" : "open";
      const payload = state === "closed" ? { state, state_reason: "completed" } : { state };
      const issue = await github(env, `/repos/${repo}/issues/${number}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      const full = normalizeIssue(issue, true);
      await updateBacklogCache(env, repo, (cache) => ({
        ...cache,
        issues: cache.issues.map((item) => (item.number === full.number ? full : item)),
      }));
      return json({ ok: true, issue: normalizeIssue(issue) });
    }

    if (body.action === "labels") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      const issue = await github(env, `/repos/${repo}/issues/${number}`, {
        method: "PATCH",
        body: JSON.stringify({ labels: Array.isArray(body.labels) ? body.labels.slice(0, 10) : [] }),
      });

      const full = normalizeIssue(issue, true);
      await updateBacklogCache(env, repo, (cache) => ({
        ...cache,
        issues: cache.issues.map((item) => (item.number === full.number ? full : item)),
      }));
      return json({ ok: true, issue: normalizeIssue(issue) });
    }

    if (body.action === "comment") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      const text = String(body.body || "").trim().slice(0, 4000);
      if (!text) return json({ error: "bad-comment" }, 400);

      const comment = await github(env, `/repos/${repo}/issues/${number}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: text }),
      });

      let notify = null;
      if (body.notify !== false) {
        notify = await notifyQuestion(env, number, text, body.answer === true ? "answer" : "question");
      }

      return json({
        ok: true,
        comment: normalizeComment(comment),
        notified: Boolean(notify && notify.ok),
        notifyReason: notify && notify.reason ? notify.reason : "",
      });
    }

    if (body.action === "update") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      const payload = {};
      if (Array.isArray(body.labels)) payload.labels = body.labels.slice(0, 10);
      if (body.state === "closed") {
        payload.state = "closed";
        payload.state_reason = "completed";
      } else if (body.state === "open") {
        payload.state = "open";
      }
      if (!Object.keys(payload).length) return json({ error: "bad-update" }, 400);

      const issue = await github(env, `/repos/${repo}/issues/${number}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      const full = normalizeIssue(issue, true);
      await updateBacklogCache(env, repo, (cache) => ({
        ...cache,
        issues: cache.issues.map((item) => (item.number === full.number ? full : item)),
      }));
      return json({ ok: true, issue: normalizeIssue(issue) });
    }

    if (body.action === "delete") {
      const number = Number(body.number);
      if (!number) return json({ error: "bad-number" }, 400);

      const issue = await github(env, `/repos/${repo}/issues/${number}`);
      const labels = (issue.labels || []).map((label) =>
        typeof label === "string" ? label : label.name
      );
      if (!labels.includes("archive")) {
        return json({ error: "not-archived" }, 403);
      }

      await graphql(
        env,
        `mutation($id: ID!) { deleteIssue(input: { issueId: $id }) { clientMutationId } }`,
        { id: issue.node_id }
      );

      await updateBacklogCache(env, repo, (cache) => ({
        ...cache,
        issues: cache.issues.filter((item) => item.number !== number),
      }));

      return json({ ok: true });
    }

    if (body.action === "create-label") {
      const name = String(body.name || "").trim();
      if (!name) return json({ error: "bad-name" }, 400);

      const label = await github(env, `/repos/${repo}/labels`, {
        method: "POST",
        body: JSON.stringify({
          name,
          color: String(body.color || "ededed").replace("#", "").slice(0, 6),
          description: String(body.description || "").slice(0, 100),
        }),
      });

      await updateBacklogCache(env, repo, (cache) => ({
        ...cache,
        labels: [...cache.labels, { name: label.name, color: label.color }],
      }));
      return json({ ok: true, label: { name: label.name, color: label.color } });
    }

    return json({ error: "bad-action" }, 400);
  } catch (error) {
    const status = Number(error.status) || 0;
    if (status === 401 || status === 403) return json({ error: "github-forbidden" }, 403);
    if (status === 404) return json({ error: "github-not-found" }, 404);
    if (status === 0) return json({ error: "github-not-configured" }, 503);
    return json({ error: "github-error" }, 502);
  }
};

/* ---------- RUM для #111 ---------- */

let perfTableReady = false;

const ensurePerfTable = async (env) => {
  if (perfTableReady) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS perf_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      version TEXT NOT NULL,
      app_ready_ms INTEGER,
      fcp_ms INTEGER,
      dcl_ms INTEGER,
      load_ms INTEGER,
      dom_interactive_ms INTEGER,
      nav_type TEXT,
      effective_type TEXT,
      rtt_ms INTEGER,
      downlink_kbps INTEGER,
      device_memory REAL,
      hardware_concurrency INTEGER,
      sw_controlled INTEGER,
      screen TEXT,
      requests INTEGER,
      transfer_bytes INTEGER,
      long_tasks INTEGER,
      max_long_task_ms INTEGER,
      error_count INTEGER,
      is_test INTEGER NOT NULL DEFAULT 0
    )`
  ).run();
  /* Старые строки до появления флага считаем тестовыми: реальных
     пользователей на момент миграции ещё не было. */
  try {
    await env.DB.prepare(
      "ALTER TABLE perf_events ADD COLUMN is_test INTEGER NOT NULL DEFAULT 1"
    ).run();
  } catch (error) {
    /* колонка уже есть — это нормальный путь после первого запуска */
  }
  /* Один раз помечаем автоматические замеры 0.225 тестовыми. */
  try {
    const cleanup = await env.DB.prepare(
      "SELECT value FROM meta WHERE key = 'perf_cleanup_0225'"
    ).first();
    if (!cleanup) {
      await env.DB.prepare(
        "UPDATE perf_events SET is_test = 1 WHERE is_test = 0 AND version = '0.225'"
      ).run();
      await env.DB.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('perf_cleanup_0225', '1')"
      ).run();
    }
  } catch (error) {
    /* meta может отсутствовать в старом локальном окружении — не блокируем RUM */
  }
  /* Если владелец подтвердил, что события 0.225 — его реальные запуски,
     возвращаем их в сводку; автоматические события уже помечены is_test. */
  try {
    const restored = await env.DB.prepare(
      "SELECT value FROM meta WHERE key = 'perf_restore_0225'"
    ).first();
    if (!restored) {
      await env.DB.prepare(
        "UPDATE perf_events SET is_test = 0 WHERE version = '0.225'"
      ).run();
      await env.DB.prepare(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('perf_restore_0225', '1')"
      ).run();
    }
  } catch (error) {}

  perfTableReady = true;
};

const perfNumber = (value, max = 1_000_000) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return Math.max(0, Math.min(max, Math.round(number)));
};

const perfText = (value, max = 40) => String(value == null ? "" : value).slice(0, max);

const handlePerf = async (request, env) => {
  try {
    await ensurePerfTable(env);
  } catch (error) {
    return json({ error: "perf-schema" }, 500);
  }

  if (request.method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT version, COUNT(*) AS n,
              AVG(app_ready_ms) AS avg_ready,
              MIN(app_ready_ms) AS min_ready,
              MAX(app_ready_ms) AS max_ready,
              AVG(fcp_ms) AS avg_fcp
       FROM perf_events
       WHERE is_test = 0 AND created_at >= datetime('now', '-14 day')
       GROUP BY version
       ORDER BY n DESC
       LIMIT 10`
    ).all();
    return json({ ok: true, results: rows.results || [] });
  }

  if (request.method !== "POST") {
    return json({ error: "method-not-allowed" }, 405);
  }

  const raw = await request.text();
  if (raw.length > 2048) return json({ error: "too-large" }, 413);

  let body;
  try {
    body = JSON.parse(raw);
  } catch (error) {
    return json({ error: "bad-json" }, 400);
  }
  if (!body || typeof body !== "object") return json({ error: "bad-body" }, 400);

  const now = new Date().toISOString();
  const bound = [
    now,
    perfText(body.version, 24) || "unknown",
    perfNumber(body.appReadyMs),
    perfNumber(body.fcpMs),
    perfNumber(body.dclMs),
    perfNumber(body.loadMs),
    perfNumber(body.domInteractiveMs),
    perfText(body.navType, 20),
    perfText(body.effectiveType, 12),
    perfNumber(body.rttMs, 60_000),
    perfNumber(body.downlinkKbps, 1_000_000),
    perfNumber(body.deviceMemory, 1024),
    perfNumber(body.hardwareConcurrency, 256),
    body.swControlled ? 1 : 0,
    perfText(body.screen, 32),
    perfNumber(body.requests, 10_000),
    perfNumber(body.transferBytes, 100_000_000),
    perfNumber(body.longTasks, 10_000),
    perfNumber(body.maxLongTaskMs),
    perfNumber(body.errorCount, 1_000),
    body.isTest ? 1 : 0,
  ];

  await env.DB.prepare(
    `INSERT INTO perf_events
      (created_at, version, app_ready_ms, fcp_ms, dcl_ms, load_ms,
       dom_interactive_ms, nav_type, effective_type, rtt_ms, downlink_kbps,
       device_memory, hardware_concurrency, sw_controlled, screen, requests,
       transfer_bytes, long_tasks, max_long_task_ms, error_count, is_test)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(...bound)
    .run();

  return json({ ok: true });
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const withCors = (response) => cors(response, env, request);

    if (request.method === "OPTIONS") {
      const origin = request.headers.get("Origin");
      if (SYNC_PATHS.has(url.pathname) && !isOriginAllowed(env, origin)) {
        return withCors(json({ error: "forbidden-origin" }, 403));
      }
      return withCors(new Response(null, { status: 204 }));
    }

    /* Чужой Origin на sync-маршруте — 403 без ACAO. Пустой Origin (не
       браузер: curl, старый WebView) пропускаем, чтобы не ломать клиентов. */
    if (request.method === "POST" && SYNC_PATHS.has(url.pathname)) {
      const origin = request.headers.get("Origin");
      if (origin && !isOriginAllowed(env, origin)) {
        return withCors(json({ error: "forbidden-origin" }, 403));
      }
    }

    if (url.pathname === "/api/health") {
      return withCors(await health(env, url));
    }

    if (url.pathname === "/api/remind") {
      const response = await withSyncLog("remind", request, env, (info) =>
        handleRemind(request, env, info)
      );
      return withCors(response);
    }

    if (url.pathname === "/api/admin/login") {
      return withCors(await handleAdminLogin(request, env));
    }

    if (url.pathname === "/api/telegram/webhook") {
      return await handleTelegramWebhook(request, env);
    }

    if (url.pathname === "/api/telegram/setup") {
      return withCors(await handleTelegramSetup(request, env));
    }

    if (url.pathname === "/api/telegram/send-file") {
      return withCors(await sendFileToOwner(request, env));
    }

    if (url.pathname === "/api/telegram/notify") {
      return withCors(await handleTelegramNotify(request, env));
    }

    if (url.pathname === "/api/run") {
      return withCors(await handleRun(request, env, ctx));
    }

    if (url.pathname === "/api/backlog") {
      return withCors(await handleBacklog(request, env, ctx));
    }

    if (url.pathname === "/api/admin/users") {
      return withCors(await handleAdminUsers(request, env));
    }

    if (url.pathname === "/api/admin/user") {
      return withCors(await handleAdminUser(request, env));
    }

    if (url.pathname === "/api/perf") {
      return withCors(await handlePerf(request, env));
    }

    if (url.pathname !== "/api/progress") {
      return withCors(json({ error: "not-found" }, 404));
    }

    const response = await withSyncLog("progress", request, env, (info) =>
      handleProgress(request, env, info)
    );
    return withCors(response);
  },
  scheduled,
};
