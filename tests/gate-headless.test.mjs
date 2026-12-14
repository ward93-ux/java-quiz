/* Затвор доступа (мягкий): 17 headless-сценариев G-01…G-17.
   Запуск: node tests/gate-headless.test.mjs.
   Chrome/CDP, как tests/splash-headless.test.mjs; без Chrome — SKIP и exit 0. */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.GATE_PORT || 8215);
const DEBUG_PORT = Number(process.env.GATE_DEBUG_PORT || 9338);
const BASE = `http://127.0.0.1:${PORT}`;
const SHOTS = join(ROOT, "design", "specs");

const CHROME_CANDIDATES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.log("SKIP  Chrome не найден — gate headless пропущен");
  process.exit(0);
}
if (typeof WebSocket === "undefined") {
  console.log("SKIP  нужен Node 22+ (глобальный WebSocket) — gate headless пропущен");
  process.exit(0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

let server;
let chrome;
let ws;
const profile = mkdtempSync(join(tmpdir(), "jq-gate-"));
const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill("SIGKILL"); } catch {}
  try { server?.kill("SIGKILL"); } catch {}
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });

const serverFlags = { gate: "ok", vendor: "ok" };

const startServer = () =>
  new Promise((resolve) => {
    server = createServer((request, response) => {
      const url = new URL(request.url, "http://localhost");
      const pathname = url.pathname;
      if (pathname.endsWith("/js/gate.js") && serverFlags.gate !== "ok") {
        if (serverFlags.gate === "404") {
          response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
          response.end("not found");
          return;
        }
        response.writeHead(200, { "content-type": MIME[".js"] });
        response.end('throw new Error("gate-test");');
        return;
      }
      if (pathname.endsWith("/js/vendor/telegram-web-app.js") && serverFlags.vendor === "404") {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("not found");
        return;
      }
      let filePath = join(ROOT, normalize(decodeURIComponent(pathname)));
      if (pathname === "/" || pathname === "") filePath = join(ROOT, "index.html");
      try {
        if (statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
        const body = readFileSync(filePath);
        response.writeHead(200, { "content-type": MIME[extname(filePath)] || "application/octet-stream" });
        response.end(body);
      } catch (error) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("not found");
      }
    });
    server.listen(PORT, "127.0.0.1", resolve);
  });

const waitForHttp = async (url, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return true;
    } catch {}
    await sleep(150);
  }
  return false;
};

let passed = 0;
let failed = 0;
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};
const check = async (name, fn) => {
  try {
    const value = await fn();
    const ok = value === true || (typeof value === "object" && value.ok);
    if (ok) {
      passed += 1;
      console.log(`PASS  ${name}${typeof value === "object" && value.value ? `  → ${String(value.value).slice(0, 160)}` : ""}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${name}  → ${typeof value === "object" ? String(value.value).slice(0, 300) : "false"}`);
    }
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}  → ${error.message.slice(0, 300)}`);
  }
};

/* Telegram-стаб: внедряется до скриптов страницы. */
const stubSource = (mode) => `(() => {
  const mode = ${JSON.stringify(mode)};
  if (mode === "none") return;
  const calls = { ready: 0, expand: 0, header: [], background: [], bottom: [], back: 0, main: 0, close: 0 };
  const fake = {
    initData: "query_id=gate-test",
    platform: "ios",
    isExpanded: true,
    isFullscreen: false,
    safeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
    colorScheme: "dark",
    version: "8.0",
    handlers: {},
    isVersionAtLeast() { return true; },
    requestFullscreen() { this.isFullscreen = true; this.contentSafeAreaInset = { top: 46, bottom: 0 }; this.emit("fullscreenChanged"); },
    exitFullscreen() { this.isFullscreen = false; this.contentSafeAreaInset = { top: 0, bottom: 0 }; this.emit("fullscreenChanged"); },
    ready() { calls.ready += 1; },
    expand() { calls.expand += 1; },
    disableVerticalSwipes() {},
    setHeaderColor(value) { calls.header.push(value); },
    setBackgroundColor(value) { calls.background.push(value); },
    setBottomBarColor(value) { calls.bottom.push(value); },
    onEvent(name, fn) { (this.handlers[name] = this.handlers[name] || []).push(fn); },
    emit(name, arg) { (this.handlers[name] || []).forEach((fn) => fn(arg)); },
    BackButton: {
      onClick() { calls.back += 1; }, show() { calls.back += 1; }, hide() { calls.back += 1; },
    },
    MainButton: {
      setParams() { calls.main += 1; }, onClick() { calls.main += 1; }, offClick() { calls.main += 1; },
      show() { calls.main += 1; }, hide() { calls.main += 1; }, enable() { calls.main += 1; },
      disable() { calls.main += 1; }, setText() { calls.main += 1; },
    },
    ClosingConfirmation: {
      enable() { calls.close += 1; }, disable() { calls.close += 1; },
    },
    enableClosingConfirmation() { calls.close += 1; },
    disableClosingConfirmation() { calls.close += 1; },
    HapticFeedback: { impactOccurred() {} },
  };
  if (mode === "foreign" || mode === "foreign-insets") {
    fake.initDataUnsafe = { user: { id: 123456789 }, start_param: "" };
  }
  else if (mode === "owner") fake.initDataUnsafe = { user: { id: 149809532 }, start_param: "" };
  else if (mode === "nouser") fake.initDataUnsafe = { user: null };
  else if (mode === "nouserobj") { /* initDataUnsafe отсутствует */ }
  if (mode === "foreign-insets") {
    fake.safeAreaInset = { top: 59, bottom: 34, left: 0, right: 0 };
    fake.contentSafeAreaInset = { top: 46, bottom: 0, left: 0, right: 0 };
  }
  if (mode === "owner" || mode === "nouser" || mode === "nouserobj") {
    fake.safeAreaInset = { top: 0, bottom: 0, left: 0, right: 0 };
    fake.contentSafeAreaInset = { top: 0, bottom: 0, left: 0, right: 0 };
  }
  const tg = {};
  Object.defineProperty(tg, "WebApp", { configurable: true, get() { return fake; }, set() {} });
  Object.defineProperty(window, "Telegram", { configurable: true, get() { return tg; }, set() {} });
  window.__gateCalls = calls;
})();`;

const OBSERVER = `(() => {
  window.__splashSeen = false;
  window.__heroAt = null;
  const check = () => {
    try {
      if (document.documentElement && document.documentElement.classList.contains("is-splash")) window.__splashSeen = true;
      if (window.__heroAt === null && document.querySelector && document.querySelector(".home-hero")) {
        window.__heroAt = performance.now();
      }
    } catch (error) {}
  };
  check();
  try {
    new MutationObserver(check).observe(document, { subtree: true, attributes: true, attributeFilter: ["class"], childList: true });
  } catch (error) {}
})();`;

const PREFILL_STORAGE = `(() => {
  try {
    localStorage.setItem("java-quiz.v1", ${JSON.stringify('{"topics":{"0":1}}')});
    localStorage.setItem("java-quiz.srs.v1", ${JSON.stringify('{"codesnips:0":{"streak":1}}')});
  } catch (error) {}
})();`;

const LIGHT_THEME = `(() => {
  try { localStorage.setItem("java-quiz.theme.v1", "light"); } catch (error) {}
})();`;

const main = async () => {
  await startServer();
  if (!(await waitForHttp(`${BASE}/`))) throw new Error("сервер не поднялся");

  chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-crash-reporter",
      "--disable-dev-shm-usage",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: "ignore" }
  );
  if (!(await waitForHttp(`http://127.0.0.1:${DEBUG_PORT}/json/version`))) throw new Error("Chrome не запустился");

  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page =
    targets.find((target) => target.type === "page" && target.url === "about:blank") ||
    targets.find((target) => target.type === "page");
  if (!page) throw new Error("нет страницы для теста");

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });

  let lastId = 0;
  const pending = new Map();
  const apiRequests = [];
  let loadCount = 0;
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
      return;
    }
    if (message.method === "Page.loadEventFired") {
      loadCount += 1;
      return;
    }
    if (message.method === "Network.requestWillBeSent") {
      try {
        const url = new URL(message.params.request.url);
        if (url.host === "api.javatime.ru") apiRequests.push(url.href);
      } catch (error) {}
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      lastId += 1;
      pending.set(lastId, { resolve, reject });
      ws.send(JSON.stringify({ id: lastId, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(`EXPR: ${expression} | ${JSON.stringify(result.exceptionDetails).slice(0, 250)}`);
    return result.result.value;
  };
  const waitFor = async (expression, timeoutMs = 5000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await evaluate(expression)) return true;
      } catch (error) {}
      await sleep(60);
    }
    return false;
  };
  const waitUntil = async (fn, timeoutMs = 8000) => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await fn()) return true;
      } catch (error) {}
      await sleep(60);
    }
    return false;
  };

  let scenarioIds = [];
  const prepare = async ({ stub = "none", pre = [], gate = "ok", vendor = "ok" } = {}) => {
    for (const id of scenarioIds) {
      try { await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: id }); } catch (error) {}
    }
    scenarioIds = [];
    serverFlags.gate = gate;
    serverFlags.vendor = vendor;
    try {
      await send("Storage.clearDataForOrigin", { origin: BASE, storageTypes: "all" });
    } catch (error) {}
    if (stub !== "none") {
      const result = await send("Page.addScriptToEvaluateOnNewDocument", { source: stubSource(stub) });
      scenarioIds.push(result.identifier);
    }
    for (const source of pre) {
      const result = await send("Page.addScriptToEvaluateOnNewDocument", { source });
      scenarioIds.push(result.identifier);
    }
  };

  const navigate = async (path, { waitExpr = null, timeout = 8000 } = {}) => {
    const url = path.startsWith("http") ? path : BASE + path;
    const before = loadCount;
    await send("Page.navigate", { url });
    if (!(await waitUntil(async () => loadCount > before, timeout))) throw new Error(`load не дождались: ${url}`);
    const state = await evaluate(
      `({ href: location.href, base: location.origin + location.pathname + location.search, ready: document.readyState })`
    );
    const expected = new URL(url);
    const expectedBase = expected.origin + expected.pathname + expected.search;
    const hrefOk = state.href === url || (expected.hash !== "" && state.base === expectedBase);
    if (!hrefOk) throw new Error(`URL не совпал: ${state.href} ≠ ${url}`);
    if (waitExpr && !(await waitFor(waitExpr, timeout))) throw new Error(`waitExpr не дождались: ${waitExpr}`);
    await sleep(100);
  };

  /* Полная загрузка даже когда меняется только hash (иначе gate.js не перезапустится). */
  const navigateFresh = async (path, options = {}) => {
    await send("Page.navigate", { url: "about:blank" });
    await waitUntil(async () => (await evaluate("location.href")) === "about:blank", 4000);
    await sleep(80);
    await navigate(path, options);
  };

  const viewport = async (width, height) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 430 });
    await sleep(80);
  };

  const capture = async (name, expectedWidth, expectedHeight) => {
    const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    const buffer = Buffer.from(result.data, "base64");
    mkdirSync(SHOTS, { recursive: true });
    const file = join(SHOTS, name);
    writeFileSync(file, buffer);
    const width = buffer.readUInt32BE(16);
    const height = buffer.readUInt32BE(20);
    assert(width === expectedWidth, `${name}: ширина ${width} ≠ ${expectedWidth}`);
    assert(height === expectedHeight, `${name}: высота ${height} ≠ ${expectedHeight}`);
    assert(buffer.length >= 10000, `${name}: размер ${buffer.length} < 10000`);
    return { name, width, height, size: buffer.length };
  };

  const storageSnapshot = () =>
    evaluate(`(() => {
      const all = (store) => {
        const keys = [];
        for (let index = 0; index < store.length; index += 1) keys.push(store.key(index));
        return keys.sort().map((key) => [key, store.getItem(key)]);
      };
      return { local: all(localStorage), session: all(sessionStorage) };
    })()`);

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Network.setBlockedURLs", { urls: ["*api.javatime.ru*"] });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER });
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });

  /* G-01: чужой, 390×844, dark */
  await viewport(390, 844);
  await prepare({ stub: "foreign" });
  await navigate("/");
  await check("G-01 чужой 390×844 dark: заглушка, splice/дом/API-объекты скрыты", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const rect = gateEl ? gateEl.getBoundingClientRect() : null;
      const display = (selector) => {
        const el = document.querySelector(selector);
        return el ? getComputedStyle(el).display : null;
      };
      const appRoot = document.getElementById("app");
      return {
        access: html.dataset.access,
        gatePage: html.hasAttribute("data-gate-page"),
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        gateW: rect ? rect.width : null,
        gateH: rect ? rect.height : null,
        splashSeen: window.__splashSeen === true,
        isSplash: html.classList.contains("is-splash"),
        splash: display("#splash"),
        topbar: display(".topbar"),
        app: display(".app"),
        nav: display(".app-nav"),
        footer: display(".footer"),
        appChildren: appRoot ? appRoot.children.length : -1,
        homeHero: Boolean(document.querySelector(".home-hero")),
        splashType: typeof window.__splash,
      };
    })()`);
    assert(value.access === "denied", `access=${value.access}`);
    assert(value.gatePage === true, "нет data-gate-page");
    assert(value.gateDisplay === "flex", `gate display=${value.gateDisplay}`);
    assert(Math.abs(value.gateW - 390) <= 0.5 && Math.abs(value.gateH - 844) <= 0.5, `gate ${value.gateW}×${value.gateH}`);
    assert(value.splashSeen === false && value.isSplash === false, "is-splash появлялся");
    assert(value.splash === "none", `#splash display=${value.splash}`);
    assert(value.topbar === "none", `.topbar display=${value.topbar}`);
    assert(value.app === "none", `.app display=${value.app}`);
    assert(value.nav === "none", `.app-nav display=${value.nav}`);
    assert(value.footer === "none", `.footer display=${value.footer}`);
    assert(value.appChildren === 0, `#app children=${value.appChildren}`);
    assert(value.homeHero === false, ".home-hero отрисован");
    assert(value.splashType === "undefined", `window.__splash=${value.splashType}`);
    const shot = await capture("131-gate-390-dark.png", 390, 844);
    return { ok: true, value: `PNG ${shot.size} Б` };
  });

  /* G-02: чужой, 320×568, dark */
  await viewport(320, 568);
  await prepare({ stub: "foreign" });
  await navigate("/");
  await check("G-02 чужой 320×568 dark: геометрия 320", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const gateStyle = getComputedStyle(gateEl);
      const title = document.querySelector(".gate__title");
      const sub = document.querySelector(".gate__sub");
      const art = document.querySelector(".gate__art");
      const gateRect = gateEl.getBoundingClientRect();
      const titleRect = title.getBoundingClientRect();
      const subRect = sub.getBoundingClientRect();
      return {
        access: html.dataset.access,
        scrollWidth: html.scrollWidth,
        innerWidth: window.innerWidth,
        gateHeight: gateRect.height,
        scrollHeight: html.scrollHeight,
        innerHeight: window.innerHeight,
        padLeft: gateStyle.paddingLeft,
        padRight: gateStyle.paddingRight,
        titleFont: getComputedStyle(title).fontSize,
        subFont: getComputedStyle(sub).fontSize,
        titleHeight: titleRect.height,
        subHeight: subRect.height,
        artWidth: art.getBoundingClientRect().width,
        subBottom: subRect.bottom,
      };
    })()`);
    assert(value.access === "denied", `access=${value.access}`);
    assert(value.scrollWidth <= 320 && value.innerWidth === 320, `scrollWidth=${value.scrollWidth}/${value.innerWidth}`);
    assert(
      Math.abs(value.gateHeight - 568) <= 0.5,
      `gate height=${value.gateHeight}, inner=${value.innerHeight}, scroll=${value.scrollHeight}, art=${value.artWidth}, subBottom=${value.subBottom}`
    );
    assert(value.scrollHeight <= 568, `scrollHeight=${value.scrollHeight}`);
    assert(value.padLeft === "16px" && value.padRight === "16px", `padding ${value.padLeft}/${value.padRight}`);
    assert(value.titleFont === "24px" && value.subFont === "13px", `шрифты ${value.titleFont}/${value.subFont}`);
    assert(Math.abs(value.titleHeight - 50.9) <= 1, `title height=${value.titleHeight}`);
    assert(value.subHeight <= 39, `sub height=${value.subHeight}`);
    assert(Math.abs(value.artWidth - 288) <= 1, `art width=${value.artWidth}`);
    assert(Math.abs(value.subBottom - 546) <= 1, `sub bottom=${value.subBottom}`);
    const shot = await capture("131-gate-320-dark.png", 320, 568);
    return { ok: true, value: `PNG ${shot.size} Б` };
  });

  /* G-03: чужой, 390×844, light */
  await viewport(390, 844);
  await prepare({ stub: "foreign", pre: [LIGHT_THEME] });
  await navigate("/");
  await check("G-03 чужой 390×844 light: цвета, 32/14, заголовок 2 строки", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const title = document.querySelector(".gate__title");
      const sub = document.querySelector(".gate__sub");
      const titleRect = title.getBoundingClientRect();
      const subRect = sub.getBoundingClientRect();
      return {
        access: html.dataset.access,
        theme: html.dataset.theme,
        bg: getComputedStyle(gateEl).backgroundColor,
        titleColor: getComputedStyle(title).color,
        subColor: getComputedStyle(sub).color,
        titleFont: getComputedStyle(title).fontSize,
        subFont: getComputedStyle(sub).fontSize,
        titleHeight: titleRect.height,
        subWidth: subRect.width,
        subHeight: subRect.height,
      };
    })()`);
    assert(value.access === "denied" && value.theme === "light", `access=${value.access}, theme=${value.theme}`);
    assert(value.bg === "rgb(243, 241, 236)", `bg=${value.bg}`);
    assert(value.titleColor === "rgb(25, 28, 32)", `title=${value.titleColor}`);
    assert(value.subColor === "rgb(78, 86, 95)", `sub=${value.subColor}`);
    assert(value.titleFont === "32px" && value.subFont === "14px", `шрифты ${value.titleFont}/${value.subFont}`);
    assert(Math.abs(value.titleHeight - 67.8) <= 1, `title height=${value.titleHeight}`);
    assert(Math.abs(value.subWidth - 350) <= 1 && Math.abs(value.subHeight - 21) <= 0.5, `sub ${value.subWidth}×${value.subHeight}`);
    const shot = await capture("131-gate-390-light.png", 390, 844);
    return { ok: true, value: `PNG ${shot.size} Б` };
  });

  /* G-04: чужой, 320×568, light */
  await viewport(320, 568);
  await prepare({ stub: "foreign", pre: [LIGHT_THEME] });
  await navigate("/");
  await check("G-04 чужой 320×568 light: фон/шрифты/без скролла", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const title = document.querySelector(".gate__title");
      const sub = document.querySelector(".gate__sub");
      return {
        access: html.dataset.access,
        bg: getComputedStyle(gateEl).backgroundColor,
        titleFont: getComputedStyle(title).fontSize,
        subFont: getComputedStyle(sub).fontSize,
        scrollWidth: html.scrollWidth,
        innerWidth: window.innerWidth,
      };
    })()`);
    assert(value.access === "denied", `access=${value.access}`);
    assert(value.bg === "rgb(243, 241, 236)", `bg=${value.bg}`);
    assert(value.titleFont === "24px" && value.subFont === "13px", `шрифты ${value.titleFont}/${value.subFont}`);
    assert(value.scrollWidth <= 320 && value.innerWidth === 320, `scrollWidth=${value.scrollWidth}/${value.innerWidth}`);
    const shot = await capture("131-gate-320-light.png", 320, 568);
    return { ok: true, value: `PNG ${shot.size} Б` };
  });

  /* G-05: сеть — 0 попыток к API за 5 с */
  await viewport(390, 844);
  await prepare({ stub: "foreign" });
  apiRequests.length = 0;
  await navigate("/");
  await sleep(5000);
  await check("G-05 чужой: 0 попыток к api.javatime.ru за 5 с", async () => {
    const resources = await evaluate(
      `performance.getEntriesByType("resource").map((entry) => entry.name).filter((name) => name.includes("api.javatime.ru"))`
    );
    const endpoints = apiRequests.filter((url) => /\/(progress|remind|perf|run)(\b|\/|\?)/.test(url));
    assert(apiRequests.length === 0, `попыток API: ${apiRequests.length} (${apiRequests.slice(0, 3).join(", ")})`);
    assert(endpoints.length === 0, `endpoints: ${endpoints.join(", ")}`);
    assert(Array.isArray(resources) && resources.length === 0, `resource API: ${resources.join(", ")}`);
    return { ok: true, value: "0 попыток, 0 resource" };
  });

  /* G-06: storage */
  await viewport(390, 844);
  await prepare({ stub: "foreign", pre: [PREFILL_STORAGE] });
  await navigate("/");
  const beforeStorage = await storageSnapshot();
  await sleep(5000);
  await check("G-06 чужой: localStorage байт-в-байт, session только вендор/reload", async () => {
    const afterStorage = await storageSnapshot();
    assert(
      JSON.stringify(beforeStorage.local) === JSON.stringify(afterStorage.local),
      `localStorage изменился: ${JSON.stringify(beforeStorage.local)} → ${JSON.stringify(afterStorage.local)}`
    );
    assert(afterStorage.local.length === 2, `localStorage ключей: ${afterStorage.local.length}`);
    const localKeys = afterStorage.local.map(([key]) => key).sort();
    assert(
      localKeys.join(",") === "java-quiz.srs.v1,java-quiz.v1",
      `localStorage ключи: ${localKeys.join(",")}`
    );
    const allowedVendorKeys = ["initParams", "themeParams", "defaultColors", "isFullscreen", "isOrientationLocked"];
    const badSession = afterStorage.session
      .map(([key]) => key)
      .filter((key) => {
        if (key.startsWith("java-quiz.reloaded.")) return false;
        if (!key.startsWith("__telegram__")) return true;
        return !allowedVendorKeys.includes(key.slice("__telegram__".length));
      });
    const progressSession = afterStorage.session
      .map(([key]) => key)
      .filter((key) => /^java-quiz\.(v1|srs\.v1|practice|plan)/.test(key));
    assert(badSession.length === 0, `посторонние sessionStorage: ${badSession.join(", ")}`);
    assert(progressSession.length === 0, `sessionStorage прогресс: ${progressSession.join(", ")}`);

    await prepare({ stub: "foreign" });
    await navigate("/");
    await sleep(600);
    const clean = await storageSnapshot();
    assert(clean.local.length === 0, `пустой storage: local ключей ${clean.local.length}`);
    return { ok: true, value: `local: 2 → ${clean.local.length}` };
  });

  /* G-07: Telegram-хром и инсеты */
  await viewport(390, 844);
  await prepare({ stub: "foreign-insets" });
  await navigate("/");
  const darkChrome = await evaluate(`(() => {
    const gateEl = document.getElementById("gate");
    const style = getComputedStyle(gateEl);
    const calls = window.__gateCalls || {};
    return {
      calls,
      padTop: style.paddingTop,
      padBottom: style.paddingBottom,
      gateTop: getComputedStyle(document.documentElement).getPropertyValue("--gate-top").trim(),
      gateBottom: getComputedStyle(document.documentElement).getPropertyValue("--gate-bottom").trim(),
    };
  })()`);
  await prepare({ stub: "foreign-insets", pre: [LIGHT_THEME] });
  await navigate("/");
  const lightChrome = await evaluate(`(() => {
    const gateEl = document.getElementById("gate");
    const style = getComputedStyle(gateEl);
    const calls = window.__gateCalls || {};
    return {
      header: calls.header,
      padTop: style.paddingTop,
      padBottom: style.paddingBottom,
    };
  })()`);
  await check("G-07 чужой: Telegram-хром ready/expand/цвета, инсеты 125/56", async () => {
    assert(darkChrome.calls.ready === 1, `ready=${darkChrome.calls.ready}`);
    assert(darkChrome.calls.expand === 1, `expand=${darkChrome.calls.expand}`);
    assert(darkChrome.calls.header[0] === "#0d0f12", `header=${darkChrome.calls.header.join(",")}`);
    assert(darkChrome.calls.background[0] === "#0d0f12", `background=${darkChrome.calls.background.join(",")}`);
    assert(darkChrome.calls.bottom[0] === "#0d0f12", `bottom=${darkChrome.calls.bottom.join(",")}`);
    assert(
      darkChrome.calls.back === 0 && darkChrome.calls.main === 0 && darkChrome.calls.close === 0,
      `тронуты Back/Main/Closing: back=${darkChrome.calls.back}, main=${darkChrome.calls.main}, close=${darkChrome.calls.close}`
    );
    assert(darkChrome.padTop === "125px", `padTop=${darkChrome.padTop}`);
    assert(darkChrome.padBottom === "56px", `padBottom=${darkChrome.padBottom}`);
    assert(lightChrome.header[0] === "#f3f1ec", `light header=${lightChrome.header.join(",")}`);
    assert(lightChrome.padTop === "125px" && lightChrome.padBottom === "56px", `light insets ${lightChrome.padTop}/${lightChrome.padBottom}`);
    return { ok: true, value: `top=${darkChrome.padTop}, bottom=${darkChrome.padBottom}` };
  });

  /* G-08: deep links */
  await viewport(390, 844);
  await prepare({ stub: "foreign" });
  await check("G-08 чужой: ?preview/?start/#p не обходят затвор", async () => {
    const paths = ["/?preview=razbor", "/?start=progress", "/#p=abc"];
    const seen = [];
    for (const path of paths) {
      apiRequests.length = 0;
      await navigate(path);
      await sleep(250);
      const value = await evaluate(`(() => {
        const gateEl = document.getElementById("gate");
        const appRoot = document.getElementById("app");
        return {
          access: document.documentElement.dataset.access,
          gate: gateEl ? getComputedStyle(gateEl).display : null,
          appChildren: appRoot ? appRoot.children.length : -1,
        };
      })()`);
      assert(value.access === "denied", `${path}: access=${value.access}`);
      assert(value.gate === "flex", `${path}: gate=${value.gate}`);
      assert(value.appChildren === 0, `${path}: appChildren=${value.appChildren}`);
      assert(apiRequests.length === 0, `${path}: API=${apiRequests.join(",")}`);
      seen.push(`${path}:${value.access}`);
    }
    return { ok: true, value: seen.join(" ") };
  });

  /* G-09: повторный запуск */
  await viewport(390, 844);
  await prepare({ stub: "foreign", pre: [PREFILL_STORAGE] });
  await navigate("/");
  const firstStorage = await storageSnapshot();
  const firstAccess = await evaluate("document.documentElement.dataset.access");
  await navigate("/");
  await check("G-09 чужой: две навигации подряд — заглушка, storage прежний", async () => {
    const secondAccess = await evaluate("document.documentElement.dataset.access");
    const secondStorage = await storageSnapshot();
    assert(firstAccess === "denied" && secondAccess === "denied", `${firstAccess}/${secondAccess}`);
    assert(
      JSON.stringify(firstStorage.local) === JSON.stringify(secondStorage.local),
      `localStorage изменился: ${JSON.stringify(secondStorage.local)}`
    );
    assert(secondStorage.local.length === 2, `local ключей ${secondStorage.local.length}`);
    const gateDisplay = await evaluate(`getComputedStyle(document.getElementById("gate")).display`);
    assert(gateDisplay === "flex", `gate=${gateDisplay}`);
    return { ok: true, value: "denied ×2, storage 2" };
  });

  /* G-10: владелец */
  await viewport(390, 844);
  await prepare({ stub: "owner" });
  await navigate("/");
  await check("G-10 владелец: allowed, главная ≤2,5 с, сплэш по правилам", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const topbar = document.querySelector(".topbar");
      const topbarRect = topbar ? topbar.getBoundingClientRect() : null;
      return {
        access: html.dataset.access,
        gatePage: html.hasAttribute("data-gate-page"),
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        heroAt: window.__heroAt,
        hero: Boolean(document.querySelector(".home-hero")),
        splashSeen: window.__splashSeen === true,
        splashType: typeof window.__splash,
        isSplash: html.classList.contains("is-splash"),
        topbarDisplay: topbar ? getComputedStyle(topbar).display : null,
        topbarVisibility: topbar ? getComputedStyle(topbar).visibility : null,
        topbarHeight: topbarRect ? topbarRect.height : 0,
      };
    })()`);
    assert(value.access === "allowed", `access=${value.access}`);
    assert(value.gatePage === true, "нет data-gate-page");
    assert(value.gateDisplay === "none", `gate display=${value.gateDisplay}`);
    assert(value.hero === true, "home-hero нет");
    assert(typeof value.heroAt === "number" && value.heroAt <= 2500, `heroAt=${value.heroAt}`);
    assert(value.splashType !== "undefined", "window.__splash не определён");
    assert(value.splashSeen === true, "is-splash не выставлялся");
    // ждём завершения сплэша по существующим правилам
    const exited = await waitFor(`!document.documentElement.classList.contains("is-splash")`, 4000);
    assert(exited, "сплэш не завершился");
    const after = await evaluate(`(() => {
      const topbar = document.querySelector(".topbar");
      const rect = topbar.getBoundingClientRect();
      return {
        display: getComputedStyle(topbar).display,
        visibility: getComputedStyle(topbar).visibility,
        height: rect.height,
        isSplash: document.documentElement.classList.contains("is-splash"),
      };
    })()`);
    assert(after.display !== "none" && after.height > 0, `topbar display=${after.display}, h=${after.height}`);
    assert(after.visibility === "visible", `topbar visibility=${after.visibility}`);
    assert(after.isSplash === false, "is-splash остался");
    return { ok: true, value: `heroAt=${Math.round(value.heroAt)} мс` };
  });

  /* G-11: веб-стенд без Telegram на 127.0.0.1 */
  await viewport(390, 844);
  await prepare({ stub: "none" });
  await navigate("/");
  await check("G-11 веб без Telegram на localhost: allowed/старт", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const appRoot = document.getElementById("app");
      return {
        access: html.dataset.access,
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        appChildren: appRoot ? appRoot.children.length : -1,
        hero: Boolean(document.querySelector(".home-hero")),
      };
    })()`);
    assert(value.access === "allowed", `access=${value.access}`);
    assert(value.gateDisplay === "none", `gate=${value.gateDisplay}`);
    assert(value.appChildren > 0 || value.hero, "приложение не стартовало");
    return { ok: true, value: `access=${value.access}, children=${value.appChildren}` };
  });

  /* G-12: gate.js 404 */
  await viewport(390, 844);
  await prepare({ stub: "foreign", gate: "404" });
  await navigate("/");
  await check("G-12 gate.js 404, чужой: fail-open, приложение стартует", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      return {
        hasAccess: html.hasAttribute("data-access"),
        access: html.dataset.access,
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        hero: Boolean(document.querySelector(".home-hero")),
        heroAt: window.__heroAt,
      };
    })()`);
    assert(value.hasAccess === false && value.access === undefined, `data-access=${value.access}`);
    assert(value.gateDisplay === "none", `gate=${value.gateDisplay}`);
    assert(value.hero === true, "home-hero нет");
    assert(typeof value.heroAt === "number" && value.heroAt <= 2500, `heroAt=${value.heroAt}`);
    return { ok: true, value: `нет data-access, heroAt=${Math.round(value.heroAt)}` };
  });

  /* G-13: gate.js бросает исключение */
  await viewport(390, 844);
  await prepare({ stub: "foreign", gate: "throw" });
  await navigate("/");
  await check("G-13 gate.js throw, чужой: fail-open, приложение стартует", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      return {
        hasAccess: html.hasAttribute("data-access"),
        access: html.dataset.access,
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        hero: Boolean(document.querySelector(".home-hero")),
      };
    })()`);
    assert(
      !value.hasAccess || value.access === "fail-open",
      `ожидалось отсутствие атрибута или fail-open, получили ${value.access}`
    );
    assert(value.gateDisplay === "none", `gate=${value.gateDisplay}`);
    assert(value.hero === true, "home-hero нет");
    return { ok: true, value: value.hasAccess ? `access=${value.access}` : "атрибута нет" };
  });

  /* G-14: нет Telegram-объекта, но есть tgWebApp* в URL; вендор заблокирован */
  await viewport(390, 844);
  await prepare({ stub: "none", vendor: "404" });
  await navigateFresh("/#tgWebAppData=test&tgWebAppVersion=8.0&tgWebAppPlatform=ios");
  await check("G-14 нет Telegram-объекта + tgWebApp*: fail-open, старт", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const appRoot = document.getElementById("app");
      return {
        access: html.dataset.access,
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        appChildren: appRoot ? appRoot.children.length : -1,
        hero: Boolean(document.querySelector(".home-hero")),
        telegram: typeof window.Telegram,
      };
    })()`);
    assert(value.telegram === "undefined", `Telegram=${value.telegram}`);
    assert(value.access === "fail-open", `access=${value.access}`);
    assert(value.gateDisplay === "none", `gate=${value.gateDisplay}`);
    assert(value.appChildren > 0 || value.hero, "приложение не стартовало");
    return { ok: true, value: `access=${value.access}` };
  });

  /* G-15: Telegram-контекст без личности (два варианта) */
  await viewport(390, 844);
  await prepare({ stub: "nouser" });
  await navigate("/");
  const noUser = await evaluate(`(() => {
    const html = document.documentElement;
    const gateEl = document.getElementById("gate");
    const appRoot = document.getElementById("app");
    return {
      access: html.dataset.access,
      gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
      appChildren: appRoot ? appRoot.children.length : -1,
      hero: Boolean(document.querySelector(".home-hero")),
    };
  })()`);
  await prepare({ stub: "nouserobj" });
  await navigate("/");
  await check("G-15 Telegram без user/id: fail-open, приложение стартует", async () => {
    const noUnsafe = await evaluate(`(() => {
      const html = document.documentElement;
      const gateEl = document.getElementById("gate");
      const appRoot = document.getElementById("app");
      return {
        access: html.dataset.access,
        gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
        appChildren: appRoot ? appRoot.children.length : -1,
        hero: Boolean(document.querySelector(".home-hero")),
      };
    })()`);
    [["user:null", noUser], ["без initDataUnsafe", noUnsafe]].forEach(([label, value]) => {
      assert(value.access === "fail-open", `${label}: access=${value.access}`);
      assert(value.gateDisplay === "none", `${label}: gate=${value.gateDisplay}`);
      assert(value.appChildren > 0 || value.hero, `${label}: приложение не стартовало`);
    });
    return { ok: true, value: "оба варианта fail-open" };
  });

  /* G-16: владелец + deep links */
  await viewport(390, 844);
  await prepare({ stub: "owner" });
  await check("G-16 владелец + ?preview/#p: allowed, не заглушка", async () => {
    const seen = [];
    for (const path of ["/?preview=razbor", "/#p=abc"]) {
      await navigate(path);
      const value = await evaluate(`(() => {
        const html = document.documentElement;
        const gateEl = document.getElementById("gate");
        const appRoot = document.getElementById("app");
        return {
          access: html.dataset.access,
          gateDisplay: gateEl ? getComputedStyle(gateEl).display : null,
          appChildren: appRoot ? appRoot.children.length : -1,
        };
      })()`);
      assert(value.access === "allowed", `${path}: access=${value.access}`);
      assert(value.gateDisplay === "none", `${path}: gate=${value.gateDisplay}`);
      assert(value.appChildren > 0, `${path}: appChildren=${value.appChildren}`);
      seen.push(`${path}:allowed`);
    }
    return { ok: true, value: seen.join(" ") };
  });

  /* G-17: регрессия docs/design.html */
  await viewport(390, 844);
  await prepare({ stub: "none" });
  await navigate("/docs/design.html");
  await check("G-17 docs/design.html: без маркера, topbar/app-nav видны", async () => {
    const value = await evaluate(`(() => {
      const html = document.documentElement;
      const metric = (selector) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return { display: getComputedStyle(el).display, height: rect.height };
      };
      return {
        gatePage: html.hasAttribute("data-gate-page"),
        gateCount: document.querySelectorAll(".gate").length,
        topbar: metric(".topbar"),
        appNav: metric(".app-nav"),
      };
    })()`);
    assert(value.gatePage === false, "у docs есть data-gate-page");
    assert(value.gateCount === 0, "на docs есть .gate");
    assert(value.topbar && value.topbar.display !== "none" && value.topbar.height > 0, `topbar: ${JSON.stringify(value.topbar)}`);
    assert(value.appNav && value.appNav.display !== "none" && value.appNav.height > 0, `app-nav: ${JSON.stringify(value.appNav)}`);
    return { ok: true, value: `topbar=${value.topbar.height}, nav=${value.appNav.height}` };
  });

  console.log(`\n${passed} / ${passed + failed} сценариев прошло`);
  cleanup();
  process.exit(failed > 0 ? 1 : 0);
};

main().catch((error) => {
  console.error("GATE HEADLESS ERROR:", error.message);
  cleanup();
  process.exit(1);
});
