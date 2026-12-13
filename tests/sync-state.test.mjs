/* #127: состояния sync и напоминания.
   Проверяем: ошибка чтения не красит облако; ошибка записи красит; у
   напоминаний есть кэш, ретраи и один in-flight. Запуск: node tests/sync-state.test.mjs */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { createCloudSetup, formatSyncDiag } from "../js/cloud-setup.js";
import { getReminders, setReminders, readRemindCache } from "../js/cloud.js";
import { buildBanner } from "../js/progress-model.js";
import { applyPatch } from "../js/cloud-patch.js";
import {
  makeFixtureSnapshot,
  makeInitData,
  applyScenario,
  emptySnapshot,
  SCENARIOS,
} from "./delta-fixture.mjs";

/* storage.js берём ровно с тем специфаером, что cloud-setup: иначе два
   экземпляра модуля и разные флаги записи/сброса. */
const setupUrl = new URL("../js/cloud-setup.js", import.meta.url);
const setupSource = readFileSync(setupUrl, "utf8");
const storageSpecifier = setupSource.match(/from\s+["'](\.\/storage\.js(?:\?[^"']*)?)["']/);
const storageUrl = storageSpecifier
  ? new URL(storageSpecifier[1], setupUrl)
  : new URL("../js/storage.js", import.meta.url);
const {
  applySnapshot,
  snapshot: storageSnapshot,
  loadPractice,
  loadExplanation,
  resetTimestamp,
} = await import(storageUrl.href);
/* cloud.js — тот же экземпляр, что у cloud-setup (иначе patchDisabled и
   patchSupported живут в двух разных мирах). */
const cloudSpecifier = setupSource.match(/from\s+["'](\.\/cloud\.js(?:\?[^"']*)?)["']/);
const cloudUrl = cloudSpecifier ? new URL(cloudSpecifier[1], setupUrl) : new URL("../js/cloud.js", import.meta.url);
const { loadCloud, saveCloud, resetSyncState } = await import(cloudUrl.href);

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

const waitUntil = async (check, timeout = 1500) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
};

const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

const REMIND_KEY = "java-quiz.remind.v1";
const local = new Map();

const installStorage = () => {
  globalThis.localStorage = {
    getItem: (key) => (local.has(key) ? local.get(key) : null),
    setItem: (key, value) => local.set(key, String(value)),
    removeItem: (key) => local.delete(key),
    clear: () => local.clear(),
    get length() {
      return local.size;
    },
    key: (index) => [...local.keys()][index] ?? null,
  };
  /* Непустой прогресс: иначе cloud.js законно блокирует пуш (empty-snapshot). */
  local.set(
    "java-quiz.v1",
    JSON.stringify({
      topics: { computer: { best: 100, attempts: 1 } },
      attempts: 1,
      correct: 1,
    })
  );
};

const installTelegram = (initDataValue = "mock-init-data") => {
  globalThis.window = {
    Telegram: { WebApp: { initData: initDataValue } },
    matchMedia: () => ({ matches: false }),
    addEventListener: () => {},
  };
};

const respond = (data) => ({ ok: true, status: 200, json: async () => data });

const installFetch = (impl) => {
  globalThis.fetch = impl;
};

const cleanup = () => {
  delete globalThis.window;
  delete globalThis.fetch;
  delete globalThis.localStorage;
  delete globalThis.document;
  local.clear();
  resetSyncState();
};

/* ---------- Фейковая оболочка для createCloudSetup ---------- */

const createFakeDocument = () => {
  const listeners = new Map();
  const doc = {
    visibilityState: "visible",
    addEventListener: (name, fn) => {
      const list = listeners.get(name) || [];
      list.push(fn);
      listeners.set(name, list);
    },
    dispatchEvent: () => true,
    body: {
      classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      dataset: {},
    },
    documentElement: {
      classList: { add: () => {}, remove: () => {}, toggle: () => {} },
      dataset: {},
      style: { setProperty: () => {} },
    },
  };
  return {
    doc,
    emit: (name) => (listeners.get(name) || []).forEach((fn) => fn()),
  };
};

const createBadge = () => ({
  hidden: true,
  title: "",
  dataset: {},
  innerHTML: "",
  querySelector: () => null,
  setAttribute(name, value) {
    this[name] = value;
  },
});

const makeSetup = (
  badge,
  documentRef,
  saveTimings = { saveDelay: 0, retryDelays: [] },
  loadRetryDelays = []
) => {
  globalThis.document = documentRef;
  return createCloudSetup({
    cloudBadge: badge,
    isTelegram: () => true,
    onBack: () => {},
    render: () => {},
    onFullscreenChange: () => {},
    onFullscreenUnsupported: () => {},
    onViewportChange: () => {},
    saveTimings,
    loadRetryDelays: [],
  });
};

/* ---------- read/write состояния ---------- */

await test("load упал + save ok → значок зелёный, баннера «Облако недоступно» нет", async () => {
  installStorage();
  installTelegram();
  let saves = 0;
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.mode === "load") throw new Error("Load failed");
    if (String(body.mode).startsWith("diag-")) return respond({ ok: true });
    saves += 1;
    return respond({ ok: true, updatedAt: "now" });
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();

  const loaded = await waitUntil(() => badge.dataset.state === "synced");
  assert(loaded, `после load-fail значок: ${badge.dataset.state}`);
  assert(badge.dataset.state !== "error", "ошибка чтения покрасила значок");
  assert(setup.getLastCloudError() === "", `ошибка записи: ${setup.getLastCloudError()}`);
  assert(
    setup.getLastLoadError().includes("Load failed"),
    `ошибка чтения не записана: ${setup.getLastLoadError()}`
  );

  emit("javaquiz:changed");
  const saved = await waitUntil(() => saves === 1 && badge.dataset.state === "synced");
  assert(saved, `успешное сохранение не вернуло synced: ${badge.dataset.state}, saves=${saves}`);
  assert(setup.getLastCloudError() === "", "успех записи не очистил ошибку");
  assert(
    buildBanner({ telegram: true, error: setup.getLastCloudError(), online: true }) === null,
    "баннер «Облако недоступно» показан без ошибки записи"
  );

  cleanup();
});

await test("один сбой записи не красит значок и не поднимает баннер", async () => {
  installStorage();
  installTelegram();
  installFetch(async () => {
    throw new Error("Load failed");
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();

  emit("javaquiz:changed");
  await settle(60);
  assert(badge.dataset.state !== "error", `один сбой уже покрасил значок: ${badge.dataset.state}`);
  assert(
    buildBanner({ telegram: true, error: setup.getLastCloudError(), online: true }) === null,
    "баннер «Облако недоступно» показан после одного сбоя"
  );

  cleanup();
});

await test("три сбоя подряд → красный значок и баннер с причиной", async () => {
  installStorage();
  installTelegram();
  installFetch(async () => {
    throw new Error("Load failed");
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    emit("javaquiz:changed");
    await settle(80);
  }

  assert(badge.dataset.state === "error", `значок после трёх сбоев: ${badge.dataset.state}`);
  assert(
    setup.getLastCloudError().includes("Load failed"),
    `ошибка записи не записана: ${setup.getLastCloudError()}`
  );
  const banner = buildBanner({ telegram: true, error: setup.getLastCloudError(), online: true });
  assert(banner !== null, "баннер «Облако недоступно» не показан при устойчивой ошибке");
  assert(
    banner.text.includes("Причина: нет связи"),
    `причина не названа: ${banner.text}`
  );

  cleanup();
});

/* Регресс 0.288: зависшая фоновая отправка раньше держала очередь навсегда —
   следующая запись не уходила вообще, значок залипал. Срок попытки обязан
   освободить очередь, а возвращение в приложение — отправить снимок заново. */
await test("зависшая фоновая отправка не блокирует следующие", async () => {
  installStorage();
  installTelegram();

  let saves = 0;
  let hangForever = true;
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.mode !== "save") return respond({ ok: true, progress: null });
    saves += 1;
    if (options.keepalive && hangForever) {
      return new Promise((resolve, reject) => {
        if (options.signal) {
          options.signal.addEventListener("abort", () => {
            const aborted = new Error("aborted");
            aborted.name = "AbortError";
            reject(aborted);
          });
        }
      });
    }
    return respond({ ok: true });
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc, { saveDelay: 50, retryDelays: [], deadlineMs: 40 });
  setup.setupCloud();
  await settle(30);

  /* уходим в фон, не дожидаясь дебаунса: уходит keepalive, ответа не будет */
  emit("javaquiz:changed");
  doc.visibilityState = "hidden";
  emit("visibilitychange");
  await settle(140);
  assert(badge.dataset.state !== "error", `фоновая неудача покрасила значок: ${badge.dataset.state}`);
  assert(saves === 1, `фоновая отправка не ушла: ${saves}`);

  /* вернулись: очередь должна освободиться и снимок уйти снова */
  doc.visibilityState = "visible";
  emit("visibilitychange");
  emit("javaquiz:changed");
  const recovered = await waitUntil(() => badge.dataset.state === "synced", 1500);
  assert(recovered, `после возврата не синхронизировалось: ${badge.dataset.state}`);
  assert(saves >= 2, `следующая запись не ушла: saves=${saves}`);

  hangForever = false;
  cleanup();
});

/* Диагностика уходит отдельным запросом: даже если ответ клиенту не
   возвращается, воркер пишет mode в sync-лог, и код ошибки видно в хвосте. */
await test("сбой записи сообщает код диагностикой", async () => {
  installStorage();
  installTelegram();

  const modes = [];
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    modes.push(body.mode);
    if (String(body.mode).startsWith("diag-")) return respond({ ok: false });
    const error = new TypeError("probe failure");
    error.code = "probexyz";
    throw error;
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();
  await settle(30);
  emit("javaquiz:changed");
  await settle(150);

  assert(
    modes.some((mode) => mode === "diag-save-probexyz"),
    `диагностика не ушла: ${modes.join(",")}`
  );

  cleanup();
});

/* Замер канала: первый таймаут записи отправляет зонды разного размера,
   чтобы по логу понять, при каком размере тела рвётся канал. */
await test("таймаут записи запускает замер канала", async () => {
  installStorage();
  installTelegram();

  const modes = [];
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    modes.push(body.mode);
    if (String(body.mode).startsWith("diag-")) return respond({ ok: false });
    const error = new TypeError("timeout?");
    error.code = "timeout";
    throw error;
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();
  await settle(30);
  emit("javaquiz:changed");
  await settle(2200);

  for (const size of [1024, 4096, 16384]) {
    assert(
      modes.includes(`diag-size-${size}`),
      `зонд ${size} не ушёл: ${modes.join(",")}`
    );
  }

  cleanup();
});

/* Ответ сервера потерян, а запись дошла: три сбоя подряд не должны красить
   значок, если облако уже содержит наш снимок (updatedAt не меньше). */
await test("потерянный ответ: запись дошла — значит, синхронизировано", async () => {
  installStorage();
  installTelegram();
  local.set("java-quiz.updated.v1", "111");

  /* Сервер сохраняет снимок, но тело ответа до клиента не доходит. */
  let stored = null;
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    if (String(body.mode).startsWith("diag-")) return respond({ ok: true });
    if (body.mode === "load") {
      return respond({ progress: stored, updatedAt: "now" });
    }
    stored = body.progress;
    return { ok: true, status: 200, json: async () => { throw new SyntaxError("Unexpected end of JSON input"); } };
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();
  await settle(30);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    emit("javaquiz:changed");
    await settle(80);
  }

  const confirmed = await waitUntil(() => badge.dataset.state === "synced", 1000);
  assert(confirmed, `статус после подтверждения: ${badge.dataset.state}`);
  assert(setup.getLastCloudError() === "", `ошибка осталась: ${setup.getLastCloudError()}`);
  assert(
    buildBanner({ telegram: true, error: setup.getLastCloudError(), online: true }) === null,
    "баннер «Облако недоступно» при подтверждённой записи"
  );

  cleanup();
});

/* Ответ потерялся, а запись дошла: вместо ожидания полного срока и слепого
   повтора клиент сразу сверяется чтением и снимает «сохраняю». */
await test("таймаут записи: сверка чтением даёт зелёный сразу", async () => {
  installStorage();
  installTelegram();
  local.set("java-quiz.updated.v1", "111");

  let loads = 0;
  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.mode === "load") {
      loads += 1;
      /* Сервер помнит последнюю запись: updatedAt берём из локального хранилища. */
      const updatedAt = Number(local.get("java-quiz.updated.v1")) || 0;
      return respond({ progress: { updatedAt, progress: { topics: {} }, attempts: 1, correct: 1 }, rev: 5 });
    }
    if (String(body.mode).startsWith("diag-")) return respond({ ok: true });
    const error = new TypeError("timeout?");
    error.code = "timeout";
    throw error;
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();
  await settle(40);
  emit("javaquiz:changed");

  const synced = await waitUntil(() => badge.dataset.state === "synced" && loads >= 2, 1500);
  assert(synced, `после сверки: state=${badge.dataset.state}, loads=${loads}`);
  assert(setup.getLastCloudError() === "", `ошибка осталась: ${setup.getLastCloudError()}`);

  cleanup();
});

await test("таймаут записи без подтверждения: обычная логика повторов", async () => {
  installStorage();
  installTelegram();
  local.set("java-quiz.updated.v1", "200");

  installFetch(async (url, options) => {
    const body = JSON.parse(options.body);
    if (body.mode === "load") {
      return respond({ progress: { updatedAt: 100, progress: { topics: {} } }, rev: 5 });
    }
    if (String(body.mode).startsWith("diag-")) return respond({ ok: true });
    const error = new TypeError("timeout?");
    error.code = "timeout";
    throw error;
  });

  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  const setup = makeSetup(badge, doc);
  setup.setupCloud();
  await settle(40);
  emit("javaquiz:changed");
  await settle(200);

  assert(badge.dataset.state === "saving", `ожидалось «сохраняю»: ${badge.dataset.state}`);
  assert(setup.getLastCloudError() === "", "первый сбой не должен поднимать баннер");

  cleanup();
});

/* ---------- напоминания: кэш, ретраи, single in-flight ---------- */

await test("remind set сохраняет настройку в кэш и в сеть", async () => {
  installStorage();
  installTelegram();
  let calls = 0;
  installFetch(async (url, options) => {
    calls += 1;
    const body = JSON.parse(options.body);
    assert(body.mode === "set", `mode: ${body.mode}`);
    assert(body.enabled === true, "enabled не передан");
    return respond({ ok: true, enabled: true });
  });

  const result = await setReminders(true);
  assert(result.enabled === true, `set вернул ${JSON.stringify(result)}`);
  const cached = readRemindCache();
  assert(cached && cached.enabled === true, "кэш не обновлён");
  assert(cached.checkedAt > 0, "в кэше нет checkedAt");
  assert(calls === 1, `запросов: ${calls}`);

  cleanup();
});

await test("remind get: свежий кэш отдаётся без сети", async () => {
  installStorage();
  installTelegram();
  local.set(REMIND_KEY, JSON.stringify({ enabled: false, due: 3, checkedAt: Date.now() }));
  let calls = 0;
  installFetch(async () => {
    calls += 1;
    throw new Error("сеть не должна вызываться");
  });

  const settings = await getReminders();
  assert(settings.enabled === false && settings.due === 3, JSON.stringify(settings));
  assert(settings.cached === true, "ответ не помечен как кэш");
  assert(calls === 0, `сетевых вызовов: ${calls}`);

  cleanup();
});

await test("remind get: ретраи с backoff, успех обновляет кэш", async () => {
  installStorage();
  installTelegram();
  let calls = 0;
  installFetch(async () => {
    calls += 1;
    if (calls <= 2) throw new Error("Load failed");
    return respond({ ok: true, enabled: true, due: 2 });
  });

  const settings = await getReminders({ useCache: false, retryDelays: [0, 0] });
  assert(calls === 3, `ожидалось 3 попытки, получено ${calls}`);
  assert(settings.enabled === true && settings.due === 2, JSON.stringify(settings));
  const cached = readRemindCache();
  assert(cached && cached.enabled === true && cached.due === 2, "кэш не обновлён после ретрая");

  cleanup();
});

await test("remind get: все попытки упали — кэш остаётся, ошибка несёт lastKnown", async () => {
  installStorage();
  installTelegram();
  local.set(REMIND_KEY, JSON.stringify({ enabled: true, due: 1, checkedAt: 1 }));
  let calls = 0;
  installFetch(async () => {
    calls += 1;
    throw new Error("Load failed");
  });

  let error = null;
  try {
    await getReminders({ useCache: false, retryDelays: [0] });
  } catch (caught) {
    error = caught;
  }

  assert(error, "ошибка не проброшена");
  assert(error.message.includes("Load failed"), `текст ошибки: ${error.message}`);
  assert(calls === 2, `ожидалось 2 попытки, получено ${calls}`);
  assert(error.cached && error.cached.enabled === true, "ошибка не несёт последнее состояние");
  const cached = readRemindCache();
  assert(cached && cached.enabled === true, "кэш потерян при ошибке");

  await settle();
  cleanup();
});

await test("remind get: два параллельных вызова — один запрос", async () => {
  installStorage();
  installTelegram();
  let calls = 0;
  let release;
  installFetch(async () => {
    calls += 1;
    await new Promise((resolve) => {
      release = resolve;
    });
    return respond({ ok: true, enabled: false, due: 0 });
  });

  const first = getReminders({ useCache: false, retryDelays: [] });
  const second = getReminders({ useCache: false, retryDelays: [] });
  assert(calls === 1, `запросов до ответа: ${calls}`);

  release();
  await Promise.all([first, second]);
  assert(calls === 1, `запросов после ответа: ${calls}`);
  assert(readRemindCache() !== null, "кэш не записан");

  await settle();
  cleanup();
});

/* ---------- ТЗ-129: патч на клиенте (S1–S9) ---------- */

const BASE_KEY = "java-quiz.cloudbase.v1";

const okBody = (body) => ({ ok: true, status: 200, json: async () => body });
const httpError = (status, body) => ({ ok: false, status, json: async () => body });

const decodeSaveBody = (body) => {
  if (body.progress) return body.progress;
  if (body.gz) return JSON.parse(gunzipSync(Buffer.from(body.gz, "base64")).toString("utf8"));
  return null;
};

const createDeltaServer = (initial = null) => {
  const state = {
    data: initial ? JSON.parse(JSON.stringify(initial)) : null,
    rev: initial ? 1 : 0,
  };
  return {
    state,
    load: (oldWorker = false) => ({ progress: state.data, rev: oldWorker ? undefined : state.rev, updatedAt: "now" }),
    handle(body) {
      if (body.patch) {
        if (!state.data) return { status: 409, body: { error: "no-base" } };
        if (body.base !== state.rev) {
          return { status: 409, body: { error: "revision-conflict", rev: state.rev } };
        }
        const storedReset = Number(state.data.resetAt) || 0;
        if (storedReset > body.baseReset) {
          return { status: 409, body: { error: "stale-after-reset", resetAt: storedReset } };
        }
        if (storedReset < body.baseReset) return { status: 409, body: { error: "patch-reset" } };
        state.data = applyPatch(state.data, body.patch).data;
        state.rev += 1;
        return { status: 200, body: { ok: true, rev: state.rev, updatedAt: "now" } };
      }
      const snapshot = decodeSaveBody(body);
      const storedReset = state.data ? Number(state.data.resetAt) || 0 : 0;
      const incomingReset = snapshot ? Number(snapshot.resetAt) || 0 : 0;
      if (storedReset > incomingReset) {
        return { status: 409, body: { error: "stale-after-reset", resetAt: storedReset } };
      }
      state.data = snapshot ? JSON.parse(JSON.stringify(snapshot)) : null;
      state.rev += 1;
      return { status: 200, body: { ok: true, rev: state.rev, updatedAt: "now" } };
    },
  };
};

const installDeltaFetch = (server, hooks = {}) => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    const call = { body, size: new TextEncoder().encode(options.body).length };
    calls.push(call);
    if (String(body.mode).startsWith("diag-")) return okBody({ ok: true });
    if (body.mode === "load") {
      if (hooks.failLoads > 0) {
        hooks.failLoads -= 1;
        throw new Error("Load failed");
      }
      return okBody(server.load(hooks.oldWorker));
    }
    if (body.patch) {
      if (hooks.rejectPatch) return httpError(400, { error: hooks.rejectPatch });
      if (hooks.conflictOnPatch > 0) {
        hooks.conflictOnPatch -= 1;
        return httpError(409, { error: "revision-conflict", rev: server.state.rev });
      }
    }
    const result = server.handle(body);
    if (body.mode === "save" && !body.patch && hooks.stripFullRev) {
      return okBody({ ok: true, updatedAt: "now" });
    }
    if (body.mode === "save" && body.patch && hooks.breakAck && result.status === 200) {
      hooks.breakAck = false;
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("Unexpected end of JSON input");
        },
      };
    }
    return { ok: result.status === 200, status: result.status, json: async () => result.body };
  };
  return calls;
};

/* Свежая сессия: storage, Telegram с initData 598 Б, сервер и его лог. */
const beginDelta = (serverData, hooks = {}) => {
  cleanup();
  installStorage();
  installTelegram(makeInitData(598));
  resetSyncState();
  const server = createDeltaServer(serverData);
  const calls = installDeltaFetch(server, hooks);
  return { server, calls, hooks };
};

const startSetup = (options = {}) => {
  const { doc, emit } = createFakeDocument();
  const badge = createBadge();
  let renders = 0;
  globalThis.document = doc;
  const setup = createCloudSetup({
    cloudBadge: badge,
    isTelegram: () => true,
    onBack: () => {},
    render: () => {
      renders += 1;
    },
    onFullscreenChange: () => {},
    onFullscreenUnsupported: () => {},
    onViewportChange: () => {},
    saveTimings: options.saveTimings || { saveDelay: 0, retryDelays: [] },
    loadRetryDelays: options.loadRetryDelays === undefined ? [] : options.loadRetryDelays,
  });
  setup.setupCloud();
  return { doc, emit, badge, setup, renders: () => renders };
};

const baseRev = () => {
  const raw = local.get("java-quiz.cloudbase.v1");
  return raw ? JSON.parse(raw).rev : null;
};
const saves = (calls) => calls.filter((call) => call.body.mode === "save");
const patches = (calls) => saves(calls).filter((call) => call.body.patch);
const fulls = (calls) => saves(calls).filter((call) => !call.body.patch);
const loads = (calls) => calls.filter((call) => call.body.mode === "load");

await test("S1: revision-conflict не красит значок, один load, практика и «Разбор» целы (AC-12/13)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = { conflictOnPatch: 1 };
  const { server, calls } = beginDelta(fixture, hooks);
  applySnapshot(fixture);
  const practiceBefore = Object.keys(loadPractice()).length;
  const explanationBefore = Object.keys(loadExplanation().terms).length;
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), `начальный load: ${badge.dataset.state}`);

  server.state.data.srs["computer:0"] = { streak: 5, due: 2000, seen: 9 };
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patches(calls).length >= 2, 2500), "конфликт не разрешён");
  assert(badge.dataset.state === "synced", `значок: ${badge.dataset.state}`);
  assert(loads(calls).length === 2, `load: ${loads(calls).length}`);
  assert(storageSnapshot().srs["computer:0"].streak === 5, "merge не применён");
  assert(Object.keys(loadPractice()).length === practiceBefore, "practice очищена");
  assert(Object.keys(loadExplanation().terms).length === explanationBefore, "«Разбор» очищен");
  assert(fulls(calls).length === 0, "409 привёл к полному снимку");
});

await test("S2: 400 на патч → полный, synced, дальше полные; H-1.1 — база удалена, без повтора (AC-19/21/44)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = { rejectPatch: "bad-patch" };
  const { calls } = beginDelta(fixture, hooks);
  applySnapshot(fixture);
  const { emit, badge } = startSetup();
  await waitUntil(() => badge.dataset.state === "synced");
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced", 2000), `после 400: ${badge.dataset.state}`);
  assert(patches(calls).length === 1, `патчей: ${patches(calls).length}; saves=${JSON.stringify(saves(calls).map((c) => (c.body.patch ? "patch" : c.body.why || "full")))}`);
  assert(fulls(calls).length === 1, `полных: ${fulls(calls).length}`);
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 2000 });
  emit("javaquiz:changed");
  await waitUntil(() => badge.dataset.state === "synced", 2000);
  assert(patches(calls).length === 1, `после patchDisabled патч: ${patches(calls).length}`);
  assert(fulls(calls).length === 2, `полных: ${fulls(calls).length}`);

  const newModeFixture = makeFixtureSnapshot();
  const hooks2 = { rejectPatch: "bad-progress", stripFullRev: true };
  const primed = beginDelta({ ...newModeFixture, newMode: { v: 2 } }, hooks2);
  applySnapshot(newModeFixture);
  const second = startSetup();
  await waitUntil(() => second.badge.dataset.state === "synced");
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 3000 });
  second.emit("javaquiz:changed");
  assert(await waitUntil(() => second.badge.dataset.state === "synced", 2000), `H-1.1: ${second.badge.dataset.state}`);
  assert(patches(primed.calls).length === 1, `H-1.1 патчей: ${patches(primed.calls).length}`);
  assert(fulls(primed.calls).length === 1, `H-1.1 полных: ${fulls(primed.calls).length}`);
  assert(local.get(BASE_KEY) === undefined, "H-1.1 база не удалена");
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 4000 });
  second.emit("javaquiz:changed");
  await waitUntil(() => second.badge.dataset.state === "synced", 2000);
  assert(patches(primed.calls).length === 1, "H-1.1 повтор патча");
});

await test("S3: строка в баннере ≤64, формат §3.1, при успехе баннера нет (AC-24)", () => {
  const line = formatSyncDiag({
    kind: "patch",
    patchBytes: 256,
    bytes: 918,
    base: 41,
    serverRev: 42,
    status: 409,
    serverCode: "revision-conflict",
  });
  assert(line === "Патч 256 Б · 409 конфликт · rev 41 (42)", `строка: ${line}`);
  assert(line.length <= 64, `длина: ${line.length}`);
  const banner = buildBanner({ telegram: true, error: "http-409", online: true, diag: line });
  assert(banner && banner.text.includes(line), "баннер без строки диагностики");
  assert(!/initData|term-001|topic/i.test(banner.text), "в баннере данные");
  assert(
    buildBanner({ telegram: true, error: "", online: true, diag: line }) === null,
    "баннер при успехе"
  );
  const full = formatSyncDiag({ kind: "full-gz", bytes: 6088, status: 401, base: 41 });
  assert(full === "Полный снимок 6,1 КБ · 401 · rev 41", `полный: ${full}`);
  assert(formatSyncDiag({ kind: "patch", patchBytes: 83, base: 7, code: "timeout", durMs: 12040 }) ===
    "Патч 83 Б · нет ответа 12,0 с · rev 7", "timeout-строка");
  const withSections = formatSyncDiag({
    kind: "patch",
    patchBytes: 362,
    base: 41,
    serverRev: 42,
    status: 409,
    serverCode: "revision-conflict",
    sections: ["explanationPhrase", "explanationCode", "explanationSrs", "progress"],
  });
  assert(withSections.length <= 64, `секции: ${withSections.length}`);
  assert(withSections.startsWith("Патч 362 Б · 409 конфликт · rev 41 (42)"), `строка: ${withSections}`);
});


await test("S3b: diag с null-полями — «сбой» вместо http-0, без rev 0 и (0) (AC-24)", () => {
  const networkFail = formatSyncDiag({
    kind: "patch",
    patchBytes: 61,
    base: 2,
    serverRev: null,
    status: null,
    durMs: null,
    code: "network",
    sections: ["explanationSrs"],
  });
  assert(
    networkFail === "Патч 61 Б · сбой · rev 2 · explanationSrs",
    `сетевой сбой: ${networkFail}`
  );
  const timeout = formatSyncDiag({
    kind: "patch",
    patchBytes: 83,
    base: 41,
    serverRev: null,
    status: null,
    code: "timeout",
    durMs: 12040,
  });
  assert(timeout === "Патч 83 Б · нет ответа 12,0 с · rev 41", `timeout: ${timeout}`);
  const full = formatSyncDiag({
    kind: "full-gz",
    bytes: 6088,
    base: null,
    serverRev: null,
    status: null,
    code: "",
  });
  assert(full === "Полный снимок 6,1 КБ · сбой", `полный без базы: ${full}`);
  const noServerRev = formatSyncDiag({ kind: "patch", patchBytes: 61, base: 2, serverRev: null, status: null });
  assert(!noServerRev.includes("(0)"), `лишний (0): ${noServerRev}`);
  assert(!noServerRev.includes("http-0"), `http-0: ${noServerRev}`);
  assert(!noServerRev.includes("rev 0"), `rev 0: ${noServerRev}`);
});

await test("S4: канал 1200 Б — патч доходит до synced, полный снимок падает (AC-2/28)", async () => {
  cleanup();
  installStorage();
  installTelegram(makeInitData(598));
  resetSyncState();
  const fixture = makeFixtureSnapshot();
  applySnapshot(fixture);
  const server = createDeltaServer(fixture);
  const calls = [];
  let limit = 1200;
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    const size = new TextEncoder().encode(options.body).length;
    calls.push({ body, size });
    if (String(body.mode).startsWith("diag-")) return okBody({ ok: true });
    if (size > limit) {
      const error = new TypeError("Load failed");
      error.code = "timeout";
      throw error;
    }
    if (body.mode === "load") return okBody(server.load());
    const result = server.handle(body);
    return { ok: result.status === 200, status: result.status, json: async () => result.body };
  };
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), `load не прошёл: ${badge.dataset.state}`);

  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && saves(calls).length >= 1, 2000), "патч не прошёл");
  const patchSave = saves(calls).pop();
  assert(patchSave.body.patch, "обычный ответ ушёл не патчем");
  assert(patchSave.size <= 1200, `патч: ${patchSave.size}`);
  assert(saves(calls).length === 1, `повторов патча: ${saves(calls).length}`);

  local.delete(BASE_KEY);
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 2000 });
  const before = saves(calls).length;
  emit("javaquiz:changed");
  assert(await waitUntil(() => saves(calls).length > before, 2000), "полный снимок не отправлен");
  const fullSave = saves(calls).pop();
  assert(!fullSave.body.patch, "полный снимок не полный");
  assert(fullSave.size > 1200, `полный снимок: ${fullSave.size}`);
  assert(badge.dataset.state !== "synced", `значок после обрыва: ${badge.dataset.state}`);
});

await test("S5: два устройства — A пишет, B получает 409 → load/merge → оба изменения целы (AC-12)", async () => {
  const fixture = makeFixtureSnapshot();
  const { server, calls } = beginDelta(fixture);
  applySnapshot(fixture);
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");

  /* A записала: streak больше, rev сдвинулся */
  server.state.data.srs["computer:0"] = { streak: 6, due: 3000, seen: 11 };
  server.state.rev += 1;

  /* B отвечает на вопрос: её изменение должно пережить merge */
  const localChange = applyScenario(storageSnapshot(), "answer");
  applySnapshot(localChange);
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patches(calls).length >= 2, 2500), "B не синхронизировалась");
  const snapshot = storageSnapshot();
  assert(snapshot.srs["computer:0"].streak === 6, "изменение A потеряно");
  assert(snapshot.daily["2026-12-13"] >= localChange.daily["2026-12-13"], "изменение B потеряно");
  assert(loads(calls).length === 2, `load: ${loads(calls).length}`);
  assert(fulls(calls).length === 0, "409 привёл к полному снимку");
});

await test("S6: stale-after-reset по-прежнему применяет сброс (clearPractice + applySnapshot)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = { oldWorker: true };
  const { server, calls } = beginDelta(fixture, hooks);
  applySnapshot(fixture);
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");

  server.state.data = { ...emptySnapshot(), resetAt: 200, updatedAt: 1797163209999 };
  server.state.rev += 1;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && resetTimestamp() === 200, 2500), `сброс не применён: ${badge.dataset.state}`);
  assert(Object.keys(loadPractice()).length === 0, "практика не очищена");
  assert(Object.keys(storageSnapshot().progress.topics).length === 0, "локальный прогресс не сброшен");
  assert(loads(calls).length >= 2, `load: ${loads(calls).length}`);
});

await test("S7: сброс с другого устройства в патч-режиме — ветка сброса, без merge и save (AC-32)", async () => {
  const fixture = makeFixtureSnapshot();
  const { server, calls } = beginDelta(fixture);
  applySnapshot(fixture);
  const practiceBefore = Object.keys(loadPractice()).length;
  assert(practiceBefore > 0, "подготовка: нет практики");
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");
  const loadBefore = loads(calls).length;

  server.state.data = { ...emptySnapshot(), resetAt: 200, updatedAt: 1797163209999 };
  server.state.rev += 1;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => resetTimestamp() === 200 && badge.dataset.state === "synced", 2500), `сброс не применён: ${badge.dataset.state}`);

  assert(loads(calls).length === loadBefore + 1, `load: ${loads(calls).length - loadBefore}`);
  assert(Object.keys(loadPractice()).length === 0, "практика не очищена");
  assert(Object.keys(loadExplanation().terms).length === 0, "«Разбор» не очищен");
  assert(Object.keys(storageSnapshot().progress.topics).length === 0, "локальный прогресс не сброшен");
  assert(fulls(calls).length === 0, "после сброса ушёл полный снимок");
  assert(Object.keys(server.state.data.practice || {}).length === 0, "облако не пустое");
  assert(patches(calls).length === 1, `патч с данными B: ${patches(calls).length}`);
});

await test("S8: конфликт + 5 сбоев load — ни одного save, цепочка до 6-й попытки (AC-33)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = {};
  const { server, calls } = beginDelta(fixture, hooks);
  applySnapshot(fixture);
  const setupApi = startSetup({ loadRetryDelays: [1, 3, 8, 20, 45] });
  const { emit, badge } = setupApi;
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");

  /* Успешный save — lastSaveOkAt свежий (прод-условие) */
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patches(calls).length === 1, 2000), "первый save не прошёл");

  server.state.data.srs["computer:0"] = { streak: 7, due: 4000, seen: 12 };
  server.state.rev += 1;
  hooks.conflictOnPatch = 1;
  hooks.failLoads = 5;
  const localChange = applyScenario(storageSnapshot(), "answer");
  applySnapshot(localChange);
  const before = JSON.stringify(storageSnapshot());
  const saveBefore = saves(calls).length;
  const loadBefore = loads(calls).length;
  emit("javaquiz:changed");

  await settle(20);
  assert(saves(calls).length === saveBefore + 1, `save во время сбоев load: ${saves(calls).length - saveBefore}`);
  assert(fulls(calls).length === 0, "полный снимок при сбоях load");
  assert(JSON.stringify(storageSnapshot()) === before, "снимок изменён при сбоях load");
  assert(loads(calls).length - loadBefore >= 3, `попыток load за 20 мс: ${loads(calls).length - loadBefore}`);

  assert(await waitUntil(() => loads(calls).length - loadBefore >= 6, 2500), `попыток load: ${loads(calls).length - loadBefore}`);
  assert(await waitUntil(() => badge.dataset.state === "synced" && saves(calls).length > saveBefore, 2000), "после успешного load нет повтора save");
  assert(storageSnapshot().srs["computer:0"].streak === 7, "merge не применён");
  assert(patches(calls).length >= 2, "повтор после конфликта не патчем");
});


await test("S10: конфликт разрешён успешным патчем → следующий конфликт снова патчем, не полным (AC-12)", async () => {
  const fixture = makeFixtureSnapshot();
  const { server, calls } = beginDelta(fixture);
  applySnapshot(fixture);
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");

  /* Конфликт №1: другое устройство записало rev2. */
  server.state.data.srs["computer:0"] = { streak: 5, due: 2000, seen: 9 };
  server.state.rev += 1;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patches(calls).length >= 2, 2500), "конфликт №1 не разрешён");
  assert(fulls(calls).length === 0, "после одного конфликта ушёл полный снимок");
  assert(baseRev() === 3, `база после разрешённого конфликта: ${baseRev()}`);

  /* Конфликт №2: между конфликтами был УСПЕШНЫЙ патч, счётчик сброшен. */
  server.state.data.exams["0"] = 100;
  server.state.rev += 1;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 2000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && patches(calls).length >= 4, 2500), "конфликт №2 не разрешён");
  assert(fulls(calls).length === 0, "после второго конфликта ушёл полный: conflictStreak не сбросился на успехе");
  const last = patches(calls).pop();
  assert(last.body.base === 4, `повтор после конфликта №2: base=${last.body.base}`);
});


await test("S11: потерянный ack (200 с битым телом) — база не отстаёт, полного нет (живой дефект)", async () => {
  const fixture = makeFixtureSnapshot();
  const hooks = { breakAck: false };
  const { server, calls } = beginDelta(fixture, hooks);
  applySnapshot(fixture);
  const { emit, badge } = startSetup({ saveTimings: { saveDelay: 0, retryDelays: [20] } });
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");

  /* Другое устройство записало rev2. */
  server.state.data.srs["computer:0"] = { streak: 5, due: 2000, seen: 9 };
  server.state.rev += 1;

  /* ack на ретрай после конфликта теряется: сервер записал (rev3), тело не разобралось. */
  hooks.breakAck = true;
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced", 3000), `не синхронизировалось: ${badge.dataset.state}`);

  assert(fulls(calls).length === 0, "потерянный ack привёл к полному снимку");
  /* Потерянный ack теперь ловится сверкой чтением: запись уже в облаке,
     база догоняет по загруженному rev без лишнего конфликта и повторов. */
  assert(baseRev() === 3, `база после восстановления: ${baseRev()}`);
  const patchList = patches(calls);
  assert(patchList.length === 2, `патчей: ${patchList.length}`);
  assert(
    patchList[patchList.length - 1].body.base === 2,
    `последний патч от base=${patchList[patchList.length - 1].body.base}`
  );
});

await test("S9: newMode не ломает патч; 10 сценариев M1 — 10/10 ≤1200 (AC-31/37)", async () => {
  const fixture = makeFixtureSnapshot();
  const { server, calls } = beginDelta({ ...fixture, newMode: { flag: true } });
  applySnapshot(fixture);
  const { emit, badge } = startSetup();
  assert(await waitUntil(() => badge.dataset.state === "synced"), "начальный load");
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 1000 });
  emit("javaquiz:changed");
  assert(await waitUntil(() => badge.dataset.state === "synced" && saves(calls).length >= 1, 2000), "save с newMode не прошёл");
  const save = saves(calls).pop();
  assert(save.body.patch, "newMode в базе заставил уйти полным");
  assert(save.size <= 1200, `тело: ${save.size}`);
  assert("newMode" in server.state.data, "newMode потерян в облаке");
  await loadCloud();
  applySnapshot({ ...storageSnapshot(), updatedAt: Date.now() + 2000 });
  const saveCount = saves(calls).length;
  emit("javaquiz:changed");
  assert(await waitUntil(() => saves(calls).length > saveCount, 2000), "повтор после load не ушёл");
  assert(saves(calls).pop().body.patch, "после load ушёл не патч");

  /* M1: десять сценариев §7.1, каждый от базы, полученной load-ом. */
  const primed = beginDelta(makeFixtureSnapshot());
  await loadCloud();
  let current = makeFixtureSnapshot();
  const table = [];
  for (const name of SCENARIOS) {
    current = applyScenario(current, name);
    const ack = await saveCloud(current);
    const call = saves(primed.calls).pop();
    table.push({ name, bytes: call.size, patch: ack.patchBytes, kind: ack.kind });
    assert(ack.kind === "patch", `${name}: kind ${ack.kind}`);
    assert(call.size <= 1200, `${name}: тело ${call.size}`);
  }
  console.log(`      M1 (initData 598 Б): ${table.map((row) => `${row.name}=${row.bytes}`).join(", ")}`);
  assert(table.length === 10, `сценариев: ${table.length}`);
  assert(table.every((row) => row.bytes <= 1200), "не все сценарии ≤1200");
  assert(server.state.data && "newMode" in server.state.data, "newMode потерян после сценариев");
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}
process.exit(0);
