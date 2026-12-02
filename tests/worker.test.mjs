/* Контракт Cloudflare Worker: подпись initData, коды ответов, сохранение и загрузка.
   Запуск: node tests/worker.test.mjs (D1 подменяется фейком). */

import worker from "../worker/src/index.js";

const BOT_TOKEN = "123456:TEST-TOKEN";
const USER_ID = 149809532;

let passed = 0;
let failed = 0;

const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${error.message}`);
  }
};

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

/* ---------- Подпись initData ---------- */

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

const signInitData = async ({ token = BOT_TOKEN, userId = USER_ID, authDate } = {}) => {
  const params = new URLSearchParams();
  params.set("auth_date", String(authDate ?? Math.floor(Date.now() / 1000)));
  params.set("query_id", "AAH");
  params.set("user", JSON.stringify({ id: userId, first_name: "Test" }));

  const dataCheckString = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join("\n");

  const secret = await hmac(new TextEncoder().encode("WebAppData"), token);
  params.set("hash", toHex(await hmac(secret, dataCheckString)));
  return params.toString();
};

/* ---------- Фейковая D1 ---------- */

const createDb = () => {
  const rows = new Map();

  return {
    rows,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.includes("SELECT data")) {
                const row = rows.get(args[0]);
                return row ? { data: row.data, updated_at: row.updated_at } : null;
              }
              return null;
            },
            async run() {
              if (sql.includes("INSERT INTO progress")) {
                const [id, data, updatedAt] = args;
                rows.set(id, { data, updated_at: updatedAt });
              }
              return { success: true };
            },
          };
        },
      };
    },
  };
};

const env = () => ({ DB: createDb(), BOT_TOKEN });

const call = (envValue, path, { method = "POST", body, origin } = {}) =>
  worker.fetch(
    new Request(`https://java-quiz-sync.test${path}`, {
      method,
      headers: origin ? { Origin: origin } : {},
      body,
    }),
    envValue
  );

const post = async (envValue, payload, options = {}) =>
  call(envValue, "/api/progress", { body: JSON.stringify(payload), ...options });

/* ---------- Тесты ---------- */

await test("health отвечает ok/db/auth", async () => {
  const response = await call(env(), "/api/health", { method: "GET" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.ok === true && data.db === true && data.auth === true, JSON.stringify(data));
});

await test("CORS: разрешённый origin", async () => {
  const response = await call(env(), "/api/health", {
    method: "GET",
    origin: "https://ward93-ux.github.io",
  });
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://ward93-ux.github.io",
    "нет заголовка CORS"
  );
});

await test("OPTIONS отвечает 204", async () => {
  const response = await call(env(), "/api/progress", { method: "OPTIONS" });
  assert(response.status === 204, `статус ${response.status}`);
});

await test("без initData — 401", async () => {
  const response = await post(env(), { mode: "load" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("подделанная подпись — 401", async () => {
  const valid = await signInitData();
  const tampered = valid.replace(/hash=[0-9a-f]+/, "hash=0000000000000000000000000000000000000000000000000000000000000000");
  const response = await post(env(), { initData: tampered, mode: "load" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("чужой токен — 401", async () => {
  const foreign = await signInitData({ token: "999:OTHER" });
  const response = await post(env(), { initData: foreign, mode: "load" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("устаревший auth_date — 401", async () => {
  const old = await signInitData({ authDate: Math.floor(Date.now() / 1000) - 8 * 24 * 60 * 60 });
  const response = await post(env(), { initData: old, mode: "load" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("битый JSON — 400", async () => {
  const response = await call(env(), "/api/progress", { body: "{oops" });
  assert(response.status === 400, `статус ${response.status}`);
});

await test("слишком большое тело — 413", async () => {
  const big = JSON.stringify({ mode: "load", initData: "x".repeat(70 * 1024) });
  const response = await call(env(), "/api/progress", { body: big });
  assert(response.status === 413, `статус ${response.status}`);
});

await test("GET на /api/progress — 405", async () => {
  const response = await call(env(), "/api/progress", { method: "GET" });
  assert(response.status === 405, `статус ${response.status}`);
});

await test("неизвестный путь — 404", async () => {
  const response = await call(env(), "/api/nope", { method: "GET" });
  assert(response.status === 404, `статус ${response.status}`);
});

await test("неизвестный режим — 400", async () => {
  const initData = await signInitData();
  const response = await post(env(), { initData, mode: "sync" });
  assert(response.status === 400, `статус ${response.status}`);
});

await test("save и load возвращают один и тот же прогресс", async () => {
  const envValue = env();
  const initData = await signInitData();
  const progress = {
    progress: { topics: { computer: { best: 100, attempts: 2 } }, attempts: 5, correct: 4 },
    srs: { "computer:0": { streak: 1, due: 1000, seen: 1 } },
    practice: { "cls-t1": { solved: true, code: "class Main {}" } },
  };

  const saved = await post(envValue, { initData, mode: "save", progress });
  assert(saved.status === 200, `save: статус ${saved.status}`);
  assert(envValue.DB.rows.has(USER_ID), "запись не сохранилась в D1");

  const loaded = await post(envValue, { initData, mode: "load" });
  const data = await loaded.json();
  assert(loaded.status === 200, `load: статус ${loaded.status}`);
  assert(JSON.stringify(data.progress) === JSON.stringify(progress), "прогресс не совпал");
  assert(typeof data.updatedAt === "string" && data.updatedAt.length > 0, "нет updatedAt");
});

await test("пустая база — прогресс null", async () => {
  const initData = await signInitData();
  const response = await post(env(), { initData, mode: "load" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.progress === null, "ожидался null");
});

await test("save без прогресса — 400", async () => {
  const initData = await signInitData();
  const response = await post(env(), { initData, mode: "save" });
  assert(response.status === 400, `статус ${response.status}`);
});

await test("разные пользователи не видят чужой прогресс", async () => {
  const envValue = env();
  const first = await signInitData({ userId: 111 });
  const second = await signInitData({ userId: 222 });

  await post(envValue, {
    initData: first,
    mode: "save",
    progress: { progress: { topics: {}, attempts: 1, correct: 1 }, srs: {}, practice: {} },
  });

  const response = await post(envValue, { initData: second, mode: "load" });
  const data = await response.json();
  assert(data.progress === null, "второй пользователь увидел чужой прогресс");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}
