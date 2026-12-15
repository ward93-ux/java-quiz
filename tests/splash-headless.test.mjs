/* Headless splash «Ось»: geometry 430/390/320, skip, slow, 8s safety,
   handoff, reduced motion. Запуск: node tests/splash-headless.test.mjs */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.SPLASH_PORT || 8214);
const DEBUG_PORT = Number(process.env.SPLASH_DEBUG_PORT || 9337);
const BASE = `http://127.0.0.1:${PORT}`;

const CHROME_CANDIDATES = [
  process.env.CHROME,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((candidate) => existsSync(candidate));
if (!chromePath) {
  console.log("SKIP  Chrome не найден — splash headless пропущен");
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
const profile = mkdtempSync(join(tmpdir(), "jq-splash-"));
const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill("SIGKILL"); } catch {}
  try { server?.kill("SIGKILL"); } catch {}
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });

const startServer = () =>
  new Promise((resolve) => {
    server = createServer((request, response) => {
      const url = new URL(request.url, "http://localhost");
      let filePath = join(ROOT, normalize(decodeURIComponent(url.pathname)));
      if (url.pathname === "/" || url.pathname === "") filePath = join(ROOT, "index.html");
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
const check = async (name, fn) => {
  try {
    const value = await fn();
    const ok = value === true || (typeof value === "object" && value.ok);
    if (ok) {
      passed += 1;
      console.log(`PASS  ${name}${typeof value === "object" ? `  → ${String(value.value).slice(0, 100)}` : ""}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${name}  → ${typeof value === "object" ? String(value.value).slice(0, 180) : "false"}`);
    }
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}  → ${error.message.slice(0, 180)}`);
  }
};

const TELEGRAM_STUB = `(() => {
  /* Тест не должен ходить в боевой API (CORS-ошибка в консоли). */
  const realFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : (input && input.url) || "";
    if (url.includes("api.javatime.ru")) return Promise.reject(new TypeError("api отключён в тесте"));
    return realFetch(input, init);
  };
  const params = new URLSearchParams(location.search);
  const mode = params.get("fake") || "fullscreen";
  if (mode === "pwa") return;
  const full = mode !== "expanded";
  const fake = {
    initData: "query_id=splash-test",
    platform: "ios",
    isExpanded: true,
    isFullscreen: full,
    safeAreaInset: { top: full ? 59 : 0, bottom: 34, left: 0, right: 0 },
    contentSafeAreaInset: { top: full ? 46 : 0, bottom: 0 },
    version: "8.0",
    handlers: {},
    isVersionAtLeast() { return true; },
    requestFullscreen() { this.isFullscreen = true; this.contentSafeAreaInset = { top: 46, bottom: 0 }; this.emit("fullscreenChanged"); },
    exitFullscreen() { this.isFullscreen = false; this.contentSafeAreaInset = { top: 0, bottom: 0 }; this.emit("fullscreenChanged"); },
    ready() {}, expand() {}, disableVerticalSwipes() {},
    setHeaderColor() {}, setBackgroundColor() {}, setBottomBarColor() {},
    onEvent(name, fn) { (this.handlers[name] = this.handlers[name] || []).push(fn); },
    emit(name, arg) { (this.handlers[name] || []).forEach((fn) => fn(arg)); },
    BackButton: { onClick() {}, show() {}, hide() {} },
    HapticFeedback: { impactOccurred() {} },
    MainButton: { setParams() {}, onClick() {}, offClick() {}, show() {}, hide() {}, enable() {}, disable() {}, setText() {} },
    SecondaryButton: { setParams() {}, onClick() {}, offClick() {}, show() {}, hide() {}, enable() {}, disable() {}, setText() {} },
  };
  const tg = {};
  Object.defineProperty(tg, "WebApp", { configurable: true, get() { return fake; }, set() {} });
  Object.defineProperty(window, "Telegram", { configurable: true, get() { return tg; }, set() {} });
  window.__splashFake = {
    fake,
    setInsets(safeTop, contentTop) {
      fake.safeAreaInset = { top: safeTop, bottom: 34, left: 0, right: 0 };
      fake.contentSafeAreaInset = { top: contentTop, bottom: 0 };
      fake.emit("contentSafeAreaChanged");
    },
  };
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
  const consoleErrors = [];
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      consoleErrors.push(message.params.entry.text);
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
      if (await evaluate(expression)) return true;
      await sleep(80);
    }
    return false;
  };
  const viewport = async (width, height) => {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width <= 430 });
    await sleep(100);
  };
  const navigate = async (query, waitExpression = "!!window.__splash") => {
    const url = `${BASE}/${query}`;
    await send("Page.navigate", { url });
    await waitFor(
      `location.href === ${JSON.stringify(url)} && document.readyState === "complete"`,
      8000
    );
    await waitFor(waitExpression, 8000);
    await sleep(150);
  };
  let freshSeq = 0;
  const reloadSplash = async (query = "?splash=start", hold = true) => {
    freshSeq += 1;
    const sep = query.includes("?") ? "&" : "?";
    const url = `${BASE}/${query}${sep}fresh=${Date.now()}-${freshSeq}`;
    await send("Page.navigate", { url });
    await waitFor(
      `location.href === ${JSON.stringify(url)} && document.readyState === "complete"`,
      8000
    );
    const wait = hold
      ? "!!window.__splash && window.__splash.state().active && window.__splash.state().hold"
      : "!!window.__splash";
    let ready = await waitFor(wait, 8000);
    if (!ready) {
      await send("Page.reload", { ignoreCache: true });
      ready = await waitFor(wait, 8000);
    }
    if (!ready) throw new Error(`splash не инициализирован: ${query}`);
    await sleep(120);
  };
  const splashRect = (selector) =>
    evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    })()`);

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: TELEGRAM_STUB });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__cls = 0;
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!entry.hadRecentInput) window.__cls += entry.value;
          }
        }).observe({ type: "layout-shift", buffered: true });
      } catch (error) {}
    })();`,
  });

  const sizes = [
    /* Кегли после #121: .sp-title — fs-48 на 430/390 и fs-40 на 320. */
    { width: 430, height: 932, pad: 24, mk: 96, title: 48, axisRight: 382 },
    { width: 390, height: 844, pad: 22, mk: 92, title: 48, axisRight: 346 },
    { width: 320, height: 568, pad: 20, mk: 80, title: 40, axisRight: 280 },
  ];

  for (const size of sizes) {
    await viewport(size.width, size.height);
    await navigate("?splash=start");
    await sleep(500);
    await check(`${size.width}: A2 line, no name, mark ${size.mk}, title ${size.title}`, async () => {
      const value = await evaluate(`(() => {
        const splash = document.getElementById('splash');
        const style = getComputedStyle(splash);
        const mark = document.querySelector('.sp-mark--hero').getBoundingClientRect();
        const axis = document.querySelector('.sp-axis').getBoundingClientRect();
        const tick = document.querySelector('.sp-endtick').getBoundingClientRect();
        const ver = document.querySelector('.sp-endver');
        const title = getComputedStyle(document.querySelector('.sp-title')).fontSize;
        const app = getComputedStyle(document.querySelector('.app')).visibility;
        return {
          hidden: splash.hidden,
          display: style.display,
          z: style.zIndex,
          top: style.paddingTop,
          left: style.paddingLeft,
          bottom: style.paddingBottom,
          mark: { x: mark.x, y: mark.y, w: mark.width, h: mark.height },
          axis: { x: axis.x, right: axis.right, h: axis.height },
          tick: { x: tick.x, h: tick.height },
          noName: !document.querySelector('.sp-name'),
          noJava: !document.getElementById('splash').textContent.includes('Java'),
          ver: ver.textContent,
          title,
          footer: document.querySelector('.footer__version').textContent,
          app,
          scroll: document.documentElement.scrollWidth,
          inner: window.innerWidth,
        };
      })()`);
      return {
        ok: !value.hidden && value.display === "flex" && value.z === "90" &&
          value.top === "105px" && value.left === `${size.pad}px` && value.bottom === "34px" &&
          Math.abs(value.mark.x - size.pad) <= 0.5 && Math.abs(value.mark.w - size.mk) <= 0.5 &&
          Math.abs(value.mark.h - size.mk) <= 0.5 && Math.abs(value.axis.x) <= 0.5 &&
          Math.abs(value.axis.right - size.axisRight) <= 0.5 && Math.abs(value.axis.h - 1.5) <= 0.5 &&
          Math.abs(value.tick.x - (size.width - size.pad - 1)) <= 0.5 && Math.abs(value.tick.h - 11) <= 0.5 &&
          value.noName && value.noJava &&
          value.ver === value.footer && value.title === `${size.title}px` &&
          value.app === "hidden" && value.scroll <= value.inner,
        value: JSON.stringify(value),
      };
    });

    await check(`${size.width}: top не читает --jq-top и не двигается 500 мс`, async () => {
      const before = await evaluate("getComputedStyle(document.getElementById('splash')).paddingTop");
      await evaluate("document.documentElement.style.setProperty('--jq-top', '300px')");
      await sleep(500);
      const after = await evaluate("getComputedStyle(document.getElementById('splash')).paddingTop");
      return { ok: before === "105px" && after === "105px", value: `${before} → ${after}` };
    });

    await check(`${size.width}: slow/safety state, no h-scroll, CLS ≤ 0.01`, async () => {
      const value = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth, cls: window.__cls || 0 })");
      return { ok: value.scroll <= value.inner && value.cls <= 0.01, value: `${value.scroll}/${value.inner}, cls=${value.cls.toFixed(4)}` };
    });
  }

  await viewport(430, 932);
  await navigate("?splash=start&fake=expanded");
  await check("expanded: top 0, app hidden, mark 96", async () => {
    const value = await evaluate(`({
      top: getComputedStyle(document.getElementById('splash')).paddingTop,
      mk: document.querySelector('.sp-mark--hero').getBoundingClientRect().width,
      app: getComputedStyle(document.querySelector('.app')).visibility,
      mode: document.documentElement.dataset.splashTop,
    })`);
    return { ok: value.top === "0px" && value.mk === 96 && value.app === "hidden" && value.mode === "expanded", value: JSON.stringify(value) };
  });

  await navigate("?splash=start&fake=pwa");
  await check("pwa: top env (0 в headless), app hidden", async () => {
    const value = await evaluate(`({
      top: getComputedStyle(document.getElementById('splash')).paddingTop,
      mode: document.documentElement.dataset.splashTop,
      app: getComputedStyle(document.querySelector('.app')).visibility,
    })`);
    return { ok: value.top === "0px" && value.mode === "pwa" && value.app === "hidden", value: JSON.stringify(value) };
  });

  await viewport(430, 932);
  await reloadSplash("?splash=slow");
  await sleep(750);
  await check("slow: >600 → «готовим интерфейс», без спиннера", async () => {
    const value = await evaluate(`(() => {
      const splash = document.getElementById('splash');
      const status = getComputedStyle(document.querySelector('.sp-status'));
      const hint = getComputedStyle(document.querySelector('.sp-hint'));
      return {
        slow: splash.classList.contains('is-slow'),
        status: status.opacity,
        hint: hint.opacity,
        spinner: !!document.querySelector('.spinner, [class*=spin]'),
        state: window.__splash.state(),
      };
    })()`);
    return {
      ok: value.slow && value.status === "1" && value.hint === "0" && !value.spinner && value.state.slow === true,
      value: JSON.stringify(value),
    };
  });

  await reloadSplash("?splash=start");
  const handoffBefore = await evaluate(`(() => ({
    out: document.getElementById('splash').classList.contains('is-out'),
    appVisible: getComputedStyle(document.querySelector('.app')).visibility,
    isSplash: document.documentElement.classList.contains('is-splash'),
  }))()`);
  await evaluate("window.__splash.exit()");
  await waitFor("document.getElementById('splash').classList.contains('is-out')", 2500);
  await sleep(80);
  await check("handoff: app visible, is-out, scale 24/96, target brandline", async () => {
    const value = await evaluate(`(() => {
      const mark = document.querySelector('.sp-mark--hero');
      const target = document.querySelector('.h2-brandline__mark').getBoundingClientRect();
      const splash = document.getElementById('splash');
      return {
        out: splash.classList.contains('is-out'),
        app: getComputedStyle(document.querySelector('.app')).visibility,
        isSplash: document.documentElement.classList.contains('is-splash'),
        hs: mark.style.getPropertyValue('--hs'),
        hx: mark.style.getPropertyValue('--hx'),
        hy: mark.style.getPropertyValue('--hy'),
        target: { x: target.x, y: target.y, w: target.width },
      };
    })()`);
    return {
      ok: handoffBefore.out === false && handoffBefore.appVisible === "hidden" && handoffBefore.isSplash === true &&
        value.out && value.app === "visible" && !value.isSplash &&
        Math.abs(Number(value.hs) - 24 / 96) < 0.001 && value.target.w === 24,
      value: JSON.stringify({ before: handoffBefore, after: value }),
    };
  });
  await sleep(350);
  await check("exit done: splash hidden, app visible, scrollY восстановлен", async () => {
    const value = await evaluate(`({
      hidden: document.getElementById('splash').hidden,
      isSplash: document.documentElement.classList.contains('is-splash'),
      lock: document.body.classList.contains('is-splash-lock'),
      app: getComputedStyle(document.querySelector('.app')).visibility,
      scrollY: window.scrollY,
    })`);
    return { ok: value.hidden && !value.isSplash && !value.lock && value.app === "visible" && value.scrollY === 0, value: JSON.stringify(value) };
  });

  await check("SPA: splash не перезапускается", async () => {
    await evaluate("document.querySelector('.route-row[data-lecture=\"0\"]').click()");
    await sleep(300);
    const value = await evaluate(`({
      screen: document.body.dataset.screen,
      hidden: document.getElementById('splash').hidden,
      isSplash: document.documentElement.classList.contains('is-splash'),
    })`);
    return { ok: value.screen === "lecture" && value.hidden && !value.isSplash, value: JSON.stringify(value) };
  });

  await evaluate("history.replaceState(null, '', '/')");
  await reloadSplash("?splash=exit", false);
  await waitFor("document.getElementById('splash').hidden", 5000);
  await check("auto exit: min 1300, ready→T-stable, splash скрыт, app виден", async () => {
    const value = await evaluate(`({
      hidden: document.getElementById('splash').hidden,
      isSplash: document.documentElement.classList.contains('is-splash'),
      lock: document.body.classList.contains('is-splash-lock'),
      app: getComputedStyle(document.querySelector('.app')).visibility,
      finished: window.__splash.state().finished,
      elapsed: performance.now() - window.__splash.state().startedAt,
    })`);
    return {
      ok: value.hidden && !value.isSplash && !value.lock && value.app === "visible" &&
        value.finished && value.elapsed >= 1295,
      value: JSON.stringify(value),
    };
  });

  // skip-флаги
  const skips = [
    "?splash=off",
    "?smoke=1",
    "?css-baseline=1",
    "?preview=razbor",
    "?start=progress",
  ];
  for (const query of skips) {
    await navigate(query, "!!window.__splash && !!document.getElementById('app')?.children.length");
    await check(`skip ${query}: splash скрыт, app виден, API есть`, async () => {
      const value = await evaluate(`({
        hidden: document.getElementById('splash').hidden,
        isSplash: document.documentElement.classList.contains('is-splash'),
        lock: document.body.classList.contains('is-splash-lock'),
        app: getComputedStyle(document.querySelector('.app')).visibility,
      })`);
      return { ok: value.hidden && !value.isSplash && !value.lock && value.app === "visible", value: JSON.stringify(value) };
    });
  }

  await evaluate("window.__splash.exit()");

  await navigate("", "!!document.querySelector('.home-hero')");
  await evaluate("history.replaceState({ screen: 'practice' }, '', '/')");
  await send("Page.reload", { ignoreCache: true });
  await sleep(700);
  await waitFor("!!window.__splash && !!document.querySelector('.app')?.children.length", 8000);
  await sleep(150);
  await check("skip non-home history.state.screen", async () => {
    const value = await evaluate(`({
      hidden: document.getElementById('splash').hidden,
      isSplash: document.documentElement.classList.contains('is-splash'),
      app: getComputedStyle(document.querySelector('.app')).visibility,
    })`);
    return { ok: value.hidden && !value.isSplash && value.app === "visible", value: JSON.stringify(value) };
  });

  // reduced motion
  await evaluate("history.replaceState(null, '', '/')");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await reloadSplash("?splash=exit", false);
  await waitFor("document.getElementById('splash').hidden", 5000);
  await check("reduced: min 1300, exit 0, без is-out, app visible", async () => {
    await evaluate("window.__splash.exit(); window.__splash.exit()");
    const value = await evaluate(`({
      hidden: document.getElementById('splash').hidden,
      out: document.getElementById('splash').classList.contains('is-out'),
      app: getComputedStyle(document.querySelector('.app')).visibility,
      transition: getComputedStyle(document.querySelector('.sp-mark--hero')).transitionDuration,
      finished: window.__splash.state().finished,
      elapsed: performance.now() - window.__splash.state().startedAt,
    })`);
    return {
      ok: value.hidden && !value.out && value.app === "visible" && value.transition === "0s" &&
        value.finished && value.elapsed >= 1295,
      value: JSON.stringify(value),
    };
  });
  await send("Emulation.setEmulatedMedia", { features: [] });

  // safety 8s: hold, appReady ignored
  await evaluate("history.replaceState(null, '', '/')");
  await reloadSplash("?splash=start");
  await sleep(8600);
  await check("safety 8s: splash скрыт без handoff, app виден", async () => {
    const value = await evaluate(`({
      hidden: document.getElementById('splash').hidden,
      isSplash: document.documentElement.classList.contains('is-splash'),
      lock: document.body.classList.contains('is-splash-lock'),
      app: getComputedStyle(document.querySelector('.app')).visibility,
      finished: window.__splash.state().finished,
    })`);
    return { ok: value.hidden && !value.isSplash && !value.lock && value.app === "visible" && value.finished, value: JSON.stringify(value) };
  });

  await check("консоль без ошибок", () => {
    const appErrors = consoleErrors.filter((text) => !/net::ERR_|Failed to load resource/.test(text));
    return { ok: appErrors.length === 0, value: appErrors.slice(0, 2).join("; ") || "чисто" };
  });

  console.log(`\n${passed} / ${passed + failed} проверок прошло`);
  cleanup();
  process.exit(failed > 0 ? 1 : 0);
};

main().catch((error) => {
  console.error("SPLASH HEADLESS ERROR:", error.message);
  cleanup();
  process.exit(1);
});
