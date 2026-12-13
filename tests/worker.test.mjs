/* Контракт Cloudflare Worker: подпись initData, коды ответов, сохранение и загрузка.
   Запуск: node tests/worker.test.mjs (D1 подменяется фейком). */

import { gzipSync } from "node:zlib";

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
  const users = new Map();
  const backlog = new Map();
  const hits = new Map();
  const stats = new Map();
  const providerState = new Map();
  const meta = new Map();

  const statement = (sql, args) => ({
    async first() {
      if (sql.includes("FROM users")) {
        const row = users.get(args[0]);
        return row ? { enabled: row.enabled, last_reminded: row.last_reminded } : null;
      }
      if (sql.includes("FROM backlog_cache")) {
        const row = backlog.get(args[0]);
        return row ? { data: row.data, synced_at: row.synced_at } : null;
      }
      if (sql.includes("FROM meta")) {
        return meta.has(args[0]) ? { value: meta.get(args[0]) } : null;
      }
      if (sql.includes("SELECT data")) {
        const row = rows.get(args[0]);
        return row ? { data: row.data, updated_at: row.updated_at } : null;
      }
      if (sql.includes("INSERT INTO run_hits")) {
        const [key, kind, start] = args;
        const id = `${key}\u0000${kind}\u0000${start}`;
        const previous = hits.get(id);
        const count = (previous ? previous.count : 0) + 1;
        hits.set(id, { key, kind, start: Number(start), count });
        return { count };
      }
      return null;
    },
    async run() {
      if (sql.includes("INSERT INTO progress")) {
        const [id, data, updatedAt] = args;
        rows.set(id, { data, updated_at: updatedAt });
      }
      if (sql.includes("INSERT INTO backlog_cache")) {
        const [repo, data, syncedAt] = args;
        backlog.set(repo, { data, synced_at: syncedAt });
      }
      if (sql.includes("INSERT INTO users")) {
        const [id, enabled, updatedAt] = args;
        const previous = users.get(id);
        users.set(id, {
          enabled: Number(enabled),
          last_reminded: previous ? previous.last_reminded : 0,
          updated_at: updatedAt,
        });
      }
      if (sql.includes("UPDATE users")) {
        const [lastReminded, updatedAt, id] = args;
        const previous = users.get(id);
        if (previous) {
          users.set(id, { ...previous, last_reminded: lastReminded, updated_at: updatedAt });
        }
      }
      if (sql.includes("INSERT INTO run_stats")) {
        const [day, provider, ok, ms] = args;
        const id = `${day}\u0000${provider}`;
        const previous = stats.get(id) || { ok: 0, total: 0, ms_sum: 0 };
        stats.set(id, {
          ok: previous.ok + Number(ok),
          total: previous.total + 1,
          ms_sum: previous.ms_sum + Number(ms),
        });
      }
      if (sql.includes("INSERT INTO provider_state")) {
        const [provider, lastOk, lastMs, kind, updatedAt] = args;
        const previous = providerState.get(provider);
        providerState.set(provider, {
          provider,
          last_ok:
            lastOk === null || lastOk === undefined
              ? previous
                ? previous.last_ok
                : null
              : Number(lastOk),
          last_ms:
            lastMs === null || lastMs === undefined
              ? previous
                ? previous.last_ms
                : null
              : Number(lastMs),
          last_kind: String(kind),
          updated_at: Number(updatedAt),
        });
      }
      if (sql.includes("INSERT INTO meta")) {
        const [key, value] = args;
        meta.set(key, String(value));
      }
      if (sql.includes("DELETE FROM run_hits")) {
        const cutoff = Number(args[0]);
        for (const [id, hit] of hits) {
          if (hit.start < cutoff) hits.delete(id);
        }
      }
      return { success: true };
    },
    async all() {
      if (sql.includes("FROM users") && sql.includes("JOIN progress")) {
        const results = [];
        for (const [id, user] of users) {
          if (!user.enabled) continue;
          const progress = rows.get(id);
          if (!progress) continue;
          results.push({ user_id: id, last_reminded: user.last_reminded, data: progress.data });
        }
        return { results, success: true };
      }
      if (sql.includes("FROM provider_state")) {
        return { results: [...providerState.values()], success: true };
      }
      if (sql.includes("FROM run_stats")) {
        const day = String(args[0]);
        const results = [];
        for (const [id, row] of stats) {
          const [rowDay, provider] = id.split("\u0000");
          if (rowDay !== day) continue;
          results.push({ provider, ok: row.ok, total: row.total, ms_sum: row.ms_sum });
        }
        return { results, success: true };
      }
      return { results: [], success: true };
    },
  });

  return {
    rows,
    users,
    backlog,
    hits,
    stats,
    providerState,
    meta,
    prepare(sql) {
      const build = (args) => statement(sql, args);
      return {
        ...build([]),
        bind(...args) {
          return build(args);
        },
      };
    },
  };
};

const env = (overrides = {}) => ({ DB: createDb(), BOT_TOKEN, ...overrides });

/* Фиксированное время Cron для старых тестов: 12:00 UTC — не час heartbeat,
   поэтому scheduled не шлёт лишних сообщений в зависимости от времени прогона. */
const SCHEDULED_NOON = Date.UTC(2026, 0, 15, 12, 0, 0);
const scheduledAt = (at) => ({ scheduledTime: at });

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

const postRemind = async (envValue, payload, options = {}) =>
  call(envValue, "/api/remind", { body: JSON.stringify(payload), ...options });

/* ---------- Мок Bot API ---------- */

const withTelegramFetch = async (calls, fn, { ok = true, failFor = null } = {}) => {
  const original = globalThis.fetch;

  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url: String(url), body, options });
    if (failFor && failFor(body)) throw new Error("telegram-unreachable");
    return new Response(JSON.stringify({ ok }), { status: ok ? 200 : 400 });
  };

  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
};

const seedProgress = async (envValue, { userId = USER_ID, due = 0 } = {}) => {
  const initData = await signInitData({ userId });
  const now = Date.now();
  const srs = {};

  for (let index = 0; index < due; index += 1) {
    srs[`computer:${index}`] = { streak: 1, due: now - 1000 * (index + 1), seen: 1 };
  }
  srs["computer:future"] = { streak: 1, due: now + 60 * 60 * 1000, seen: 1 };

  await post(envValue, {
    initData,
    mode: "save",
    progress: {
      progress: { topics: {}, attempts: 1, correct: 1 },
      srs,
      practice: {},
    },
  });

  return initData;
};

const enableReminders = async (envValue, initData) => {
  const response = await postRemind(envValue, { initData, mode: "set", enabled: true });
  assert(response.status === 200, `set: статус ${response.status}`);
};


/* ---------- Админка: вход по паролю и бэклог ---------- */

const sha256Hex = async (value) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

const ADMIN_PASSWORD = "test-admin-password";
const adminEnv = async (extra = {}) => ({
  DB: createDb(),
  BOT_TOKEN,
  GITHUB_TOKEN: "test-github-token",
  ADMIN_PASSWORD_HASH: await sha256Hex(ADMIN_PASSWORD),
  ADMIN_SESSION_SECRET: "test-session-secret",
  ...extra,
});

const postAdmin = (envValue, path, payload, token) =>
  worker.fetch(
    new Request(`https://java-quiz-sync.test${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(payload),
    }),
    envValue
  );

const loginAdmin = async (envValue, password = ADMIN_PASSWORD) => {
  const response = await postAdmin(envValue, "/api/admin/login", { password });
  const data = await response.json();
  return { response, data };
};


/* ---------- Мок GitHub API ---------- */

const withGithubFetch = async (fn) => {
  const original = globalThis.fetch;
  const calls = [];

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    const method = options.method || "GET";
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url: target, method, body });

    if (target.includes("api.telegram.org")) {
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }

    if (target.includes("api.github.com/graphql")) {
      return new Response(
        JSON.stringify({ data: { deleteIssue: { clientMutationId: null } } }),
        { status: 200 }
      );
    }

    if (target.includes("/labels")) {
      if (method === "POST") {
        return new Response(JSON.stringify({ name: body.name, color: body.color }), { status: 201 });
      }
      return new Response(
        JSON.stringify([
          { name: "bug", color: "d73a4a", description: "Something isn't working" },
          { name: "in-progress", color: "fbca04", description: "В работе" },
        ]),
        { status: 200 }
      );
    }

    if (target.includes("/issues") && target.includes("/comments") && method === "POST") {
      return new Response(
        JSON.stringify({
          user: { login: "tester" },
          body: body.body,
          created_at: "2026-12-03T12:00:00Z",
          html_url: "https://github.com/ward93-ux/java-quiz/issues/1#issuecomment-1",
        }),
        { status: 201 }
      );
    }

    if (target.includes("/issues")) {
      if (method === "POST") {
        return new Response(
          JSON.stringify({
            number: 4,
            title: body.title,
            state: "open",
            labels: (body.labels || []).map((name) => ({ name })),
            updated_at: "2026-12-03T00:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/issues/4",
            body: body.body || "",
          }),
          { status: 201 }
        );
      }
      if (method === "PATCH") {
        return new Response(
          JSON.stringify({
            number: 1,
            title: "Issue",
            state: body.state || "open",
            labels: (body.labels || [{ name: "bug" }]).map((item) =>
              typeof item === "string" ? { name: item } : item
            ),
            updated_at: "2026-12-03T01:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/issues/1",
            body: "",
          }),
          { status: 200 }
        );
      }
      const single = target.match(/\/issues\/(\d+)(?:\?|$)/);
      if (single) {
        return new Response(
          JSON.stringify({
            number: Number(single[1]),
            title: "Баг",
            state: "open",
            labels: [{ name: "archive" }],
            updated_at: "2026-12-03T00:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/issues/1",
            body: "текст",
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify([
          {
            number: 1,
            title: "Баг",
            state: "open",
            labels: [{ name: "bug" }],
            updated_at: "2026-12-03T00:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/issues/1",
            body: "текст",
          },
          {
            number: 2,
            title: "PR",
            state: "open",
            labels: [],
            pull_request: { url: "https://api.github.com/repos/x/y/pulls/2" },
            updated_at: "2026-12-03T00:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/pull/2",
            body: "",
          },
          {
            number: 3,
            title: "Закрытая",
            state: "closed",
            labels: [],
            updated_at: "2026-12-02T00:00:00Z",
            html_url: "https://github.com/ward93-ux/java-quiz/issues/3",
            body: "",
          },
        ]),
        { status: 200 }
      );
    }

    throw new Error(`unexpected ${target}`);
  };

  try {
    await fn({ calls });
  } finally {
    globalThis.fetch = original;
  }
};

/* ---------- Тесты ---------- */

await test("health отвечает ok/db/auth", async () => {
  const response = await call(env(), "/api/health", { method: "GET" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.ok === true && data.db === true && data.auth === true, JSON.stringify(data));
  assert(data.build === "dev", `build: ${data.build}`);
});

await test("health отдаёт build из env", async () => {
  const response = await call(env({ BUILD: "abc1234" }), "/api/health", { method: "GET" });
  const data = await response.json();
  assert(data.build === "abc1234", `build: ${data.build}`);
});

await test("health проверяет D1 запросом SELECT 1", async () => {
  const queries = [];
  const db = {
    prepare(sql) {
      queries.push(sql);
      return { first: async () => ({ "1": 1 }) };
    },
  };
  const response = await call(env({ DB: db }), "/api/health", { method: "GET" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.ok === true && data.db === true, JSON.stringify(data));
  assert(queries.length === 1 && queries[0] === "SELECT 1", `запросы: ${queries.join("; ")}`);
});

await test("health при мёртвой D1 — 503 и no-store", async () => {
  const db = {
    prepare() {
      throw new Error("d1 down");
    },
  };
  const response = await call(env({ DB: db }), "/api/health", { method: "GET" });
  const data = await response.json();
  assert(response.status === 503, `статус ${response.status}`);
  assert(data.ok === false && data.db === false, JSON.stringify(data));
  assert(data.error === "db-unavailable", `error: ${data.error}`);
  assert(response.headers.get("Cache-Control") === "no-store", "нет no-store");
});

await test("sync-лог: build, origin, возраст initData, mode и статус", async () => {
  const envValue = env({ BUILD: "abc1234" });
  const lines = [];
  const original = console.log;
  console.log = (line) => {
    const text = String(line);
    if (!text.includes('"event":"sync"')) return;
    lines.push(JSON.parse(text));
  };
  try {
    const response = await postRemind(
      envValue,
      { initData: await signInitData(), mode: "get" },
      { origin: "https://javatime.ru" }
    );
    assert(response.status === 200, `статус ${response.status}`);
  } finally {
    console.log = original;
  }
  assert(lines.length === 1, `sync-логов: ${lines.length}`);
  const log = lines[0];
  assert(log.build === "abc1234", `build: ${log.build}`);
  assert(log.origin === "https://javatime.ru", `origin: ${log.origin}`);
  assert(log.mode === "get" && log.status === 200, JSON.stringify(log));
  assert(log.initAgeDays === 0, `initAgeDays: ${log.initAgeDays}`);
});

await test("CORS: разрешённый origin", async () => {
  const response = await call(env(), "/api/health", {
    method: "GET",
    origin: "https://javatime.ru",
  });
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://javatime.ru",
    "нет заголовка CORS"
  );
});

await test("OPTIONS разрешённого Origin — 204 и ACAO", async () => {
  const response = await call(env(), "/api/progress", {
    method: "OPTIONS",
    origin: "https://javatime.ru",
  });
  assert(response.status === 204, `статус ${response.status}`);
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://javatime.ru",
    "нет ACAO"
  );
  assert(response.headers.get("Access-Control-Max-Age") === "600", "нет Max-Age");
  assert(
    response.headers.get("Access-Control-Expose-Headers") === "X-Request-Id",
    "нет Expose-Headers"
  );
});

await test("OPTIONS чужого Origin — 403 без ACAO", async () => {
  const response = await call(env(), "/api/progress", {
    method: "OPTIONS",
    origin: "https://evil.example",
  });
  assert(response.status === 403, `статус ${response.status}`);
  assert(!response.headers.get("Access-Control-Allow-Origin"), "ACAO не должен ставиться");
});

await test("OPTIONS без Origin — 403 без ACAO (строгий CORS)", async () => {
  const response = await call(env(), "/api/remind", { method: "OPTIONS" });
  assert(response.status === 403, `статус ${response.status}`);
  assert(!response.headers.get("Access-Control-Allow-Origin"), "ACAO не должен ставиться");
});

await test("POST /api/remind с чужим Origin — 403 без ACAO", async () => {
  const response = await postRemind(
    env(),
    { initData: await signInitData(), mode: "get" },
    { origin: "https://evil.example" }
  );
  assert(response.status === 403, `статус ${response.status}`);
  assert(!response.headers.get("Access-Control-Allow-Origin"), "ACAO не должен ставиться");
});

await test("API-ответы отдают Cache-Control: no-store", async () => {
  const health = await call(env(), "/api/health", { method: "GET" });
  assert(health.headers.get("Cache-Control") === "no-store", "health без no-store");
  const progress = await post(env(), { mode: "load" });
  assert(progress.headers.get("Cache-Control") === "no-store", "progress без no-store");
  const remind = await postRemind(env(), { mode: "get" });
  assert(remind.headers.get("Cache-Control") === "no-store", "remind без no-store");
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

await test("save: сжатый снимок (gz) распаковывается и сохраняется", async () => {
  const envValue = env();
  const initData = await signInitData();
  const progress = {
    progress: { topics: { computer: { best: 90, attempts: 3 } }, attempts: 3, correct: 2 },
    srs: { "computer:1": { streak: 2, due: 2000, seen: 2 } },
    practice: {},
    updatedAt: 123,
  };
  const gz = gzipSync(Buffer.from(JSON.stringify(progress), "utf8")).toString("base64");

  const saved = await post(envValue, { initData, mode: "save", gz });
  assert(saved.status === 200, `save gz: статус ${saved.status}`);

  const loaded = await post(envValue, { initData, mode: "load" });
  const data = await loaded.json();
  assert(
    JSON.stringify(data.progress) === JSON.stringify(progress),
    "сжатый снимок сохранился иначе"
  );
});

await test("save с битым gz — 400 и без записи", async () => {
  const envValue = env();
  const initData = await signInitData();
  const response = await post(envValue, { initData, mode: "save", gz: "не-base64!!" });
  assert(response.status === 400, `статус ${response.status}`);
  assert(!envValue.DB.rows.has(USER_ID), "битый gz всё равно записался");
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

/* ---------- /api/remind ---------- */

await test("remind без initData — 401", async () => {
  const response = await postRemind(env(), { mode: "get" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("remind get нового пользователя — enabled false, due 0", async () => {
  const response = await postRemind(env(), { initData: await signInitData(), mode: "get" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.ok === true, JSON.stringify(data));
  assert(data.enabled === false, `enabled: ${data.enabled}`);
  assert(data.due === 0, `due: ${data.due}`);
});

await test("remind get считает просроченные вопросы", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 2 });
  const response = await postRemind(envValue, { initData, mode: "get" });
  const data = await response.json();
  assert(response.status === 200, `статус ${response.status}`);
  assert(data.due === 2, `due: ${data.due}`);
  assert(data.enabled === false, "напоминания не должны быть включены по умолчанию");
});

await test("remind set true сохраняет enabled", async () => {
  const envValue = env();
  const initData = await signInitData();

  const set = await postRemind(envValue, { initData, mode: "set", enabled: true });
  const setData = await set.json();
  assert(set.status === 200, `статус ${set.status}`);
  assert(setData.ok === true && setData.enabled === true, JSON.stringify(setData));
  assert(envValue.DB.users.get(USER_ID).enabled === 1, "в D1 не сохранилось enabled=1");

  const get = await postRemind(envValue, { initData, mode: "get" });
  const data = await get.json();
  assert(data.enabled === true, `повторный get: ${JSON.stringify(data)}`);
});

await test("remind set false выключает напоминания", async () => {
  const envValue = env();
  const initData = await signInitData();

  await postRemind(envValue, { initData, mode: "set", enabled: true });
  const set = await postRemind(envValue, { initData, mode: "set", enabled: false });
  const setData = await set.json();
  assert(setData.enabled === false, JSON.stringify(setData));

  const get = await postRemind(envValue, { initData, mode: "get" });
  assert((await get.json()).enabled === false, "get после выключения вернул true");
});

await test("remind неизвестный mode — 400", async () => {
  const response = await postRemind(env(), { initData: await signInitData(), mode: "sync" });
  assert(response.status === 400, `статус ${response.status}`);
});

await test("remind set без enabled — 400", async () => {
  const response = await postRemind(env(), { initData: await signInitData(), mode: "set" });
  assert(response.status === 400, `статус ${response.status}`);
});

await test("remind слишком большое тело — 413", async () => {
  const big = JSON.stringify({ mode: "get", initData: "x".repeat(70 * 1024) });
  const response = await call(env(), "/api/remind", { body: big });
  assert(response.status === 413, `статус ${response.status}`);
});

await test("GET на /api/remind — 405", async () => {
  const response = await call(env(), "/api/remind", { method: "GET" });
  assert(response.status === 405, `статус ${response.status}`);
});

await test("remind отдаёт CORS-заголовок", async () => {
  const response = await postRemind(
    env(),
    { initData: await signInitData(), mode: "get" },
    { origin: "https://javatime.ru" }
  );
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://javatime.ru",
    "нет заголовка CORS"
  );
});

/* ---------- scheduled ---------- */

await test("telegram/notify: без ключа 401, с ключом шлёт текст владельцу", async () => {
  const envValue = env({ NOTIFY_KEY: "test-key", OWNER_ID: String(USER_ID) });
  const make = (headers = {}) =>
    new Request("https://example.com/api/telegram/notify", {
      method: "POST",
      headers,
      body: JSON.stringify({ text: "Волна 2d готова" }),
    });

  const denied = await worker.fetch(make(), envValue);
  assert(denied.status === 401, `без ключа: ${denied.status}`);

  const calls = [];
  let okRes;
  await withTelegramFetch(calls, async () => {
    okRes = await worker.fetch(make({ "X-Notify-Key": "test-key" }), envValue);
  });

  const data = await okRes.json();
  assert(data.ok === true, "нет ok в ответе");
  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
  assert(calls[0].url.endsWith("/sendMessage"), calls[0].url);
  assert(calls[0].body.chat_id === USER_ID, `chat_id: ${calls[0].body.chat_id}`);
  assert(calls[0].body.text === "Волна 2d готова", calls[0].body.text);
});

await test("scheduled шлёт сообщение и обновляет last_reminded", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 2 });
  await enableReminders(envValue, initData);

  const calls = [];
  await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}));

  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
  const [sent] = calls;
  assert(sent.url === `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, sent.url);
  assert(sent.body.chat_id === USER_ID, `chat_id: ${sent.body.chat_id}`);
  assert(
    sent.body.reply_markup.inline_keyboard[0][0].web_app.url.includes("?start=review"),
    "нет кнопки Mini App в напоминании"
  );
  assert(
    sent.body.text === "Пора повторить: 2 вопроса по Java.",
    sent.body.text
  );
  assert(sent.body.disable_web_page_preview === true, "нет disable_web_page_preview");
  assert(envValue.DB.users.get(USER_ID).last_reminded > 0, "last_reminded не обновился");
});

await test("scheduled склоняет число вопросов", async () => {
  const cases = [
    [1, "вопрос"],
    [3, "вопроса"],
    [5, "вопросов"],
  ];

  for (const [due, word] of cases) {
    const envValue = env();
    const initData = await seedProgress(envValue, { due });
    await enableReminders(envValue, initData);

    const calls = [];
    await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}));
    assert(calls.length === 1, `due=${due}: вызовов ${calls.length}`);
    assert(
      calls[0].body.text.startsWith(`Пора повторить: ${due} ${word} по Java.`),
      `due=${due}: ${calls[0].body.text}`
    );
  }
});

await test("scheduled не повторяет напоминание в течение 20 часов", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 1 });
  await enableReminders(envValue, initData);

  const calls = [];
  await withTelegramFetch(calls, async () => {
    await worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {});
    await worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {});
  });

  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
});

await test("scheduled молчит, когда нет просроченных вопросов", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 0 });
  await enableReminders(envValue, initData);

  const calls = [];
  await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}));
  assert(calls.length === 0, `вызовов Bot API: ${calls.length}`);
});

await test("scheduled не шлёт выключившим напоминания", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 2 });
  await postRemind(envValue, { initData, mode: "set", enabled: false });

  const calls = [];
  await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}));
  assert(calls.length === 0, `вызовов Bot API: ${calls.length}`);
});

await test("scheduled не обновляет last_reminded при отказе Telegram", async () => {
  const envValue = env();
  const initData = await seedProgress(envValue, { due: 2 });
  await enableReminders(envValue, initData);

  const calls = [];
  await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}), { ok: false });

  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
  assert(envValue.DB.users.get(USER_ID).last_reminded === 0, "last_reminded обновился при ok:false");
});

await test("сбой одного пользователя не мешает остальным", async () => {
  const envValue = env();
  const first = await seedProgress(envValue, { userId: 111, due: 1 });
  const second = await seedProgress(envValue, { userId: 222, due: 1 });
  await enableReminders(envValue, first);
  await enableReminders(envValue, second);

  const calls = [];
  await withTelegramFetch(calls, () => worker.scheduled(scheduledAt(SCHEDULED_NOON), envValue, {}), {
    failFor: (body) => body.chat_id === 111,
  });

  assert(calls.length === 2, `вызовов Bot API: ${calls.length}`);
  assert(envValue.DB.users.get(111).last_reminded === 0, "сбойному обновили last_reminded");
  assert(envValue.DB.users.get(222).last_reminded > 0, "второй пользователь не получил напоминание");
});

await test("scheduled без BOT_TOKEN или DB не падает", async () => {
  await worker.scheduled({}, {}, {});
  await worker.scheduled({}, { DB: createDb() }, {});
  await worker.scheduled({}, { BOT_TOKEN }, {});
  await worker.scheduled({}, { DB: createDb(), BOT_TOKEN: "" }, {});
  await worker.scheduled({}, undefined, {});
});

await test("CORS: ALLOWED_ORIGINS из env разрешает свой домен", async () => {
  const envValue = createDb();
  envValue.ALLOWED_ORIGINS = "https://staging.example, https://prod.example";
  const request = new Request("https://java-quiz-sync.test/api/health", {
    method: "GET",
    headers: { Origin: "https://staging.example" },
  });
  const response = await worker.fetch(request, envValue);
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://staging.example",
    "staging origin не разрешён"
  );
});

await test("CORS: чужой origin на /api/run — 403", async () => {
  const envValue = env({ ALLOWED_ORIGINS: "https://a.test, https://b.test" });
  const request = new Request("https://java-quiz-sync.test/api/run", {
    method: "POST",
    headers: { Origin: "https://evil.test", "Content-Type": "application/json" },
    body: JSON.stringify({ source: "class Main {}" }),
  });
  const response = await worker.fetch(request, envValue);
  assert(response.status === 403, `статус ${response.status}`);
});

await test("CORS: разрешённый origin из env возвращается как есть", async () => {
  const envValue = createDb();
  envValue.ALLOWED_ORIGINS = "https://a.test, https://b.test";
  const request = new Request("https://java-quiz-sync.test/api/health", {
    method: "GET",
    headers: { Origin: "https://b.test" },
  });
  const response = await worker.fetch(request, envValue);
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://b.test",
    "origin не вернулся"
  );
});


await test("admin: без секретов конфигурации — 503", async () => {
  const envValue = { ...(await adminEnv()), ADMIN_PASSWORD_HASH: "" };
  const { response } = await loginAdmin(envValue);
  assert(response.status === 503, `статус ${response.status}`);
});

await test("admin: неверный пароль — 401", async () => {
  const envValue = await adminEnv();
  const { response } = await loginAdmin(envValue, "wrong-password");
  assert(response.status === 401, `статус ${response.status}`);
});

await test("admin: верный пароль выдаёт токен", async () => {
  const envValue = await adminEnv();
  const { response, data } = await loginAdmin(envValue);
  assert(response.status === 200, `статус ${response.status}`);
  assert(typeof data.token === "string" && data.token.includes("."), "токен не выдан");
});

await test("backlog: без токена — 401", async () => {
  const envValue = await adminEnv();
  const response = await postAdmin(envValue, "/api/backlog", { action: "list" });
  assert(response.status === 401, `статус ${response.status}`);
});

await test("backlog: подделанный токен — 401", async () => {
  const envValue = await adminEnv();
  const response = await postAdmin(envValue, "/api/backlog", { action: "list" }, "bad.token");
  assert(response.status === 401, `статус ${response.status}`);
});

await test("backlog: sync наполняет кэш, list читает его", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  const empty = await postAdmin(envValue, "/api/backlog", { action: "list" }, data.token);
  const emptyPayload = await empty.json();
  assert(emptyPayload.issues.length === 0 && emptyPayload.syncing === true, "пустой кэш не отдал syncing");
  await withGithubFetch(async () => {
    const response = await postAdmin(envValue, "/api/backlog", { action: "sync" }, data.token);
    const payload = await response.json();
    assert(response.status === 200, `статус ${response.status}`);
    assert(payload.issues.length === 2, `issues: ${payload.issues.length}`);
    assert(payload.labels.some((label) => label.name === "in-progress"), "нет labels");
    assert(payload.issues.every((issue) => issue.body === undefined), "тело задачи попало в список");
    assert(payload.issues.every((issue) => typeof issue.preview === "string"), "нет превью");
  });
});

await test("backlog: list после sync читает D1 без GitHub", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);

  await withGithubFetch(async () => {
    const first = await postAdmin(envValue, "/api/backlog", { action: "sync" }, data.token);
    assert(first.status === 200, `первый статус ${first.status}`);
  });

  const second = await postAdmin(envValue, "/api/backlog", { action: "list" }, data.token);
  const payload = await second.json();
  assert(second.status === 200, `второй статус ${second.status}`);
  assert(payload.issues.length === 2, `issues: ${payload.issues.length}`);
  assert(envValue.DB.backlog.size === 1, "кэш не записан");
});

await test("backlog: delete удаляет только из архива", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  await withGithubFetch(async ({ calls }) => {
    const response = await postAdmin(envValue, "/api/backlog", { action: "delete", number: 1 }, data.token);
    assert(response.status === 200, `статус ${response.status}`);
    assert(calls.some((item) => item.url.includes("graphql")), "GraphQL не вызван");
  });
});

await test("backlog: comment создаёт комментарий", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  await withGithubFetch(async () => {
    const response = await postAdmin(
      envValue,
      "/api/backlog",
      { action: "comment", number: 1, body: "Как это работает?" },
      data.token
    );
    const payload = await response.json();
    assert(response.status === 200, `статус ${response.status}`);
    assert(payload.comment.author === "tester", "автор не передан");
    assert(payload.comment.body === "Как это работает?", "текст не передан");
  });
});

await test("backlog: вопрос шлёт уведомление в Telegram", async () => {
  const envValue = await adminEnv({ OWNER_ID: "777" });
  const { data } = await loginAdmin(envValue);

  await withGithubFetch(async ({ calls }) => {
    const response = await postAdmin(
      envValue,
      "/api/backlog",
      { action: "comment", number: 1, body: "Почему тут static?", notify: true },
      data.token
    );
    const payload = await response.json();
    assert(response.status === 200, `статус ${response.status}`);
    assert(payload.notified === true, `notified: ${payload.notified} (${payload.notifyReason})`);

    const sent = calls.find(
      (call) => call.url.includes("api.telegram.org") && call.url.endsWith("/sendMessage")
    );
    assert(sent, "уведомление не отправлено");
        assert(sent.body.chat_id === 777, `chat_id: ${sent.body.chat_id}`);
    assert(sent.body.text.includes("#1"), "нет номера задачи");
    assert(sent.body.text.includes("Баг"), "нет заголовка");
    assert(sent.body.text.includes("Почему тут static?"), "нет текста вопроса");
    assert(sent.body.text.includes("/admin/"), "нет ссылки на доску");
  });
});

await test("backlog: ответ агента тоже уведомляет владельца", async () => {
  const envValue = await adminEnv({ OWNER_ID: "777" });
  const { data } = await loginAdmin(envValue);

  await withGithubFetch(async ({ calls }) => {
    const response = await postAdmin(
      envValue,
      "/api/backlog",
      { action: "comment", number: 1, body: "Это ответ по задаче", answer: true },
      data.token
    );
    const payload = await response.json();
    assert(payload.notified === true, `notified: ${payload.notified}`);

    const sent = calls.find(
      (call) => call.url.includes("api.telegram.org") && call.url.endsWith("/sendMessage")
    );
    assert(sent, "уведомление не отправлено");
    assert(sent.body.text.startsWith("Ответ по задаче #1"), sent.body.text.slice(0, 80));
  });
});

await test("backlog: update меняет метки и состояние", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  await withGithubFetch(async ({ calls }) => {
    const response = await postAdmin(
      envValue,
      "/api/backlog",
      { action: "update", number: 1, labels: ["status:analysis"], state: "closed" },
      data.token
    );
    assert(response.status === 200, `статус ${response.status}`);
    const patched = calls.find((item) => item.method === "PATCH" && item.url.includes("/issues/1"));
    assert(patched, "PATCH не отправлен");
    assert(patched.body.state === "closed", "состояние не передано");
    assert(patched.body.labels[0] === "status:analysis", "метки не переданы");
  });
});

await test("backlog: issue отдаёт полное описание", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  await withGithubFetch(async () => {
    const response = await postAdmin(envValue, "/api/backlog", { action: "issue", number: 1 }, data.token);
    const payload = await response.json();
    assert(response.status === 200, `статус ${response.status}`);
    assert(payload.issue.body === "текст", `body: ${payload.issue.body}`);
  });
});

await test("backlog: с токеном создаёт issue", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  await withGithubFetch(async ({ calls }) => {
    const response = await postAdmin(
      envValue,
      "/api/backlog",
      { action: "create", title: "Админская задача", body: "текст", labels: ["tech-debt"] },
      data.token
    );
    assert(response.status === 200, `статус ${response.status}`);
    const posted = calls.find((item) => item.method === "POST" && item.url.endsWith("/issues"));
    assert(posted && posted.body.title === "Админская задача", "неверный body");
  });
});


await test("save: старый снимок после сброса — 409 и без записи", async () => {
  const envValue = await adminEnv();
  const initData = await signInitData();
  const fresh = {
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    resetAt: 5000,
    updatedAt: 6000,
  };
  await post(envValue, { initData, mode: "save", progress: fresh });

  const stale = { ...fresh, resetAt: 0, updatedAt: 4000 };
  const response = await post(envValue, { initData, mode: "save", progress: stale });
  assert(response.status === 409, `статус ${response.status}`);

  const loaded = await post(envValue, { initData, mode: "load" });
  const payload = await loaded.json();
  assert(payload.progress.resetAt === 5000, "сброс перезаписан старым снимком");
});

await test("save: офлайн-снимок после сброса отклоняется независимо от updatedAt", async () => {
  const envValue = await adminEnv();
  const initData = await signInitData();
  const fresh = {
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    resetAt: 5000,
    updatedAt: 6000,
  };
  await post(envValue, { initData, mode: "save", progress: fresh });

  const staleAfterReset = {
    ...fresh,
    progress: { topics: {}, attempts: 1, correct: 1 },
    resetAt: 0,
    updatedAt: 7000,
  };
  const response = await post(envValue, { initData, mode: "save", progress: staleAfterReset });
  assert(response.status === 409, `статус ${response.status}`);
});

await test("save: изменения после сброса с тем же поколением принимаются", async () => {
  const envValue = await adminEnv();
  const initData = await signInitData();
  const fresh = {
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    resetAt: 5000,
    updatedAt: 6000,
  };
  await post(envValue, { initData, mode: "save", progress: fresh });

  const newer = {
    ...fresh,
    progress: { topics: {}, attempts: 1, correct: 1 },
    updatedAt: 7000,
  };
  const response = await post(envValue, { initData, mode: "save", progress: newer });
  assert(response.status === 200, `статус ${response.status}`);
});

await test("save: новый сброс важнее старого", async () => {
  const envValue = await adminEnv();
  const initData = await signInitData();
  const fresh = {
    progress: { topics: {}, attempts: 0, correct: 0 },
    srs: {},
    practice: {},
    resetAt: 5000,
    updatedAt: 6000,
  };
  await post(envValue, { initData, mode: "save", progress: fresh });

  const newerReset = { ...fresh, resetAt: 9000, updatedAt: 9000 };
  const response = await post(envValue, { initData, mode: "save", progress: newerReset });
  assert(response.status === 200, `статус ${response.status}`);
});


await test("telegram: /start присылает приветствие с кнопкой Mini App", async () => {
  const envValue = await adminEnv();
  const calls = [];
  const secret = await sha256Hex("telegram:test-session-secret");

  await withTelegramFetch(calls, async () => {
    const response = await worker.fetch(
      new Request("https://java-quiz-sync.test/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": secret,
        },
        body: JSON.stringify({ message: { chat: { id: USER_ID }, text: "/start" } }),
      }),
      envValue
    );
    assert(response.status === 200, `статус ${response.status}`);
  });

  assert(calls.length === 2, `вызовов: ${calls.length}`);
  const [text, photo] = calls;
  assert(text.url.endsWith("/sendMessage"), "сначала должен быть текст");
  assert(text.body.text.includes("Время Java"), "нет приветствия");
  assert(photo.url.endsWith("/sendPhoto"), "потом фото");
  assert(photo.body.photo.includes("/docs/welcome.png"), `фото: ${photo.body.photo}`);
  assert(photo.body.disable_notification === true, "фото не тихое");
  const keyboard = photo.body.reply_markup.inline_keyboard;
  assert(keyboard.length === 2, `строк клавиатуры: ${keyboard.length}`);
  assert(keyboard[0].length === 1 && keyboard[0][0].url === "https://t.me/java_ur_bot/javatime?mode=fullscreen", `url: ${keyboard[0][0].url}`);
  assert(keyboard[1].length === 1 && keyboard[1][0].callback_data === "remind:on", "нет кнопки включения уведомлений");
});

await test("telegram: remind:on включает уведомления", async () => {
  const envValue = await adminEnv();
  const calls = [];
  const secret = await sha256Hex("telegram:test-session-secret");

  await withTelegramFetch(calls, async () => {
    const response = await worker.fetch(
      new Request("https://java-quiz-sync.test/api/telegram/webhook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Telegram-Bot-Api-Secret-Token": secret,
        },
        body: JSON.stringify({
          callback_query: { id: "cb-1", data: "remind:on", from: { id: USER_ID } },
        }),
      }),
      envValue
    );
    assert(response.status === 200, `статус ${response.status}`);
  });

  const answer = calls.find((call) => call.url.endsWith("/answerCallbackQuery"));
  assert(answer, "нет answerCallbackQuery");
  assert(answer.body.text === "Уведомления включены", `текст: ${answer.body.text}`);
  assert(envValue.DB.users.get(USER_ID).enabled === 1, "enabled не включён");
});

await test("telegram: webhook без секрета — 401", async () => {
  const envValue = await adminEnv();
  const calls = [];
  await withTelegramFetch(calls, async () => {
    const response = await worker.fetch(
      new Request("https://java-quiz-sync.test/api/telegram/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: { chat: { id: USER_ID }, text: "/start" } }),
      }),
      envValue
    );
    assert(response.status === 401, `статус ${response.status}`);
  });
  assert(calls.length === 0, "не должно быть вызовов Telegram");
});

await test("telegram: send-file отправляет документ владельцу", async () => {
  const envValue = await adminEnv({ OWNER_ID: "777" });
  const { data } = await loginAdmin(envValue);
  const calls = [];

  await withTelegramFetch(calls, async () => {
    const response = await postAdmin(
      envValue,
      "/api/telegram/send-file",
      { url: "https://javatime.ru/docs/bot-avatar.png" },
      data.token
    );
    assert(response.status === 200, `статус ${response.status}`);
  });

  const sent = calls.find((call) => call.url.endsWith("/sendDocument"));
  assert(sent, "sendDocument не вызван");
  assert(sent.body.chat_id === 777, `chat_id: ${sent.body.chat_id}`);
  assert(sent.body.document.includes("bot-avatar.png"), sent.body.document);
});

await test("telegram: setup настраивает webhook и меню", async () => {
  const envValue = await adminEnv();
  const { data } = await loginAdmin(envValue);
  const calls = [];

  await withTelegramFetch(calls, async () => {
    const response = await postAdmin(envValue, "/api/telegram/setup", {}, data.token);
    const payload = await response.json();
    assert(response.status === 200, `статус ${response.status}`);
    assert(payload.results.setWebhook === "ok", JSON.stringify(payload.results));
  });

  const methods = calls.map((call) => call.url.split("/").pop());
  for (const method of ["setWebhook", "setChatMenuButton", "setMyCommands"]) {
    assert(methods.includes(method), `нет ${method}`);
  }
});


/* ---------- PUT /api/run: прокси запуска кода ---------- */

const withRunFetch = async (handlers) => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    calls.push({ target, body: options.body ? String(options.body) : "" });
    for (const [match, respond] of handlers) {
      if (target.includes(match)) return respond(target, options);
    }
    throw new Error("unexpected " + target);
  };
  try {
    return calls;
  } finally {
    globalThis.fetch = original;
  }
};

const runRequest = (source, { contentType = "application/json", origin, ip } = {}) => {
  const headers = {};
  if (contentType) headers["Content-Type"] = contentType;
  if (origin) headers.Origin = origin;
  if (ip) headers["CF-Connecting-IP"] = ip;
  return new Request("https://example.com/api/run", {
    method: "POST",
    headers,
    body: JSON.stringify({ source }),
  });
};

/* Wandbox отвечает успехом, Paiza сразу падает: второй провайдер не должен
   оставить висящих запросов после восстановления globalThis.fetch. */
const withRunProviderFetch = async (fn) => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    const target = String(url);
    calls.push(target);
    if (target.includes("wandbox")) {
      return new Response(JSON.stringify({ program_output: "ok\n" }), { status: 200 });
    }
    throw new Error("down");
  };
  try {
    return await fn(calls);
  } finally {
    globalThis.fetch = original;
  }
};

await test("/api/run: чужой Origin — 403 без вызова провайдеров", async () => {
  const envValue = env({ ALLOWED_ORIGINS: "https://allowed.test" });
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await worker.fetch(
      runRequest("class Main {}", { origin: "https://evil.test", ip: "203.0.113.10" }),
      envValue
    );
    assert(response.status === 403, `статус ${response.status}`);
    assert(calls === 0, `провайдеры вызваны: ${calls}`);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: разрешённый Origin — 200", async () => {
  const envValue = env({ ALLOWED_ORIGINS: "https://allowed.test" });
  await withRunProviderFetch(async () => {
    const response = await worker.fetch(
      runRequest("class Main {}", { origin: "https://allowed.test", ip: "203.0.113.11" }),
      envValue
    );
    assert(response.status === 200, `статус ${response.status}`);
  });
});

await test("/api/run: text/plain — 415 без вызова провайдеров", async () => {
  const envValue = env();
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await worker.fetch(
      runRequest("class Main {}", { contentType: "text/plain", ip: "203.0.113.12" }),
      envValue
    );
    assert(response.status === 415, `статус ${response.status}`);
    assert(calls === 0, `провайдеры вызваны: ${calls}`);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: 21-й запрос за минуту — 429 и Retry-After", async () => {
  const envValue = env();
  await withRunProviderFetch(async (calls) => {
    for (let index = 0; index < 20; index += 1) {
      const response = await worker.fetch(
        runRequest("class Main {}", { ip: "198.51.100.7" }),
        envValue
      );
      assert(response.status === 200, `запрос ${index + 1}: ${response.status}`);
    }

    const limited = await worker.fetch(
      runRequest("class Main {}", { ip: "198.51.100.7" }),
      envValue
    );
    assert(limited.status === 429, `статус ${limited.status}`);
    const retryAfter = Number(limited.headers.get("Retry-After"));
    assert(
      Number.isFinite(retryAfter) && retryAfter >= 1 && retryAfter <= 60,
      `Retry-After: ${limited.headers.get("Retry-After")}`
    );
    const data = await limited.json();
    assert(data.error === "rate-limited", data.error);

    const wandboxCalls = calls.filter((url) => url.includes("wandbox")).length;
    assert(wandboxCalls === 20, `провайдер вызван ${wandboxCalls} раз`);
  });
});

await test("/api/run: RUN_ENABLED=0 — 503 без вызова провайдеров", async () => {
  const envValue = env({ RUN_ENABLED: "0" });
  let calls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await worker.fetch(
      runRequest("class Main {}", { ip: "203.0.113.13" }),
      envValue
    );
    assert(response.status === 503, `статус ${response.status}`);
    assert(calls === 0, `провайдеры вызваны: ${calls}`);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: глобальный потолок — 503 busy", async () => {
  const envValue = env({ RUN_DAY_GLOBAL: "1" });
  await withRunProviderFetch(async (calls) => {
    const first = await worker.fetch(
      runRequest("class Main {}", { ip: "198.51.100.1" }),
      envValue
    );
    assert(first.status === 200, `первый: ${first.status}`);

    const second = await worker.fetch(
      runRequest("class Main {}", { ip: "198.51.100.2" }),
      envValue
    );
    assert(second.status === 503, `второй: ${second.status}`);
    const data = await second.json();
    assert(data.error === "busy", data.error);

    const wandboxCalls = calls.filter((url) => url.includes("wandbox")).length;
    assert(wandboxCalls === 1, `провайдер вызван ${wandboxCalls} раз`);
  });
});

await test("/api/run: в D1 только sha256(IP + соль), без сырого IP", async () => {
  const db = createDb();
  const envValue = env({ DB: db, IP_SALT: "test-salt" });
  const ip = "203.0.113.99";
  await withRunProviderFetch(async () => {
    const response = await worker.fetch(runRequest("class Main {}", { ip }), envValue);
    assert(response.status === 200, `статус ${response.status}`);
  });

  const ipKeys = [...db.hits.values()]
    .map((hit) => hit.key)
    .filter((key) => key !== "global");
  assert(ipKeys.length === 3, `записей run_hits об IP: ${ipKeys.length}`);
  assert(!ipKeys.some((key) => key.includes(ip)), "в D1 попал сырой IP");

  const expected = await sha256Hex(`${ip}test-salt`);
  assert(ipKeys.every((key) => key === expected), `ключ не совпал: ${ipKeys[0]}`);
});

await test("/api/run: OPTIONS разрешённого Origin — 204", async () => {
  const envValue = env({ ALLOWED_ORIGINS: "https://allowed.test" });
  const response = await worker.fetch(
    new Request("https://example.com/api/run", {
      method: "OPTIONS",
      headers: { Origin: "https://allowed.test" },
    }),
    envValue
  );
  assert(response.status === 204, `статус ${response.status}`);
  assert(
    response.headers.get("Access-Control-Allow-Origin") === "https://allowed.test",
    "нет CORS-заголовка"
  );
});

await test("/api/run: OPTIONS чужого Origin — 403", async () => {
  const envValue = env({ ALLOWED_ORIGINS: "https://allowed.test" });
  const response = await worker.fetch(
    new Request("https://example.com/api/run", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.test" },
    }),
    envValue
  );
  assert(response.status === 403, `статус ${response.status}`);
});

await test("scheduled: удаляет run_hits старше 2 суток", async () => {
  const db = createDb();
  const oldStart = Date.now() - 3 * 24 * 60 * 60 * 1000;
  const freshStart = Date.now();
  db.hits.set(`old\u0000day\u0000${oldStart}`, {
    key: "old",
    kind: "day",
    start: oldStart,
    count: 5,
  });
  db.hits.set(`fresh\u0000min\u0000${freshStart}`, {
    key: "fresh",
    kind: "min",
    start: freshStart,
    count: 5,
  });

  await worker.scheduled({}, { DB: db }, {});

  assert(!db.hits.has(`old\u0000day\u0000${oldStart}`), "старая запись не удалена");
  assert(db.hits.has(`fresh\u0000min\u0000${freshStart}`), "свежая запись удалена");
});

await test("/api/run: Wandbox отдаёт вывод", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert(String(url).includes("wandbox"), String(url));
    return new Response(JSON.stringify({ program_output: "Возраст: 25\n" }), { status: 200 });
  };
  try {
    const response = await worker.fetch(runRequest("class Main {}"), env());
    const data = await response.json();
    assert(response.status === 200, `статус: ${response.status}`);
    assert(data.ok === true, "нет ok");
    assert(data.output === "Возраст: 25\n", data.output);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: ошибка компиляции уходит клиенту", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ compiler_error: "Main.java:3: error: ';' expected" }), { status: 200 });
  try {
    const response = await worker.fetch(runRequest("class Main {}"), env());
    const data = await response.json();
    assert(data.ok === false, "должна быть ошибка");
    assert(data.kind === "compile", data.kind);
    assert(/expected/.test(data.message), data.message);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: Wandbox лёг → Paiza", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("wandbox")) throw new Error("down");
    if (target.includes("runners/create")) {
      return new Response(JSON.stringify({ id: "p1" }), { status: 200 });
    }
    return new Response(
      JSON.stringify([{ status: "completed", build_result: "success", result: "success", stdout: "ok\n" }]),
      { status: 200 }
    );
  };
  try {
    const response = await worker.fetch(runRequest("class Main {}"), env());
    const data = await response.json();
    assert(data.ok === true, "нет ok");
    assert(data.output === "ok\n", data.output);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: Wandbox и Paiza легли → Judge0 отвечает", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    const target = String(url);
    if (target.includes("wandbox")) throw new Error("down");
    if (target.includes("runners/create")) throw new Error("down");
    if (target.includes("ce.judge0.com/submissions") && String(options && options.method) === "POST") {
      return new Response(JSON.stringify({ token: "j1" }), { status: 200 });
    }
    if (target.includes("ce.judge0.com/submissions/j1")) {
      return new Response(
        JSON.stringify({ status: { id: 3, description: "Accepted" }, stdout: "judge\n" }),
        { status: 200 }
      );
    }
    throw new Error("unexpected " + target);
  };
  try {
    const response = await worker.fetch(runRequest("class Main {}"), env());
    const data = await response.json();
    assert(data.ok === true, "нет ok");
    assert(data.output === "judge\n", data.output);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: оба легли → 503 busy", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const target = String(url);
    if (target.includes("wandbox")) throw new Error("down");
    throw new Error("down");
  };
  try {
    const response = await worker.fetch(runRequest("class Main {}"), env());
    const data = await response.json();
    assert(response.status === 503, `статус: ${response.status}`);
    assert(data.error === "busy", data.error);
  } finally {
    globalThis.fetch = original;
  }
});

await test("/api/run: пустой код — 400", async () => {
  const response = await worker.fetch(runRequest("   "), env());
  assert(response.status === 400, `статус: ${response.status}`);
});


/* ---------- Наблюдаемость (#94): deep health, provider_state, gate, heartbeat, алерт ---------- */

const runWithCtx = async (request, envValue) => {
  const pending = [];
  const response = await worker.fetch(request, envValue, {
    waitUntil: (promise) => pending.push(Promise.resolve(promise)),
  });
  /* Дать проигравшему провайдеру записать состояние до проверки D1. */
  await new Promise((resolve) => setTimeout(resolve, 20));
  await Promise.all(pending);
  return response;
};

const statKey = (day, provider) => `${day}\u0000${provider}`;

await test("health?deep=1 отдаёт providers, today и runEnabled", async () => {
  const db = createDb();
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);

  db.providerState.set("wandbox", {
    provider: "wandbox",
    last_ok: now - 120 * 1000,
    last_ms: 812,
    last_kind: "ok",
    updated_at: now - 60 * 1000,
  });
  db.providerState.set("paiza", {
    provider: "paiza",
    last_ok: now - 2 * 60 * 60 * 1000,
    last_ms: 1500,
    last_kind: "ok",
    updated_at: now - 30 * 1000,
  });
  db.stats.set(statKey(day, "wandbox"), { ok: 3, total: 4, ms_sum: 4000 });
  db.stats.set(statKey(day, "paiza"), { ok: 1, total: 1, ms_sum: 1500 });
  db.stats.set(statKey(day, "gate"), { ok: 0, total: 2, ms_sum: 0 });
  db.stats.set(statKey(day, "busy"), { ok: 0, total: 1, ms_sum: 0 });

  const response = await call(env({ DB: db }), "/api/health?deep=1", { method: "GET" });
  const data = await response.json();

  assert(response.status === 200, `статус: ${response.status}`);
  assert(response.headers.get("Cache-Control") === "no-store", "нет Cache-Control: no-store");

  assert(data.ok === true && data.db === true, "нет базовых полей health");
  assert(data.runEnabled === true, `runEnabled: ${data.runEnabled}`);
  assert(data.providers && data.providers.wandbox && data.providers.paiza, "нет providers");
  assert(data.providers.wandbox.lastOk === now - 120 * 1000, "wandbox.lastOk");
  assert(data.providers.wandbox.lastMs === 812, `lastMs: ${data.providers.wandbox.lastMs}`);
  assert(data.providers.wandbox.lastKind === "ok", `lastKind: ${data.providers.wandbox.lastKind}`);
  assert(
    data.providers.wandbox.ageSec >= 119 && data.providers.wandbox.ageSec <= 121,
    `ageSec: ${data.providers.wandbox.ageSec}`
  );
  assert(data.providers.paiza.lastMs === 1500, `paiza.lastMs: ${data.providers.paiza.lastMs}`);

  assert(data.today.runs === 5, `runs: ${data.today.runs}`);
  assert(data.today.ok === 4, `ok: ${data.today.ok}`);
  assert(data.today.busy === 1, `busy: ${data.today.busy}`);
  assert(data.today.gate === 2, `gate: ${data.today.gate}`);

  const disabled = await call(env({ DB: db, RUN_ENABLED: "0" }), "/api/health?deep=1", {
    method: "GET",
  });
  assert((await disabled.json()).runEnabled === false, "runEnabled не следует RUN_ENABLED");
});

await test("health без deep — прежний вид", async () => {
  const response = await call(env(), "/api/health", { method: "GET" });
  const data = await response.json();

  assert(response.status === 200, `статус: ${response.status}`);
  assert(data.ok === true && data.db === true && data.auth === true, "нет базовых полей");
  assert(typeof data.build === "string", "нет build");
  for (const key of ["providers", "today", "runEnabled"]) {
    assert(!(key in data), `без deep появилось поле ${key}`);
  }
});

await test("provider_state: успех Wandbox обновляет last_ok и last_ms", async () => {
  const db = createDb();
  const envValue = env({ DB: db });
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes("wandbox")) {
      return new Response(JSON.stringify({ program_output: "ok\n" }), { status: 200 });
    }
    throw new Error("down");
  };
  try {
    const response = await runWithCtx(runRequest("class Main {}"), envValue);
    assert(response.status === 200, `статус: ${response.status}`);
  } finally {
    globalThis.fetch = original;
  }

  const wandbox = db.providerState.get("wandbox");
  assert(wandbox, "нет строки provider_state для wandbox");
  assert(wandbox.last_kind === "ok", `last_kind: ${wandbox.last_kind}`);
  assert(
    typeof wandbox.last_ok === "number" && wandbox.last_ok > 0,
    `last_ok: ${wandbox.last_ok}`
  );
  assert(typeof wandbox.last_ms === "number" && wandbox.last_ms >= 0, `last_ms: ${wandbox.last_ms}`);

  const paiza = db.providerState.get("paiza");
  assert(paiza, "нет строки provider_state для paiza");
  assert(paiza.last_ok === null, `у упавшего paiza появился last_ok: ${paiza.last_ok}`);
  assert(["busy", "http", "timeout"].includes(paiza.last_kind), `paiza.last_kind: ${paiza.last_kind}`);
});

await test("provider_state: ошибка провайдера не затирает last_ok", async () => {
  const db = createDb();
  const lastOk = Date.now() - 5 * 60 * 1000;
  db.providerState.set("wandbox", {
    provider: "wandbox",
    last_ok: lastOk,
    last_ms: 900,
    last_kind: "ok",
    updated_at: lastOk,
  });

  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("down");
  };
  try {
    const response = await runWithCtx(runRequest("class Main {}"), env({ DB: db }));
    assert(response.status === 503, `статус: ${response.status}`);
  } finally {
    globalThis.fetch = original;
  }

  const wandbox = db.providerState.get("wandbox");
  assert(wandbox.last_ok === lastOk, `last_ok затёрт: ${wandbox.last_ok}`);
  assert(wandbox.last_ms === 900, `last_ms затёрт: ${wandbox.last_ms}`);
  assert(wandbox.last_kind === "busy", `last_kind: ${wandbox.last_kind}`);
  assert(wandbox.updated_at > lastOk, "updated_at не обновился");

  const paiza = db.providerState.get("paiza");
  assert(paiza && paiza.last_ok === null, "у paiza не появилась ошибка без успеха");
});

await test("/api/run: 429 пишет run_stats('gate')", async () => {
  const db = createDb();
  const envValue = env({ DB: db, RUN_PER_MIN: "0" });
  let providerCalls = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    providerCalls += 1;
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await worker.fetch(
      runRequest("class Main {}", { ip: "203.0.113.50" }),
      envValue
    );
    assert(response.status === 429, `статус: ${response.status}`);
  } finally {
    globalThis.fetch = original;
  }

  const day = new Date().toISOString().slice(0, 10);
  const gate = db.stats.get(statKey(day, "gate"));
  assert(gate && gate.total === 1 && gate.ok === 0, `gate: ${JSON.stringify(gate)}`);
  assert(gate.ms_sum === 0, `gate.ms_sum: ${gate.ms_sum}`);
  assert(providerCalls === 0, `провайдеры вызваны: ${providerCalls}`);
});

await test("/api/run: 503 (выключено и потолок) пишет run_stats('gate')", async () => {
  const day = new Date().toISOString().slice(0, 10);

  for (const overrides of [{ RUN_ENABLED: "0" }, { RUN_DAY_GLOBAL: "0" }]) {
    const db = createDb();
    let providerCalls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = async () => {
      providerCalls += 1;
      return new Response("{}", { status: 200 });
    };
    try {
      const response = await worker.fetch(
        runRequest("class Main {}", { ip: "203.0.113.51" }),
        env({ DB: db, ...overrides })
      );
      assert(response.status === 503, `${JSON.stringify(overrides)}: ${response.status}`);
    } finally {
      globalThis.fetch = original;
    }

    const gate = db.stats.get(statKey(day, "gate"));
    assert(gate && gate.total === 1, `${JSON.stringify(overrides)}: ${JSON.stringify(gate)}`);
    assert(providerCalls === 0, `${JSON.stringify(overrides)}: провайдеры вызваны`);
  }
});

await test("scheduled: heartbeat в 09:00 UTC — ровно раз в сутки", async () => {
  const now = Date.UTC(2026, 11, 9, 9, 0, 0);
  const day = "2026-12-09";
  const db = createDb();
  db.stats.set(statKey(day, "wandbox"), { ok: 4, total: 5, ms_sum: 4000 });
  db.stats.set(statKey(day, "gate"), { ok: 0, total: 2, ms_sum: 0 });
  db.providerState.set("wandbox", {
    provider: "wandbox",
    last_ok: now - 60 * 1000,
    last_ms: 812,
    last_kind: "ok",
    updated_at: now - 30 * 1000,
  });
  db.providerState.set("paiza", {
    provider: "paiza",
    last_ok: now - 2 * 60 * 1000,
    last_ms: 1500,
    last_kind: "ok",
    updated_at: now - 30 * 1000,
  });

  const envValue = env({ DB: db, OWNER_ID: String(USER_ID) });
  const calls = [];
  await withTelegramFetch(calls, async () => {
    await worker.scheduled(scheduledAt(now), envValue, {});
    await worker.scheduled(scheduledAt(now + 60 * 60 * 1000), envValue, {});
  });

  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
  const [sent] = calls;
  assert(sent.body.chat_id === USER_ID, `chat_id: ${sent.body.chat_id}`);
  assert(/Запусков: 5, ok: 4/.test(sent.body.text), sent.body.text);
  assert(/busy: 0 \(0%\)/.test(sent.body.text), sent.body.text);
  assert(/gate: 2/.test(sent.body.text), sent.body.text);
  assert(/wandbox: 1 мин назад, 812 мс/.test(sent.body.text), sent.body.text);
  assert(db.meta.has(`heartbeat:${day}`), "нет ключа heartbeat в meta");
});

await test("scheduled: алерт, когда оба провайдера молчат и запуски были", async () => {
  const now = Date.UTC(2026, 11, 9, 12, 0, 0);
  const db = createDb();
  db.providerState.set("wandbox", {
    provider: "wandbox",
    last_ok: now - 2 * 60 * 60 * 1000,
    last_ms: 900,
    last_kind: "http",
    updated_at: now - 5 * 60 * 1000,
  });
  db.providerState.set("paiza", {
    provider: "paiza",
    last_ok: now - 90 * 60 * 1000,
    last_ms: 1200,
    last_kind: "timeout",
    updated_at: now - 5 * 60 * 1000,
  });

  const envValue = env({ DB: db, OWNER_ID: String(USER_ID) });
  const calls = [];
  await withTelegramFetch(calls, async () => {
    await worker.scheduled(scheduledAt(now), envValue, {});
    await worker.scheduled(scheduledAt(now + 10 * 60 * 1000), envValue, {});
  });

  assert(calls.length === 1, `вызовов Bot API: ${calls.length}`);
  assert(
    /оба провайдера запуска не отвечают/i.test(calls[0].body.text),
    calls[0].body.text
  );
  assert(/wandbox: 2 ч назад/.test(calls[0].body.text), calls[0].body.text);
  assert(db.meta.has("alert:providers"), "нет антиспам-ключа алерта в meta");
});

await test("scheduled: без запусков за час алерт молчит", async () => {
  const now = Date.UTC(2026, 11, 9, 12, 0, 0);
  const db = createDb();
  for (const provider of ["wandbox", "paiza"]) {
    db.providerState.set(provider, {
      provider,
      last_ok: now - 3 * 60 * 60 * 1000,
      last_ms: 900,
      last_kind: "http",
      updated_at: now - 2 * 60 * 60 * 1000,
    });
  }

  const calls = [];
  await withTelegramFetch(calls, () =>
    worker.scheduled(scheduledAt(now), env({ DB: db, OWNER_ID: String(USER_ID) }), {})
  );

  assert(calls.length === 0, `вызовов Bot API: ${calls.length}`);
  assert(!db.meta.has("alert:providers"), "алерт записался без запусков");
});

await test("scheduled: алерт молчит, если жив хотя бы один провайдер", async () => {
  const now = Date.UTC(2026, 11, 9, 12, 0, 0);
  const db = createDb();
  db.providerState.set("wandbox", {
    provider: "wandbox",
    last_ok: now - 2 * 60 * 60 * 1000,
    last_ms: 900,
    last_kind: "http",
    updated_at: now - 5 * 60 * 1000,
  });
  db.providerState.set("paiza", {
    provider: "paiza",
    last_ok: now - 5 * 60 * 1000,
    last_ms: 1200,
    last_kind: "ok",
    updated_at: now - 5 * 60 * 1000,
  });

  const calls = [];
  await withTelegramFetch(calls, () =>
    worker.scheduled(scheduledAt(now), env({ DB: db, OWNER_ID: String(USER_ID) }), {})
  );

  assert(calls.length === 0, `вызовов Bot API: ${calls.length}`);
});

await test("perf: принимает валидный замер", async () => {
  const response = await call(env(), "/api/perf", {
    body: JSON.stringify({
      version: "0.224",
      appReadyMs: 1800,
      fcpMs: 700,
      dclMs: 1700,
      navType: "navigate",
      effectiveType: "4g",
      requests: 60,
      transferBytes: 300000,
      longTasks: 1,
      maxLongTaskMs: 55,
      errorCount: 0,
    }),
  });
  assert(response.status === 200, `статус ${response.status}`);
  const payload = await response.json();
  assert(payload.ok === true, "нет ok");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}
