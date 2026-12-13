/* #127: состояния sync и напоминания.
   Проверяем: ошибка чтения не красит облако; ошибка записи красит; у
   напоминаний есть кэш, ретраи и один in-flight. Запуск: node tests/sync-state.test.mjs */

import { createCloudSetup } from "../js/cloud-setup.js";
import { getReminders, setReminders, readRemindCache } from "../js/cloud.js";
import { buildBanner } from "../js/progress-model.js";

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

const installTelegram = () => {
  globalThis.window = {
    Telegram: { WebApp: { initData: "mock-init-data" } },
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

const makeSetup = (badge, documentRef, saveTimings = { saveDelay: 0, retryDelays: [] }) => {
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

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed > 0) {
  console.error(`\n${failed} проверок упало`);
  process.exit(1);
}
process.exit(0);
