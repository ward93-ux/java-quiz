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

  await send("Runtime.enable");
  await send("Log.enable");
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: TELEGRAM_STUB });

  await viewport(430, 932);
  await send("Page.navigate", { url: `${BASE}/` });
  await evaluate("localStorage.clear()");
  await send("Page.reload", { ignoreCache: true });
  const h2Ready = await waitFor("!!document.querySelector('.h2-pult') && document.documentElement.classList.contains('is-h2')", 8000);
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

  await check("430: pult row 44, label 212, cluster 148, gaps 8, total 55", async () => {
    const label = await rect(".h2-pult__label");
    const cluster = await rect(".h2-pult__cluster");
    const pult = await rect(".h2-pult");
    const slots = await evaluate(`[...document.querySelectorAll('.h2-pult__cluster > *')].map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right };
    })`);
    const centers = slots.map((slot) => slot.y + slot.h / 2);
    const sameY = Math.max(...centers) - Math.min(...centers) <= 1;
    const gapsOk = Math.abs(slots[1].x - slots[0].right - 8) <= 1 && Math.abs(slots[2].x - slots[1].right - 8) <= 1;
    const hero = await rect(".home-hero");
    return {
      ok: pult && Math.abs(pult.h - 55) <= 1 && label && Math.abs(label.h - 44) <= 0.5 &&
        Math.abs(label.w - 212) <= 1 && cluster && Math.abs(cluster.w - 148) <= 0.5 &&
        Math.abs(cluster.right - (hero.right - 15)) <= 1 && sameY && gapsOk,
      value: `pultH=${pult && pult.h}, label=${label && label.w}x${label && label.h}, cluster=${cluster && cluster.w} right=${cluster && cluster.right}, heroRight=${hero && hero.right}, gaps=${gapsOk}, centers=${sameY}`,
    };
  });

  await check("430: theme 3 иконки 17, cloud 5 слоёв без точки, exit 17", async () => {
    const theme = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      return {
        slot: btn?.parentElement?.dataset?.h2Slot,
        size: btn?.getBoundingClientRect().width,
        icons: [...btn.querySelectorAll('[data-theme-icon]')].map((el) => {
          const r = el.getBoundingClientRect();
          return { w: r.width, h: r.height, opacity: getComputedStyle(el).opacity };
        }),
        pref: btn?.dataset?.pref,
      };
    })()`);
    const cloud = await evaluate(`(() => {
      const badge = document.getElementById('cloud-badge');
      return {
        slot: badge?.parentElement?.dataset?.h2Slot,
        layers: badge?.querySelectorAll('.cloud-badge__layer').length,
        dots: document.querySelectorAll('.cloud-dot').length,
        state: badge?.dataset?.state,
        size: badge?.getBoundingClientRect().width,
      };
    })()`);
    const exit = await rect(".h2-slot--exit svg");
    return {
      ok: theme.slot === "theme" && theme.size === 44 && theme.icons.length === 3 &&
        theme.icons.every((icon) => icon.w === 17 && icon.h === 17) &&
        theme.icons.some((icon) => icon.opacity === "1") && theme.pref === "auto" &&
        cloud.slot === "cloud" && cloud.layers === 5 && cloud.dots === 0 && cloud.size === 44 &&
        exit && exit.w === 17 && exit.h === 17,
      value: `theme=${JSON.stringify(theme)}, cloud=${JSON.stringify(cloud)}, exit=${exit && exit.w}`,
    };
  });

  await check("430: нет горизонтального скролла", async () => {
    const value = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })");
    return { ok: value.scroll <= value.inner, value: `${value.scroll}/${value.inner}` };
  });

  await check("430: entry скрыт в fullscreen, exit в пульте", async () => {
    const entry = await evaluate("document.getElementById('topbar-entry').hidden");
    const exit = await evaluate("!!document.querySelector('.h2-pult [data-action=exit-fullscreen]')");
    return { ok: entry === true && exit, value: `entryHidden=${entry}, exit=${exit}` };
  });

  await check("pult theme: click меняет data-pref/aria, storage и остаётся в пульте", async () => {
    const before = await evaluate("document.getElementById('theme-btn').dataset.pref");
    await evaluate("document.getElementById('theme-btn').click()");
    await sleep(60);
    const after = await evaluate(`(() => {
      const btn = document.getElementById('theme-btn');
      return {
        pref: btn.dataset.pref,
        aria: btn.getAttribute('aria-label'),
        slot: btn.parentElement.dataset.h2Slot,
        stored: localStorage.getItem('java-quiz.theme.v1'),
      };
    })()`);
    return {
      ok: after.pref !== before && after.aria.includes("Тема:") && after.slot === "theme" &&
        typeof after.stored === "string",
      value: `${before} → ${after.pref}, ${after.aria}, slot=${after.slot}, stored=${after.stored}`,
    };
  });

  // Выход в expanded: topbar/entry, theme/cloud назад
  await evaluate("document.querySelector('.h2-pult [data-action=exit-fullscreen]').click()");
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
      ok: entered && value.h2 && value.entry === true && value.state === "fullscreen" && value.requests === 1 && value.exits === 1,
      value: JSON.stringify(value),
    };
  });

  const sizes = [
    { width: 390, height: 844, safe: 47, content: 46, x: 16, T: 93, label: 172, right: 359 },
    { width: 320, height: 568, safe: 20, content: 46, x: 12, T: 66, label: 116, right: 296 },
  ];
  for (const size of sizes) {
    await viewport(size.width, size.height);
    await evaluate(`window.__h2.setInsets(${size.safe}, ${size.content})`);
    await sleep(200);
    await evaluate("window.scrollTo(0, 0)");
    await sleep(60);
    await check(`${size.width}: T=${size.T}, brandline x=${size.x}, label ${size.label}, cluster right ${size.right}`, async () => {
      const brand = await rect(".h2-brandline");
      const cluster = await rect(".h2-pult__cluster");
      const label = await rect(".h2-pult__label");
      const topbarH = await evaluate("getComputedStyle(document.documentElement).getPropertyValue('--topbar-h').trim()");
      const scroll = await evaluate("({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })");
      return {
        ok: brand && Math.abs(brand.y - size.T) <= 1 && Math.abs(brand.x - size.x) <= 1 &&
          Math.abs(cluster.right - size.right) <= 1 && Math.abs(label.w - size.label) <= 1 &&
          topbarH === `${size.T + 32}px` && scroll.scroll <= scroll.inner,
        value: `brand=${JSON.stringify(brand)}, clusterRight=${cluster && cluster.right}, label=${label && label.w}, topbarH=${topbarH}, scroll=${scroll.scroll}/${scroll.inner}`,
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
  await check("lecture H2: brandline, pult последний в .lec-card--summary, topbar none", async () => {
    const value = await evaluate(`(() => {
      const pult = document.querySelector('.lecture-screen .h2-pult');
      const card = pult && pult.closest('.lec-card--summary');
      return {
        h2: document.documentElement.classList.contains('is-h2'),
        topbar: getComputedStyle(document.querySelector('.topbar')).display,
        inCard: Boolean(card),
        last: Boolean(card && card.lastElementChild === pult),
        theme: document.getElementById('theme-btn').parentElement.dataset.h2Slot,
        cloud: document.getElementById('cloud-badge').parentElement.dataset.h2Slot,
        contentTop: getComputedStyle(document.documentElement).getPropertyValue('--h2-content-top').trim(),
      };
    })()`);
    return {
      ok: value.h2 && value.topbar === "none" && value.inCard && value.last &&
        value.theme === "theme" && value.cloud === "cloud" && value.contentTop === "105px",
      value: JSON.stringify(value),
    };
  });

  await evaluate("document.querySelector(\"[data-action='nav-progress']\").click()");
  await waitFor("!!document.querySelector('.progress-screen')", 5000);
  await sleep(200);
  await check("progress H2: pult сразу после .progress-stats, label 212, right 399", async () => {
    const value = await evaluate(`(() => {
      const pult = document.querySelector('.progress-screen .h2-pult');
      const prev = pult && pult.previousElementSibling;
      const label = pult && pult.querySelector('.h2-pult__label').getBoundingClientRect();
      const cluster = pult && pult.querySelector('.h2-pult__cluster').getBoundingClientRect();
      return {
        h2: document.documentElement.classList.contains('is-h2'),
        afterStats: Boolean(prev && prev.classList.contains('progress-stats')),
        label: label && Math.round(label.width),
        right: cluster && Math.round(cluster.right),
        theme: document.getElementById('theme-btn').parentElement.dataset.h2Slot,
        cloud: document.getElementById('cloud-badge').parentElement.dataset.h2Slot,
        scroll: document.documentElement.scrollWidth,
        inner: window.innerWidth,
      };
    })()`);
    return {
      ok: value.h2 && value.afterStats && value.label === 212 && value.right === 399 &&
        value.theme === "theme" && value.cloud === "cloud" && value.scroll <= value.inner,
      value: JSON.stringify(value),
    };
  });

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
