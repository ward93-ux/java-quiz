/* Headless H2: home/lecture/progress — brandline, pult, entry, 430/390/320.
   Запуск: node tests/h2-headless.test.mjs
   Требуется Chrome/Chromium. Не входит в npm test: там нет браузера. */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PORT = Number(process.env.H2_PORT || 8213);
const DEBUG_PORT = Number(process.env.H2_DEBUG_PORT || 9336);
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
  console.log("SKIP  Chrome не найден — H2 headless пропущен");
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
const profile = mkdtempSync(join(tmpdir(), "jq-h2-"));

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

const CONSOLE_ERRORS = [];

let passed = 0;
let failed = 0;
const check = async (name, fn) => {
  try {
    const value = await fn();
    const ok = value === true || (typeof value === "object" && value.ok);
    if (ok) {
      passed += 1;
      console.log(`PASS  ${name}${typeof value === "object" ? `  → ${String(value.value).slice(0, 90)}` : ""}`);
    } else {
      failed += 1;
      console.log(`FAIL  ${name}  → ${typeof value === "object" ? String(value.value).slice(0, 160) : "false"}`);
    }
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}  → ${error.message.slice(0, 160)}`);
  }
};

const TELEGRAM_STUB = `(() => {
  const fake = {
    initData: "query_id=h2-test",
    platform: "ios",
    isExpanded: true,
    isFullscreen: true,
    safeAreaInset: { top: 59, bottom: 34, left: 0, right: 0 },
    contentSafeAreaInset: { top: 46, bottom: 0 },
    version: "8.0",
    handlers: {},
    requests: 0,
    exits: 0,
    isVersionAtLeast() { return true; },
    requestFullscreen() {
      this.requests += 1;
      this.isFullscreen = true;
      this.contentSafeAreaInset = { top: 46, bottom: 0 };
      this.emit("fullscreenChanged");
    },
    exitFullscreen() {
      this.exits += 1;
      this.isFullscreen = false;
      this.contentSafeAreaInset = { top: 0, bottom: 0 };
      this.emit("fullscreenChanged");
    },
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
  Object.defineProperty(tg, "WebApp", {
    configurable: true,
    get() { return fake; },
    set() {},
  });
  Object.defineProperty(window, "Telegram", {
    configurable: true,
    get() { return tg; },
    set() {},
  });
  window.__h2 = {
    fake,
    setFullscreen(value) {
      fake.isFullscreen = value;
      fake.contentSafeAreaInset = value ? { top: 46, bottom: 0 } : { top: 0, bottom: 0 };
      fake.emit("fullscreenChanged");
    },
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

  if (!(await waitForHttp(`http://127.0.0.1:${DEBUG_PORT}/json/version`))) {
    throw new Error("Chrome не запустился");
  }
  const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)).json();
  const page =
    targets.find((target) => target.type === "page" && target.url === "about:blank") ||
    targets.find((target) => target.type === "page");
  if (!page) throw new Error("нет страницы для теста");

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let lastId = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(JSON.stringify(message.error))) : resolve(message.result);
    } else if (message.method === "Log.entryAdded" && message.params.entry.level === "error") {
      CONSOLE_ERRORS.push(message.params.entry.text);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      lastId += 1;
      pending.set(lastId, { resolve, reject });
      ws.send(JSON.stringify({ id: lastId, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(`EXPR: ${expression} | ${JSON.stringify(result.exceptionDetails).slice(0, 300)}`);
    }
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
    await send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: width <= 430,
    });
    await evaluate("window.dispatchEvent(new Event('resize'))");
    await sleep(120);
  };
  const rect = (selector) =>
    evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
    })()`);
  const css = (selector, prop) =>
    evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue(${JSON.stringify(prop)})`);
  const clickAt = async (selector) => {
    const point = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: "center" });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: Math.max(8, Math.min(r.y + r.height / 2, window.innerHeight - 90)) };
    })()`);
    if (!point) return false;
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await sleep(350);
    return true;
  };

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: TELEGRAM_STUB });

  await viewport(430, 932);
  await send("Page.navigate", { url: `${BASE}/?splash=off` });
  await evaluate("localStorage.clear()");
  await send("Page.reload", { ignoreCache: true });
  const h2Ready = await waitFor("!!document.querySelector('[data-h2-brandline]') && document.documentElement.classList.contains('is-h2')", 8000);
  if (!h2Ready) throw new Error("H2 не включился (home)");
  await sleep(400);
  await evaluate("window.scrollTo(0, 0)");
  await sleep(80);

  await check("430: html.is-h2, topbar display:none, entry скрыт", async () => {
    const h2 = await evaluate("document.documentElement.classList.contains('is-h2')");
    const topbar = await css(".topbar", "display");
    const entry = await evaluate("document.getElementById('topbar-entry').hidden");
    return { ok: h2 && topbar === "none" && entry === true, value: `h2=${h2}, topbar=${topbar}, entryHidden=${entry}` };
  });

  await check("430: brandline 32, mark 24 y=T+4, wordmark 9", async () => {
    const brand = await rect(".h2-brandline");
    const mark = await rect(".h2-brandline__mark");
    const word = await css(".h2-brandline__word", "font-size");
    const tone = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--jq-top').trim()");
    return {
      ok: brand && brand.h === 32 && brand.x === 16 && brand.y === 105 &&
        mark && mark.w === 24 && mark.h === 24 && mark.x === 16 && mark.y === 109 &&
        word === "9px" && tone === "105px",
      value: `brand=${JSON.stringify(brand)}, mark=${JSON.stringify(mark)}, word=${word}, T=${tone}`,
    };
  });

  await check("430: content top T=105, --topbar-h=137, hero T+40", async () => {
    const pad = await css(".app", "padding-top");
    const contentTop = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim()");
    const topbarH = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim()");
    const hero = await rect(".home-hero");
    return {
      ok: pad === "105px" && contentTop === "105px" && topbarH === "137px" && hero && hero.y === 145,
      value: `pad=${pad}, contentTop=${contentTop}, topbarH=${topbarH}, heroY=${hero && hero.y}`,
    };
  });

  await check("430: brandline controls right, 32 visual/44 hit, no pult/exit", async () => {
    const brand = await rect(".h2-brandline");
    const controls = await rect(".h2-brandline__controls");
    const theme = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      const r = btn.getBoundingClientRect();
      const slot = btn.parentElement.getBoundingClientRect();
      return {
        slot: btn.parentElement.dataset.h2Slot,
        hit: { w: r.width, h: r.height },
        visual: { w: slot.width, h: slot.height },
        icons: [...btn.querySelectorAll('[data-theme-icon]')].length,
        pref: btn.dataset.pref,
      };
    })()`);
    const cloud = await evaluate(`(() => {
      const badge = document.getElementById('cloud-badge');
      const r = badge.getBoundingClientRect();
      const slot = badge.parentElement.getBoundingClientRect();
      return {
        slot: badge.parentElement.dataset.h2Slot,
        layers: badge.querySelectorAll('.cloud-badge__layer').length,
        size: r.width,
        visual: slot.width,
        dots: document.querySelectorAll('.cloud-dot').length,
      };
    })()`);
    const pult = await evaluate("!!document.querySelector('.h2-pult')");
    const exit = await evaluate("!!document.querySelector('[data-action=exit-fullscreen], .h2-compact__exit')");
    return {
      ok: brand && brand.h === 32 && controls && controls.h === 32 &&
        Math.abs(controls.right - brand.right) <= 1 &&
        theme.slot === "theme" && theme.hit.w === 44 && theme.hit.h === 44 &&
        theme.visual.w === 32 && theme.visual.h === 32 && theme.icons === 3 &&
        cloud.slot === "cloud" && cloud.layers === 5 && cloud.size === 44 &&
        cloud.visual === 32 && cloud.dots === 0 && !pult && !exit,
      value: `brand=${JSON.stringify(brand)}, controls=${JSON.stringify(controls)}, theme=${JSON.stringify(theme)}, cloud=${JSON.stringify(cloud)}, pult=${pult}, exit=${exit}`,
    };
  });

  await check("430: нет горизонтального скролла", async () => {
    const value = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })");
    return { ok: value.scroll <= value.inner, value: `${value.scroll}/${value.inner}` };
  });

  await check("430: entry скрыт в fullscreen, exit-кнопок нет", async () => {
    const entry = await evaluate("document.getElementById('topbar-entry').hidden");
    const exit = await evaluate("!!document.querySelector('[data-action=exit-fullscreen], .h2-compact__exit')");
    return { ok: entry === true && !exit, value: `entryHidden=${entry}, exit=${exit}` };
  });

  const layoutSnapshot = () => evaluate(`(() => {
    const box = (sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    const btn = document.getElementById('theme-btn').getBoundingClientRect();
    const icon = document.getElementById('theme-btn').querySelector('[data-theme-icon="auto"]').getBoundingClientRect();
    return {
      brand: box('.h2-brandline'), controls: box('.h2-brandline__controls'),
      theme: box('.h2-slot--theme'), cloud: box('.h2-slot--cloud'),
      word: box('.h2-brandline__word'), mark: box('.h2-brandline__mark'),
      button: [Math.round(btn.x), Math.round(btn.y), Math.round(btn.width), Math.round(btn.height)],
      iconLeft: Math.round(icon.left * 10) / 10,
      scroll: document.documentElement.scrollWidth,
    };
  })()`);

  await check("brandline theme: in-flow label reveal, icon +4, layout не сдвигается", async () => {
    const beforePref = await evaluate("document.getElementById('theme-btn').dataset.pref");
    const before = await layoutSnapshot();
    await evaluate("document.getElementById('theme-btn').click()");
    await sleep(100);
    const changingSoon = await evaluate("document.documentElement.classList.contains('is-theme-changing')");
    await sleep(200);
    const after = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      const label = btn.querySelector('.theme-btn__text');
      const icon = btn.querySelector('[data-theme-icon="light"]');
      const lr = label.getBoundingClientRect();
      const ir = icon.getBoundingClientRect();
      const br = btn.getBoundingClientRect();
      const text = getComputedStyle(label);
      const code = getComputedStyle(btn);
      return {
        pref: btn.dataset.pref,
        aria: btn.getAttribute('aria-label'),
        slot: btn.parentElement.dataset.h2Slot,
        stored: localStorage.getItem('java-quiz.theme.v1'),
        reveal: btn.classList.contains('is-reveal'),
        text: label.textContent,
        opacity: text.opacity,
        position: text.position,
        gridColumn: text.gridColumnStart,
        label: { left: lr.left, right: lr.right, w: lr.width },
        icon: { left: ir.left, opacity: getComputedStyle(icon).opacity },
        button: { left: br.left, right: br.right, w: br.width, h: br.height },
        color: code.transitionDuration,
        labelTransition: text.transitionDuration,
        iconTransition: getComputedStyle(icon).transitionDuration,
        changing: document.documentElement.classList.contains('is-theme-changing'),
        scroll: document.documentElement.scrollWidth,
      };
    })()`);
    const afterLayout = await layoutSnapshot();
    const fixed = ["brand","controls","theme","cloud","word","mark"].every(
      (key) => JSON.stringify(before[key]) === JSON.stringify(afterLayout[key])
    );
    const iconShift = after.icon.left - before.iconLeft;
    const grows = after.button.w > before.button[2] && after.button.h === 44 &&
      Math.abs(after.button.right - before.button[0] - before.button[2]) <= 1;
    await sleep(1300);
    const hidden = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      const label = btn.querySelector('.theme-btn__text');
      const icon = btn.querySelector('[data-theme-icon="light"]');
      const br = btn.getBoundingClientRect();
      return {
        noReveal: !btn.classList.contains('is-reveal'),
        opacity: getComputedStyle(label).opacity,
        width: br.width,
        iconLeft: icon.getBoundingClientRect().left,
      };
    })()`);
    return {
      ok: after.pref !== beforePref && after.pref === "light" && after.aria.includes("Тема:") &&
        after.slot === "theme" && typeof after.stored === "string" && after.reveal &&
        after.text === "свет" && parseFloat(after.opacity) > 0.9 && hidden.noReveal &&
        parseFloat(hidden.opacity) < 0.1 && Math.abs(hidden.width - 44) <= 1 &&
        after.position === "static" && after.gridColumn === "1" &&
        after.label.right <= after.icon.left - 4 && after.label.left < before.theme[0] &&
        Math.abs(iconShift - 4) <= 1 && grows && fixed &&
        changingSoon && after.color.includes("0.18s") &&
        after.labelTransition.includes("0.18s") && after.labelTransition.includes("0.12s") &&
        after.iconTransition.includes("0.15s") && after.iconTransition.includes("0.18s") &&
        after.icon.opacity === "1" && after.scroll <= 430,
      value: JSON.stringify({ before, after, afterLayout, fixed, iconShift, grows, changingSoon, hidden }),
    };
  });

  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await check("brandline theme reduced: label instant, без анимации", async () => {
    await evaluate("document.getElementById('theme-btn').click()");
    await sleep(30);
    const value = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      const label = btn.querySelector('.theme-btn__text');
      return {
        reveal: btn.classList.contains('is-reveal'),
        text: label.textContent,
        opacity: getComputedStyle(label).opacity,
        transition: getComputedStyle(label).transitionDuration,
        changing: document.documentElement.classList.contains('is-theme-changing'),
      };
    })()`);
    await sleep(1000);
    await send("Emulation.setEmulatedMedia", { features: [] });
    return {
      ok: value.reveal && value.text === "тьма" && value.opacity === "1" &&
        value.transition.split(",").every((part) => part.trim() === "0s") && !value.changing,
      value: JSON.stringify(value),
    };
  });

  // Выход в expanded: topbar/entry, theme/cloud назад
  await evaluate("window.__h2.setFullscreen(false)");
  const expandedReady = await waitFor("!document.documentElement.classList.contains('is-h2')", 5000);
  await sleep(200);
  await check("exit → expanded: topbar, entry, theme/cloud в шапке", async () => {
    const topbar = await css(".topbar", "display");
    const entry = await evaluate("document.getElementById('topbar-entry').hidden");
    const entryRect = await rect("#topbar-entry");
    const themeParent = await evaluate("document.getElementById('theme-btn').parentElement.className");
    const cloudParent = await evaluate("document.getElementById('cloud-badge').parentElement.className");
    const brand = await css(".h2-brandline", "display");
    return {
      ok: expandedReady && topbar !== "none" && entry === false && entryRect && entryRect.w === 44 &&
        themeParent.includes("topbar__right") && cloudParent.includes("topbar__right") && brand === "none",
      value: `topbar=${topbar}, entry=${entry && entryRect && entryRect.w}, theme=${themeParent}, cloud=${cloudParent}, brand=${brand}`,
    };
  });

  await sleep(1100); // подпись темы (is-reveal) сворачивается за 1 с
  await check("expanded: entry 44, order entry→theme→cloud, 128 px", async () => {
    const value = await evaluate(`(() => {
      const right = document.querySelector('.topbar__right');
      const ids = [...right.children].map((el) => el.id || el.className);
      const entry = document.getElementById('topbar-entry').getBoundingClientRect();
      const theme = document.getElementById('theme-btn').getBoundingClientRect();
      const cloud = document.getElementById('cloud-badge').getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(right).columnGap || getComputedStyle(right).gap) || 0;
      return { ids, width: entry.width + theme.width + cloud.width + 2 * gap, entry: entry.width };
    })()`);
    return {
      ok: value.entry === 44 && value.width === 128 &&
        value.ids.indexOf("topbar-entry") < value.ids.indexOf("theme-btn") &&
        value.ids.indexOf("theme-btn") < value.ids.indexOf("cloud-badge"),
      value: JSON.stringify(value),
    };
  });

  await viewport(320, 568);
  await check("320 expanded: entry + theme + cloud без h-скролла", async () => {
    const value = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })");
    const entry = await rect("#topbar-entry");
    return { ok: value.scroll <= value.inner && entry && entry.w === 44, value: `${value.scroll}/${value.inner}, entry=${entry && entry.w}` };
  });

  await check("320 editor: entry 44 + condition + gap = 130, без h-скролла", async () => {
    const value = await evaluate(`(() => {
      document.body.classList.add('is-code-mode');
      document.querySelector('.topbar').classList.add('is-editor');
      const condition = document.getElementById('topbar-condition');
      condition.hidden = false;
      const right = document.querySelector('.topbar__right');
      const entry = document.getElementById('topbar-entry').getBoundingClientRect();
      const cond = condition.getBoundingClientRect();
      const theme = getComputedStyle(document.getElementById('theme-btn')).display;
      const cloud = getComputedStyle(document.getElementById('cloud-badge')).display;
      const gap = parseFloat(getComputedStyle(right).columnGap || getComputedStyle(right).gap) || 0;
      return {
        entry: entry.width,
        condition: cond.width,
        gap,
        sum: entry.width + cond.width + gap,
        theme,
        cloud,
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      };
    })()`);
    await evaluate(`(() => {
      document.body.classList.remove('is-code-mode');
      document.querySelector('.topbar').classList.remove('is-editor');
      document.getElementById('topbar-condition').hidden = true;
    })()`);
    return {
      ok: value.entry === 44 && value.theme === "none" && value.cloud === "none" &&
        Math.abs(value.sum - 130) <= 1 && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

  // Клик entry → fullscreen, H2
  await evaluate("document.getElementById('topbar-entry').click()");
  const entered = await waitFor("document.documentElement.classList.contains('is-h2')", 5000);
  await sleep(250);
  await check("entry click → H2, entry скрыт, один request", async () => {
    const value = await evaluate(`({
      h2: document.documentElement.classList.contains('is-h2'),
      entry: document.getElementById('topbar-entry').hidden,
      requests: window.__h2.fake.requests || 0,
      exits: window.__h2.fake.exits || 0,
      state: document.documentElement.dataset.tgFullscreen,
    })`);
    return {
      ok: entered && value.h2 && value.entry === true && value.state === "fullscreen" && value.requests === 1 && value.exits === 0,
      value: JSON.stringify(value),
    };
  });

  const sizes = [
    { width: 390, height: 844, safe: 47, content: 46, x: 16, T: 93 },
    { width: 320, height: 568, safe: 20, content: 46, x: 12, T: 66 },
  ];
  for (const size of sizes) {
    await viewport(size.width, size.height);
    await evaluate(`window.__h2.setInsets(${size.safe}, ${size.content})`);
    await sleep(200);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(60);
    await check(`${size.width}: T=${size.T}, brandline x=${size.x}, controls right, no pult`, async () => {
      const brand = await rect(".h2-brandline");
      const controls = await rect(".h2-brandline__controls");
      const theme = await evaluate("document.getElementById('theme-btn').parentElement.dataset.h2Slot");
      const cloud = await evaluate("document.getElementById('cloud-badge').parentElement.dataset.h2Slot");
      const pult = await evaluate("!!document.querySelector('.h2-pult')");
      const topbarH = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim()");
      const scroll = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })");
      return {
        ok: brand && Math.abs(brand.y - size.T) <= 1 && Math.abs(brand.x - size.x) <= 1 &&
          controls && Math.abs(controls.right - brand.right) <= 1 &&
          theme === "theme" && cloud === "cloud" && !pult &&
          topbarH === `${size.T + 32}px` && scroll.scroll <= scroll.inner,
        value: `brand=${JSON.stringify(brand)}, controlsRight=${controls && controls.right}, theme=${theme}, cloud=${cloud}, pult=${pult}, topbarH=${topbarH}, scroll=${scroll.scroll}/${scroll.inner}`,
      };
    });
  }

  // Lecture/progress: перенос theme/cloud узлов между рендерами и плут в карточке/stats.
  await viewport(430, 932);
  await evaluate("window.__h2.setInsets(59, 46)");
  await sleep(150);
  await evaluate("window.scrollTo(0, 0)");
  await evaluate("document.querySelector(\".route-row[data-lecture='0']\").click()");
  await waitFor("!!document.querySelector('.lecture-screen')", 5000);
  await sleep(200);
  await check("lecture H2: brandline first, controls right, no pult, topbar none", async () => {
    const value = await evaluate(`(() => {
      const screen = document.querySelector('.lecture-screen');
      const brand = screen.querySelector('.h2-brandline');
      return {
        h2: document.documentElement.classList.contains('is-h2'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        first: Boolean(brand && screen.firstElementChild === brand),
        pult: Boolean(document.querySelector('.h2-pult')),
        theme: document.getElementById('theme-btn').parentElement.dataset.h2Slot,
        cloud: document.getElementById('cloud-badge').parentElement.dataset.h2Slot,
        contentTop: getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim(),
      };
    })()`);
    return {
      ok: value.h2 && value.topbar === "none" && value.first && !value.pult &&
        value.theme === "theme" && value.cloud === "cloud" && value.contentTop === "105px",
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.querySelector(\"[data-action='nav-progress']\").click()");
  await waitFor("!!document.querySelector('.progress-screen')", 5000);
  await sleep(200);
  await check("progress H2: brandline first, controls right, no pult", async () => {
    const value = await evaluate(`(() => {
      const screen = document.querySelector('.progress-screen');
      const brand = screen.querySelector('.h2-brandline');
      return {
        h2: document.documentElement.classList.contains('is-h2'),
        first: Boolean(brand && screen.firstElementChild === brand),
        pult: Boolean(document.querySelector('.h2-pult')),
        theme: document.getElementById('theme-btn').parentElement.dataset.h2Slot,
        cloud: document.getElementById('cloud-badge').parentElement.dataset.h2Slot,
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      };
    })()`);
    return {
      ok: value.h2 && value.first && !value.pult &&
        value.theme === "theme" && value.cloud === "cloud" && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });


  // ---------- Compact 44: summary / quiz / result / practice ----------
  await viewport(430, 932);
  await evaluate("window.__h2.setInsets(59, 46); window.__h2.setFullscreen(true)");
  await evaluate("document.querySelector(\"[data-action='nav-home']\").click()");
  await waitFor("!!document.querySelector('.home-hero')", 5000);
  await sleep(200);
  await evaluate("document.querySelector(\".route-row[data-lecture='0']\").click()");
  await waitFor("!!document.querySelector('.lecture-screen')", 5000);
  await evaluate("document.querySelector('[data-action=open-summary]').click()");
  await waitFor("!!document.querySelector('.summary-screen')", 5000);
  await sleep(200);

  await check("summary compact: 44 sticky, title/back/no exit, readline 149, no theme/cloud", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const r = bar.getBoundingClientRect();
      const readline = document.querySelector('.sum-readline');
      return {
        h2: document.documentElement.classList.contains('is-h2'),
        compact: document.documentElement.classList.contains('is-h2-compact'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        display: getComputedStyle(bar).display,
        bar: { x: r.x, y: r.y, w: r.width, h: r.height },
        title: document.getElementById('h2-compact-title').textContent,
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        condition: document.getElementById('h2-compact-condition').hidden,
        theme: !!bar.querySelector('#theme-btn'),
        cloud: !!bar.querySelector('#cloud-badge'),
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
        contentTop: getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim(),
        readlineTop: readline ? getComputedStyle(readline).top : '',
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      };
    })()`);
    return {
      ok: value.h2 && value.compact && value.topbar === "none" && value.display === "flex" &&
        value.bar.h === 44 && value.bar.y === 105 && value.bar.x === 0 && value.bar.w === 430 &&
        value.title.includes("Конспект") && value.back === false && !value.exit &&
        value.condition === true && !value.theme && !value.cloud &&
        value.topbarH === "149px" && value.contentTop === "149px" && value.readlineTop === "149px" &&
        value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.getElementById('h2-compact-back').click()");
  await waitFor("!!document.querySelector('.lecture-screen')", 5000);
  await check("compact back → pult lecture (compact скрыт, brandline виден)", async () => {
    await sleep(150);
    const value = await evaluate(`({
      lecture: !!document.querySelector('.lecture-screen'),
      compact: getComputedStyle(document.getElementById('h2-compact')).display,
      brandline: getComputedStyle(document.querySelector('.h2-brandline')).display,
      h2: document.documentElement.classList.contains('is-h2'),
    })`);
    return { ok: value.lecture && value.compact === "none" && value.brandline === "flex" && value.h2, value: JSON.stringify(value) };
  });

  // quiz: compact + result (тема, не «все 156»)
  await evaluate("document.querySelector('.lec-topic-list [data-action=start]').click()");
  await waitFor("!!document.querySelector('.quiz-screen')", 5000);
  await sleep(200);
  await check("quiz compact: 44, title/back/no exit, no condition/theme/cloud, quiz-head top 149", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const r = bar.getBoundingClientRect();
      const head = document.querySelector('.quiz-head');
      return {
        compact: document.documentElement.classList.contains('is-h2-compact'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        barH: r.height, barY: r.y,
        title: document.getElementById('h2-compact-title').textContent,
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        condition: document.getElementById('h2-compact-condition').hidden,
        theme: !!bar.querySelector('#theme-btn'), cloud: !!bar.querySelector('#cloud-badge'),
        headTop: getComputedStyle(head).top,
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
        contentTop: getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim(),
        scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
      };
    })()`);
    return {
      ok: value.compact && value.topbar === "none" && value.barH === 44 && value.barY === 105 &&
        value.title.length > 0 && value.back === false && !value.exit && value.condition === true &&
        !value.theme && !value.cloud && value.headTop === "149px" &&
        value.topbarH === "149px" && value.contentTop === "149px" && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

  await check("compact title truncate; sticky top T после scroll", async () => {
    const before = await evaluate(`(() => {
      const title = document.getElementById('h2-compact-title');
      const style = getComputedStyle(title);
      return {
        overflow: style.overflow,
        ellipsis: style.textOverflow,
        nowrap: style.whiteSpace,
        y: document.getElementById('h2-compact').getBoundingClientRect().y,
      };
    })()`);
    await evaluate("window.scrollTo(0, 400)");
    await sleep(120);
    const after = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact').getBoundingClientRect();
      const head = document.querySelector('.quiz-head').getBoundingClientRect();
      return { y: bar.y, headTop: head.y, scrollY: window.scrollY };
    })()`);
    await evaluate("window.scrollTo(0, 0)");
    return {
      ok: before.overflow === "hidden" && before.ellipsis === "ellipsis" && before.nowrap === "nowrap" &&
        Math.abs(before.y - 105) <= 1 && Math.abs(after.y - 105) <= 1,
      value: `${JSON.stringify(before)} → ${JSON.stringify(after)}`,
    };
  });

  for (const size of [
    { width: 390, height: 844, safe: 47, T: 93 },
    { width: 320, height: 568, safe: 20, T: 66 },
  ]) {
    await viewport(size.width, size.height);
    await evaluate(`window.__h2.setInsets(${size.safe}, 46)`);
    await sleep(200);
    await check(`${size.width} compact: y=${size.T}, topbar-h=${size.T + 44}, no h-scroll`, async () => {
      const value = await evaluate(`(() => {
        const bar = document.getElementById('h2-compact').getBoundingClientRect();
        return {
          y: bar.y, h: bar.height, width: bar.width,
          topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
          contentTop: getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim(),
          scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
          topbar: getComputedStyle(document.querySelector('.topbar')).display,
        };
      })()`);
      return {
        ok: Math.abs(value.y - size.T) <= 1 && value.h === 44 && value.width === size.width &&
          value.topbarH === `${size.T + 44}px` && value.contentTop === `${size.T + 44}px` &&
          value.topbar === "none" && value.scroll <= value.inner,
        value: JSON.stringify(value),
      };
    });
  }
  await viewport(430, 932);
  await evaluate("window.__h2.setInsets(59, 46)");
  await sleep(150);

  for (let step = 0; step < 30; step += 1) {
    if (await evaluate("!!document.querySelector('.result-screen')")) break;
    await evaluate(`(() => {
      const option = document.querySelector('.option:not([disabled])');
      if (option) option.click();
      return true;
    })()`);
    await sleep(60);
    await evaluate(`(() => {
      const button = document.querySelector('.quiz-bar .btn');
      if (button && !button.disabled) button.click();
      return true;
    })()`);
    await sleep(140);
  }
  await waitFor("!!document.querySelector('.result-screen')", 8000);
  await sleep(200);
  await check("result compact: 44, title/back/no exit, no theme/cloud, content 149", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const r = bar.getBoundingClientRect();
      return {
        result: !!document.querySelector('.result-screen'),
        compact: document.documentElement.classList.contains('is-h2-compact'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        barH: r.height, barY: r.y,
        title: document.getElementById('h2-compact-title').textContent,
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        theme: !!bar.querySelector('#theme-btn'), cloud: !!bar.querySelector('#cloud-badge'),
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
        scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
      };
    })()`);
    return {
      ok: value.result && value.compact && value.topbar === "none" && value.barH === 44 && value.barY === 105 &&
        value.title.length > 0 && value.back === false && !value.exit && !value.theme && !value.cloud &&
        value.topbarH === "149px" && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

  // нативный выход из fullscreen не закрывает экран; возврат в fullscreen
  await evaluate("window.__h2.setFullscreen(false)");
  await waitFor("!document.documentElement.classList.contains('is-h2')", 5000);
  await sleep(150);
  await check("native exit → expanded, result остаётся, entry виден", async () => {
    const value = await evaluate(`({
      result: !!document.querySelector('.result-screen'),
      h2: document.documentElement.classList.contains('is-h2'),
      compact: getComputedStyle(document.getElementById('h2-compact')).display,
      topbar: getComputedStyle(document.querySelector('.topbar')).display,
      entry: document.getElementById('topbar-entry').hidden,
    })`);
    return { ok: value.result && !value.h2 && value.compact === "none" && value.topbar !== "none" && value.entry === false, value: JSON.stringify(value) };
  });
  await evaluate("document.getElementById('topbar-entry').click()");
  await waitFor("document.documentElement.classList.contains('is-h2-compact')", 5000);
  await sleep(150);

  // practice hub: no back, title, exit
  await evaluate("document.querySelector(\"[data-action='nav-practice']\").click()");
  await waitFor("!!document.querySelector('.practice-hub')", 5000);
  await sleep(200);
  await check("practice hub compact: title «Практика», back hidden, no exit, content 149", async () => {
    const value = await evaluate(`({
      hub: !!document.querySelector('.practice-hub'),
      compact: document.documentElement.classList.contains('is-h2-compact'),
      title: document.getElementById('h2-compact-title').textContent,
      back: document.getElementById('h2-compact-back').hidden,
      exit: !!document.querySelector('.h2-compact__exit'),
      topbar: getComputedStyle(document.querySelector('.topbar')).display,
      topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
      theme: !!document.getElementById('h2-compact').querySelector('#theme-btn'),
      cloud: !!document.getElementById('h2-compact').querySelector('#cloud-badge'),
    })`);
    return {
      ok: value.hub && value.compact && value.title === "Практика" && value.back === true && !value.exit &&
        value.topbar === "none" && value.topbarH === "149px" && !value.theme && !value.cloud,
      value: JSON.stringify(value),
    };
  });


  // explanation compact: seed exam lecture 4, reload, hub → section → session
  await evaluate(`(() => {
    localStorage.setItem('java-quiz.exams.v1', JSON.stringify({ 3: 75 }));
    location.reload();
    return true;
  })()`);
  await waitFor("!!document.querySelector('.home-hero')", 8000);
  await sleep(300);
  await waitFor("!!document.querySelector('[data-action=nav-explanation]')", 5000);
  await evaluate("document.querySelector('[data-action=nav-explanation]').click()");
  await waitFor("!!document.querySelector('.explanation-hub')", 5000);
  await sleep(200);
  await check("explanation hub compact: title «Разбор», back hidden, no exit, content 149", async () => {
    const value = await evaluate(`({
      hub: !!document.querySelector('.explanation-hub'),
      compact: document.documentElement.classList.contains('is-h2-compact'),
      title: document.getElementById('h2-compact-title').textContent,
      back: document.getElementById('h2-compact-back').hidden,
      exit: !!document.querySelector('.h2-compact__exit'),
      topbar: getComputedStyle(document.querySelector('.topbar')).display,
      topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
      theme: !!document.getElementById('h2-compact').querySelector('#theme-btn'),
      cloud: !!document.getElementById('h2-compact').querySelector('#cloud-badge'),
    })`);
    return {
      ok: value.hub && value.compact && value.title === "Разбор" && value.back === true && !value.exit &&
        value.topbar === "none" && value.topbarH === "149px" && !value.theme && !value.cloud,
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.querySelector('.section-card[data-section=terms]').click()");
  await waitFor("!!document.querySelector('.explanation-terms-section')", 5000);
  await sleep(200);
  await check("explanation section compact: back виден, title раздела, 44", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const r = bar.getBoundingClientRect();
      return {
        section: !!document.querySelector('.explanation-terms-section'),
        title: document.getElementById('h2-compact-title').textContent,
        back: document.getElementById('h2-compact-back').hidden,
        barH: r.height, barY: r.y,
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
      };
    })()`);
    return {
      ok: value.section && value.title.includes("Термины") && value.back === false &&
        value.barH === 44 && value.barY === 105 && value.topbar === "none" && value.topbarH === "149px",
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.querySelector('[data-action=open-explanation-set]').click()");
  await waitFor("!!document.querySelector('.explanation-session')", 5000);
  await sleep(200);
  await check("explanation session compact: back/no exit, no theme/cloud, 44", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      return {
        session: !!document.querySelector('.explanation-session'),
        compact: document.documentElement.classList.contains('is-h2-compact'),
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        theme: !!bar.querySelector('#theme-btn'), cloud: !!bar.querySelector('#cloud-badge'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
      };
    })()`);
    return {
      ok: value.session && value.compact && value.back === false && !value.exit && !value.theme && !value.cloud && value.topbar === "none",
      value: JSON.stringify(value),
    };
  });

  // block + task + editor keyboard
  await send("Page.navigate", { url: `${BASE}/?preview=first-practice&splash=off` });
  await waitFor("!!document.querySelector('.block-screen')", 8000);
  await sleep(300);
  await check("block compact: 44, title/back/no exit, no theme/cloud, content 149", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const r = bar.getBoundingClientRect();
      return {
        block: !!document.querySelector('.block-screen'),
        compact: document.documentElement.classList.contains('is-h2-compact'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        barH: r.height, barY: r.y,
        title: document.getElementById('h2-compact-title').textContent,
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        theme: !!bar.querySelector('#theme-btn'), cloud: !!bar.querySelector('#cloud-badge'),
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
      };
    })()`);
    return {
      ok: value.block && value.compact && value.topbar === "none" && value.barH === 44 && value.barY === 105 &&
        value.title.length > 0 && value.back === false && !value.exit && !value.theme && !value.cloud &&
        value.topbarH === "149px",
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.querySelector('.task-row').click()");
  await waitFor("!!document.querySelector('.code-editor')", 5000);
  await sleep(250);
  await check("task compact (normal): no condition, back/no exit, content 149", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      return {
        task: !!document.querySelector('.code-editor'),
        compact: document.documentElement.classList.contains('is-h2-compact'),
        condition: document.getElementById('h2-compact-condition').hidden,
        back: document.getElementById('h2-compact-back').hidden,
        title: document.getElementById('h2-compact-title').textContent,
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
        theme: !!bar.querySelector('#theme-btn'), cloud: !!bar.querySelector('#cloud-badge'),
      };
    })()`);
    return {
      ok: value.task && value.compact && value.condition === true && value.back === false &&
        value.title.length > 0 && value.topbar === "none" && value.topbarH === "149px" &&
        !value.theme && !value.cloud,
      value: JSON.stringify(value),
    };
  });

  await clickAt(".code-editor");
  await sleep(250);
  await waitFor("!!document.querySelector('.task-view.is-code-mode')", 5000);
  await sleep(250);
  await check("task editor compact: condition 44 виден, back/no exit, 44", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const cond = document.getElementById('h2-compact-condition');
      const r = cond.getBoundingClientRect();
      return {
        codeMode: document.querySelector('.task-view.is-code-mode') !== null,
        compact: document.documentElement.classList.contains('is-h2-compact'),
        condition: cond.hidden,
        condH: r.height,
        condW: r.width,
        back: document.getElementById('h2-compact-back').hidden,
        exit: !!document.querySelector('.h2-compact__exit'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
      };
    })()`);
    return {
      ok: value.codeMode && value.compact && value.condition === false && Math.abs(value.condH - 44) <= 1 &&
        value.condW > 60 && value.back === false && !value.exit && value.topbar === "none" && value.topbarH === "149px",
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.getElementById('h2-compact-back').click()");
  await sleep(300);
  await check("compact back в editor: «К задаче», не выходит из задачи", async () => {
    const value = await evaluate(`({
      screen: document.body.dataset.screen,
      code: document.body.classList.contains('is-code-mode'),
      task: !!document.querySelector('.task-view'),
      compact: document.documentElement.classList.contains('is-h2-compact'),
    })`);
    return { ok: value.screen === "task" && value.code === false && value.task && value.compact, value: JSON.stringify(value) };
  });
  await clickAt(".code-editor");
  await waitFor("!!document.querySelector('.task-view.is-code-mode')", 5000);
  await sleep(200);

  await viewport(320, 568);
  await evaluate("window.__h2.setInsets(20, 46)");
  await sleep(200);
  await check("320 editor compact: condition 44, title не сжимает, no h-scroll", async () => {
    const value = await evaluate(`(() => {
      const bar = document.getElementById('h2-compact');
      const cond = document.getElementById('h2-compact-condition').getBoundingClientRect();
      const title = document.getElementById('h2-compact-title').getBoundingClientRect();
      return {
        width: bar.getBoundingClientRect().width,
        condH: cond.height, condW: cond.width,
        titleW: title.width,
        topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
        scroll: document.documentElement.scrollWidth, inner: window.innerWidth,
        code: document.body.classList.contains('is-code-mode'),
      };
    })()`);
    return {
      ok: value.code && value.width === 320 && Math.abs(value.condH - 44) <= 1 && value.condW > 60 &&
        value.titleW > 60 && value.topbarH === "110px" && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

  const exitsBefore = await evaluate("window.__h2.fake.exits || 0");
  await viewport(320, 220);
  await evaluate("window.__h2.setInsets(20, 46)");
  await evaluate("document.querySelector('.code-editor').focus()");
  await waitFor("!document.documentElement.classList.contains('is-h2')", 5000);
  await sleep(300);
  await check("keyboard auto-exit: area 110 <120, один exit, editor/фокус сохранены", async () => {
    const value = await evaluate(`(() => ({
      h2: document.documentElement.classList.contains('is-h2'),
      compact: getComputedStyle(document.getElementById('h2-compact')).display,
      topbar: getComputedStyle(document.querySelector('.topbar')).display,
      codeMode: document.body.classList.contains('is-code-mode'),
      editor: !!document.querySelector('.code-editor'),
      focused: document.activeElement === document.querySelector('.code-editor'),
      toast: !!document.querySelector('.toast'),
      exits: window.__h2.fake.exits || 0,
      topbarH: getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim(),
    }))()`);
    return {
      ok: !value.h2 && value.compact === "none" && value.topbar !== "none" && value.codeMode &&
        value.editor && value.focused && !value.toast && value.exits === exitsBefore + 1 &&
        value.topbarH === "53px",
      value: JSON.stringify(value),
    };
  });

  await viewport(430, 932);
  await evaluate("window.__h2.setInsets(59, 46); window.__h2.setFullscreen(true)");
  await sleep(200);

  await check("reduced motion: theme/cloud transitions 0", async () => {
    await send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "reduce" }],
    });
    await sleep(100);
    const theme = await css("#theme-btn", "transition-duration");
    const layer = await css(".cloud-badge__layer", "transition-duration");
    return { ok: theme === "0s" && layer === "0s", value: `theme=${theme}, cloud=${layer}` };
  });

  await check("консоль без ошибок", () => ({ ok: CONSOLE_ERRORS.length === 0, value: CONSOLE_ERRORS.slice(0, 2).join("; ") || "чисто" }));

  console.log(`\n${passed} / ${passed + failed} проверок прошло`);
  cleanup();
  process.exit(failed > 0 ? 1 : 0);
};

main().catch((error) => {
  console.error("H2 HEADLESS ERROR:", error.message);
  cleanup();
  process.exit(1);
});
