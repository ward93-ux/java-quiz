/* Cloudflare Worker: синхронизация прогресса Java Quiz.
   Проверяет initData от Telegram и хранит снимок прогресса в D1.

   Переменные окружения:
     BOT_TOKEN — токен бота (секрет)
     DB        — привязка D1 (база java-quiz)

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

   Напоминания о просроченных повторениях шлёт Cron Trigger раз в час. */

const DEFAULT_ORIGIN = "https://ward93-ux.github.io";
const APP_URL = "https://ward93-ux.github.io/java-quiz/";
const MAX_BODY = 64 * 1024;
const AUTH_TTL = 7 * 24 * 60 * 60;
const REMIND_INTERVAL = 20 * 60 * 60 * 1000;

const allowedOrigins = (env) =>
  String((env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGIN)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const cors = (response, env, request) => {
  const allowed = allowedOrigins(env);
  const origin = request ? request.headers.get("Origin") : "";
  response.headers.set(
    "Access-Control-Allow-Origin",
    origin && allowed.includes(origin) ? origin : allowed[0]
  );
  response.headers.set("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type");
  response.headers.set("Vary", "Origin");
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

const reminderText = (due) => `Пора повторить: ${due} ${questionsWord(due)} по Java.\n${APP_URL}`;

const sendReminder = async (botToken, userId, due) => {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: userId,
      text: reminderText(due),
      disable_web_page_preview: true,
    }),
  });

  const result = await response.json().catch(() => null);
  return Boolean(result && result.ok);
};

const handleRemind = async (request, env) => {
  if (request.method !== "POST") {
    return json({ error: "method-not-allowed" }, 405);
  }

  const raw = await request.text();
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

const scheduled = async (event, env, ctx) => {
  if (!env || !env.DB || !env.BOT_TOKEN) return;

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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const withCors = (response) => cors(response, env, request);

    if (request.method === "OPTIONS") {
      return withCors(new Response(null, { status: 204 }));
    }

    if (url.pathname === "/api/health") {
      return withCors(
        json({
          ok: true,
          db: Boolean(env.DB),
          auth: Boolean(env.BOT_TOKEN),
        })
      );
    }

    if (url.pathname === "/api/remind") {
      return withCors(await handleRemind(request, env));
    }

    if (url.pathname !== "/api/progress") {
      return withCors(json({ error: "not-found" }, 404));
    }

    if (request.method !== "POST") {
      return withCors(json({ error: "method-not-allowed" }, 405));
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY) {
      return withCors(json({ error: "too-large" }, 413));
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch (error) {
      return withCors(json({ error: "bad-json" }, 400));
    }

    const user = await verifyInitData(body.initData, env.BOT_TOKEN);
    if (!user) {
      return withCors(json({ error: "unauthorized" }, 401));
    }

    if (body.mode === "load") {
      const row = await env.DB.prepare(
        "SELECT data, updated_at FROM progress WHERE user_id = ?"
      )
        .bind(user.id)
        .first();

      return withCors(
        json({
          progress: row ? JSON.parse(row.data) : null,
          updatedAt: row ? row.updated_at : null,
        })
      );
    }

    if (body.mode === "save") {
      const progress = body.progress;
      if (!progress || typeof progress !== "object") {
        return withCors(json({ error: "bad-progress" }, 400));
      }

      const data = JSON.stringify(progress);
      if (data.length > MAX_BODY) {
        return withCors(json({ error: "too-large" }, 413));
      }

      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO progress (user_id, data, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
      )
        .bind(user.id, data, now)
        .run();

      return withCors(json({ ok: true, updatedAt: now }));
    }

    return withCors(json({ error: "bad-mode" }, 400));
  },
  scheduled,
};
