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
     ); */

const ALLOWED_ORIGIN = "https://ward93-ux.github.io";
const MAX_BODY = 64 * 1024;
const AUTH_TTL = 7 * 24 * 60 * 60;

const cors = (response) => {
  response.headers.set("Access-Control-Allow-Origin", ALLOWED_ORIGIN);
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return cors(new Response(null, { status: 204 }));
    }

    if (url.pathname === "/api/health") {
      return cors(
        json({
          ok: true,
          db: Boolean(env.DB),
          auth: Boolean(env.BOT_TOKEN),
        })
      );
    }

    if (url.pathname !== "/api/progress") {
      return cors(json({ error: "not-found" }, 404));
    }

    if (request.method !== "POST") {
      return cors(json({ error: "method-not-allowed" }, 405));
    }

    const raw = await request.text();
    if (raw.length > MAX_BODY) {
      return cors(json({ error: "too-large" }, 413));
    }

    let body;
    try {
      body = JSON.parse(raw);
    } catch (error) {
      return cors(json({ error: "bad-json" }, 400));
    }

    const user = await verifyInitData(body.initData, env.BOT_TOKEN);
    if (!user) {
      return cors(json({ error: "unauthorized" }, 401));
    }

    if (body.mode === "load") {
      const row = await env.DB.prepare(
        "SELECT data, updated_at FROM progress WHERE user_id = ?"
      )
        .bind(user.id)
        .first();

      return cors(
        json({
          progress: row ? JSON.parse(row.data) : null,
          updatedAt: row ? row.updated_at : null,
        })
      );
    }

    if (body.mode === "save") {
      const progress = body.progress;
      if (!progress || typeof progress !== "object") {
        return cors(json({ error: "bad-progress" }, 400));
      }

      const data = JSON.stringify(progress);
      if (data.length > MAX_BODY) {
        return cors(json({ error: "too-large" }, 413));
      }

      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO progress (user_id, data, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at`
      )
        .bind(user.id, data, now)
        .run();

      return cors(json({ ok: true, updatedAt: now }));
    }

    return cors(json({ error: "bad-mode" }, 400));
  },
};
