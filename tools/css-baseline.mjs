#!/usr/bin/env node
/* Computed-style baseline: 7 экранов × 390/320 × тёмная/светлая = 28 состояний.
 *
 *   node tools/css-baseline.mjs --save    # снять эталон
 *   node tools/css-baseline.mjs --check   # сравнить с эталоном, exit 1 при расхождении
 *
 * Без зависимостей: поднимает headless Chrome (child_process + CDP/WebSocket).
 * Сервер по умолчанию — http://localhost:8123/; если он не отвечает, скрипт
 * поднимает свой статический сервер (как tests/smoke.mjs).
 *
 * Фикстуры детерминированы: localStorage (темы 1–2 пройдены, 3 в процессе,
 * SRS, практика, дневная активность), Date.now/`new Date()` заморожены,
 * Math.random заменён seeded PRNG (иначе shuffle меняет очередь квиза).
 */

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DEFAULT_BASE = "http://localhost:8123/";
const DEFAULT_BASELINE = join(ROOT, "design", "baseline", "css.json");
const DEBUG_PORT = process.env.CSS_BASELINE_DEBUG_PORT ? Number(process.env.CSS_BASELINE_DEBUG_PORT) : 0;
/* 2026-12-05T09:00:00Z = полдень МСК: подпись «сегодня» в прогрессе стабильна. */
const FIXED_NOW = Date.UTC(2026, 11, 5, 9, 0, 0);
/* Просроченный SRS добавляем после снимка главной: иначе hero уходит в
   «Повторение» и .meter на главной вообще не попадает в эталон. */
const DUE_SRS = {
  "codesnips:0": { streak: 1, due: FIXED_NOW - 2 * 86400000, seen: 2 },
  "codesnips:1": { streak: 0, due: FIXED_NOW - 86400000, seen: 1 },
  "codesnips:2": { streak: 2, due: FIXED_NOW - 3600000, seen: 3 },
};
const WIDTHS = [390, 320];
const THEMES = ["dark", "light"];
const SCREEN_ORDER = ["home", "lecture", "summary", "quiz", "result", "progress", "task"];
const PROPS = [
  "font-size",
  "line-height",
  "color",
  "background-color",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "width",
  "height",
  "border-radius",
  "position",
  "top",
  "left",
  "right",
  "bottom",
  "display",
  "gap",
  "opacity",
  "transform",
];

const COMMON_SELECTORS = [
  ".topbar",
  ".topbar__inner",
  ".brand",
  ".brand__logo",
  ".brand__title",
  ".theme-btn",
  ".cloud-badge",
  ".offline-bar",
  ".offline-bar__text",
  ".app",
  ".screen",
  ".footer",
  ".app-nav",
  ".app-nav__item",
  ".btn",
  ".btn--primary",
];

const SCREEN_SELECTORS = {
  home: [
    ".home-kicker",
    ".home-hero",
    ".home-hero__title",
    ".home-hero__meta",
    ".home-hero__cta",
    ".meter",
    ".meter__fill",
    ".meter-row",
    ".stat-strip",
    ".stat-strip__cell",
    ".stat-strip__value",
    ".sec-head",
    ".route-row",
    ".route-row__num",
    ".route-row__title",
    ".route-row__meta",
    ".route-row__status",
    ".block-row",
    ".train-row",
  ],
  lecture: [
    ".lecture-screen",
    ".lec-head",
    ".lec-kicker",
    ".lec-title",
    ".lec-lead",
    ".lec-stat",
    ".lec-stat__state",
    ".lec-route",
    ".lec-route__i",
    ".lec-card",
    ".lec-card__head",
    ".lec-card__kicker",
    ".lec-card__status",
    ".lec-card__title",
    ".lec-card__text",
    ".lec-card__note",
    ".lec-card__action",
    ".lec-topic",
    ".lec-topic__title",
    ".lec-topic__meta",
    ".lec-topic__right",
    ".lec-bar",
    ".lec-note",
    ".lec-card--exam",
    ".lec-next",
    ".lec-lock",
  ],
  summary: [
    ".summary-screen",
    ".lec-head",
    ".lec-kicker",
    ".lec-title",
    ".lec-lead",
    ".lec-stat",
    ".lec-stat__state",
    ".sum-blocks",
    ".sum-block",
    ".sum-code",
    ".sum-readline",
    ".sum-state",
    ".summary-actions",
    ".sec-head",
    ".rows",
    ".btn--secondary",
    ".lec-note",
    ".footer__version",
  ],
  quiz: [
    ".quiz-screen",
    ".quiz-head",
    ".quiz-head__topic",
    ".quiz-head__count",
    ".quiz-progress",
    ".quiz-seg",
    ".quiz-progress__label",
    ".question",
    ".question__text",
    ".code-block",
    ".options",
    ".option",
    ".option.is-correct",
    ".option.is-wrong",
    ".option.is-dimmed",
    ".option__key",
    ".option__text",
    ".feedback",
    ".feedback.is-bad",
    ".feedback__status",
    ".feedback__text",
    ".quiz-bar",
    ".quiz-bar .btn",
  ],
  result: [
    ".result-screen",
    ".result-big",
    ".result-stat",
    ".result-gap",
    ".result-protocol",
    ".result-protocol dt",
    ".result-protocol dd",
    ".result-actions",
    ".result-actions__row",
    ".mistakes",
    ".mistakes__head",
    ".mistakes__count",
    ".mistakes__toggle",
    ".mistake",
    ".mistake__row",
    ".mistake__q",
    ".mistake__sum",
    ".mistake__body",
    ".mline",
    ".mtext",
    ".mexplain",
  ],
  progress: [
    ".progress-screen",
    ".prg-head",
    ".prg-title",
    ".prg-head__meta",
    ".progress-stats",
    ".stat",
    ".stat__value",
    ".stat__label",
    ".prg-activity",
    ".prg-activity__bar",
    ".prg-activity__meta",
    ".prg-steps",
    ".prg-step",
    ".prg-step__title",
    ".prg-groups",
    ".prg-group",
    ".prg-topics",
    ".progress-topic",
    ".progress-topic__bar",
    ".prg-row",
    ".prg-row--danger",
  ],
  task: [
    ".task-view",
    ".task-head",
    ".task-kicker",
    ".task-title",
    ".task-head__chips",
    ".task-chip",
    ".task-chip--req",
    ".task-desc",
    ".task-meta",
    ".task-editor",
    ".edhead",
    ".code-editor",
    ".ed-fade",
    ".edge__arrow",
    ".hints",
    ".hints__summary",
    ".hints__body",
    ".hint",
    ".task-result",
    ".task-dock",
    ".ins",
    ".ins__k",
    ".actionbar",
    ".ds",
    ".ds__sum",
    ".dshow",
    ".slist",
    ".sline",
    ".sline--bad",
    ".sline--extra",
    ".sline--miss",
    ".sline--ok",
    ".snum",
    ".stext",
    ".stag",
    ".pair",
    ".prow",
  ],
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const parseArgs = () => {
  const argv = process.argv.slice(2);
  const value = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const has = (name) => argv.includes(name);
  const modes = ["--save", "--check"].filter(has);
  if (modes.length !== 1) {
    throw new Error("Укажи ровно один режим: --save или --check");
  }
  return {
    mode: modes[0] === "--save" ? "save" : "check",
    base: value("--base") || process.env.CSS_BASELINE_BASE || DEFAULT_BASE,
    baseExplicit: Boolean(value("--base") || process.env.CSS_BASELINE_BASE),
    baseline: value("--baseline") || DEFAULT_BASELINE,
    /* --shots DIR: сохранить PNG каждого состояния (для сравнения «до/после») */
    shots: value("--shots") || "",
    chrome: value("--chrome") || process.env.CHROME,
  };
};

/* ------------------------------------------------------------------ */
/* Статический сервер (только если 8123 не отвечает)                  */
/* ------------------------------------------------------------------ */

const startStaticServer = () =>
  new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url, "http://localhost");
      const safePath = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
      let filePath = join(ROOT, safePath);
      if (safePath === "/" || safePath === "") filePath = join(ROOT, "index.html");
      try {
        if (statSync(filePath).isDirectory()) filePath = join(filePath, "index.html");
        const body = readFileSync(filePath);
        response.writeHead(200, {
          "content-type": MIME[extname(filePath)] || "application/octet-stream",
          "cache-control": "no-store",
        });
        response.end(body);
      } catch (error) {
        response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        response.end("not found");
      }
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });

const probeBase = async (base, timeoutMs = 1500) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(base, { signal: controller.signal });
    return response.ok;
  } catch (error) {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/* ------------------------------------------------------------------ */
/* Браузерная фикстура                                                */
/* ------------------------------------------------------------------ */

const fixtureScript = () => `(() => {
  "use strict";
  try {
    if (location.protocol !== "http:" && location.protocol !== "https:") return;

    const NativeDate = Date;
    const FIXED = ${FIXED_NOW};
    class FrozenDate extends NativeDate {
      constructor(...args) {
        if (args.length === 0) super(FIXED);
        else super(...args);
      }
      static now() { return FIXED; }
    }
    Object.defineProperty(FrozenDate, "name", { value: "Date" });
    window.Date = FrozenDate;

    /* seeded LCG: shuffle() в js/util.js иначе меняет очередь и порядок вариантов */
    let seed = 0x1a2b3c4d;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const set = (key, value) => {
      localStorage.setItem(key, typeof value === "string" ? value : JSON.stringify(value));
    };
    localStorage.clear();

    set("java-quiz.schema.v1", "4");
    set("java-quiz.theme.v1", "dark");

    const topics = {};
    ["computer", "languages", "basics", "tools", "bytecode", "typing", "styles", "memory"]
      .forEach((id) => { topics[id] = { best: 100, attempts: 2 }; });
    topics.variables = { best: 60, attempts: 2 };
    set("java-quiz.v1", { topics, attempts: 120, correct: 90 });
    set("java-quiz.lectures.v1", {
      "0": { readAt: FIXED },
      "1": { readAt: FIXED }
    });
    set("java-quiz.exams.v1", { "0": 100, "1": 100 });
    set("java-quiz.practice.v1", {
      "l0-t1": { solved: true, solvedAt: FIXED },
      "l0-t2": { solved: true, solvedAt: FIXED },
      "l1-t1": { solved: true, solvedAt: FIXED }
    });

    /* Пока без просроченных: главная должна показать meter текущей лекции.
       Просроченный SRS добавляется после её снимка (DUE_SRS). */
    set("java-quiz.srs.v1", {
      "basics:0": { streak: 2, due: FIXED + 3 * 86400000, seen: 3 }
    });

    const dayKey = (date) => {
      const y = date.getFullYear();
      const m = String(date.getMonth() + 1).padStart(2, "0");
      const d = String(date.getDate()).padStart(2, "0");
      return y + "-" + m + "-" + d;
    };
    const daily = {};
    const quizDaily = {};
    for (let offset = 0; offset < 14; offset += 1) {
      const date = new FrozenDate();
      date.setDate(date.getDate() - offset);
      const key = dayKey(date);
      daily[key] = [2, 0, 5, 3, 0, 1, 4][offset % 7];
      quizDaily[key] = { n: [6, 0, 10, 8, 0, 4, 9][offset % 7], c: [5, 0, 8, 7, 0, 3, 7][offset % 7] };
    }
    set("java-quiz.daily.v1", daily);
    set("java-quiz.quizdaily.v1", quizDaily);
    set("java-quiz.updated.v1", String(FIXED));
  } catch (error) {
    /* about:blank и приватный режим — фикстура не нужна */
  }
})()`;

/* ------------------------------------------------------------------ */
/* CDP                                                                */
/* ------------------------------------------------------------------ */

const chromeCandidates = (explicit) =>
  [
    explicit,
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);

const startChrome = async (explicitChrome) => {
  const chromePath = chromeCandidates(explicitChrome).find((candidate) => existsSync(candidate));
  if (!chromePath) {
    throw new Error("Chrome не найден. Укажи путь через --chrome или CHROME=...");
  }
  if (typeof WebSocket === "undefined") {
    throw new Error("Нужен Node 22+ с глобальным WebSocket");
  }

  const profile = mkdtempSync(join(tmpdir(), "jq-css-baseline-"));
  const chrome = spawn(
    chromePath,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--disable-crash-reporter",
      "--disable-dev-shm-usage",
      "--disable-background-networking",
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  const cleanup = () => {
    try { chrome.kill("SIGKILL"); } catch (error) { /* уже умер */ }
    try { rmSync(profile, { recursive: true, force: true }); } catch (error) { /* нет профиля */ }
  };

  /* Порт 0: Chrome сам выбирает свободный и пишет его в DevToolsActivePort.
     Фиксированный порт (9333 у smoke) рано или поздно пересечётся. */
  try {
    const portFile = join(profile, "DevToolsActivePort");
    const deadline = Date.now() + 15000;
    while (!existsSync(portFile)) {
      if (chrome.exitCode !== null) throw new Error(`Chrome завершился с кодом ${chrome.exitCode}`);
      if (Date.now() > deadline) throw new Error("Chrome не создал DevToolsActivePort");
      await sleep(50);
    }
    const port = Number(readFileSync(portFile, "utf8").trim().split("\n")[0]);
    if (!Number.isFinite(port) || port <= 0) throw new Error("Chrome не отдал порт отладки");
    return { chrome, profile, cleanup, port };
  } catch (error) {
    cleanup();
    throw error;
  }
};

const waitForJson = async (url, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return await response.json();
    } catch (error) {
      /* Chrome ещё поднимается */
    }
    await sleep(100);
  }
  throw new Error(`Не дождался ${url}`);
};

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
      }
      if (!message.method) return;
      const handlers = this.handlers.get(message.method) || [];
      handlers.forEach((handler) => {
        Promise.resolve()
          .then(() => handler(message.params))
          .catch((error) => {
            process.stderr.write(`CDP ${message.method}: ${error.message}\n`);
          });
      });
    };
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      this.nextId += 1;
      this.pending.set(this.nextId, { resolve, reject });
      this.ws.send(JSON.stringify({ id: this.nextId, method, params }));
    });
  }

  on(method, handler) {
    const list = this.handlers.get(method) || [];
    list.push(handler);
    this.handlers.set(method, list);
  }
}

const connect = async (port) => {
  const version = await waitForJson(`http://127.0.0.1:${port}/json/version`);
  if (!version.webSocketDebuggerUrl) throw new Error("Chrome не отдал WebSocket URL");
  const list = await waitForJson(`http://127.0.0.1:${port}/json/list`);
  const page = list.find((target) => target.type === "page");
  if (!page) throw new Error("В Chrome нет страницы для теста");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  return new Cdp(ws);
};

const evaluate = async (cdp, expression) => {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    const detail = result.exceptionDetails.exception?.description || JSON.stringify(result.exceptionDetails);
    throw new Error(`EXPR: ${expression.slice(0, 120)} | ${detail.slice(0, 400)}`);
  }
  return result.result.value;
};

const waitFor = async (cdp, expression, label, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await evaluate(cdp, expression)) return;
    await sleep(60);
  }
  throw new Error(`Таймаут ${timeoutMs} мс: ${label}`);
};

const waitForSelector = (cdp, selector, timeoutMs = 15000) =>
  waitFor(cdp, `!!document.querySelector(${JSON.stringify(selector)})`, selector, timeoutMs);

const click = async (cdp, selector) => {
  const clicked = await evaluate(
    cdp,
    `(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return false;
      el.click();
      return true;
    })()`
  );
  if (!clicked) throw new Error(`Не найден элемент для клика: ${selector}`);
};

const setViewport = async (cdp, width) => {
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width,
    height: width === 390 ? 844 : 700,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await sleep(80);
};

const setTheme = async (cdp, theme) => {
  await evaluate(
    cdp,
    `(() => {
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      document.documentElement.style.colorScheme = ${JSON.stringify(theme)};
    })()`
  );
  await sleep(50);
};

const settle = async (cdp) => {
  await evaluate(
    cdp,
    `new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))`
  );
  await sleep(40);
};

const readState = (cdp, selectors) =>
  evaluate(
    cdp,
    `(() => {
      const selectors = ${JSON.stringify(selectors)};
      const props = ${JSON.stringify(PROPS)};
      const out = {};
      for (const selector of selectors) {
        const el = document.querySelector(selector);
        if (!el) {
          out[selector] = { __missing: true };
          continue;
        }
        const style = getComputedStyle(el);
        const record = {};
        for (const prop of props) record[prop] = style.getPropertyValue(prop);
        out[selector] = record;
      }
      return out;
    })()`
  );

/* Перехват запуска кода: экран задачи должен показать diff, не завися от сети.
   Judge0 → 503 (провайдер падает), Worker /api/run → ok:true с длинным
   выводом, чтобы появился «Показать все N строк» и раскрытый `.sline`. */
const attachRunMock = (cdp) => {
  const cors = [
    { name: "access-control-allow-origin", value: "*" },
    { name: "access-control-allow-headers", value: "*" },
    { name: "access-control-allow-methods", value: "GET, POST, OPTIONS" },
  ];
  const fakeline = Array.from({ length: 12 }, (_, index) => `baseline line ${String(index + 1).padStart(2, "0")}`).join("\n");
  cdp.on("Fetch.requestPaused", async (params) => {
    try {
      const { requestId, request } = params;
      if (request.method === "OPTIONS") {
        await cdp.send("Fetch.fulfillRequest", { requestId, responseCode: 204, responseHeaders: cors, body: "" });
        return;
      }
      if (request.url.includes("ce.judge0.com")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 503,
          responseHeaders: [...cors, { name: "content-type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ error: "baseline mock" })).toString("base64"),
        });
        return;
      }
      if (request.url.includes("/api/run")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId,
          responseCode: 200,
          responseHeaders: [...cors, { name: "content-type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ ok: true, output: fakeline })).toString("base64"),
        });
        return;
      }
      await cdp.send("Fetch.continueRequest", { requestId });
    } catch (error) {
      /* если CDP уже закрыт — запрос всё равно не нужен */
    }
  });
};

/* ------------------------------------------------------------------ */
/* Сценарий                                                           */
/* ------------------------------------------------------------------ */

/* Выбрать заведомо неверный вариант: результат должен содержать «Разбор
   ошибок», иначе 10 селекторов блока `.mistake*` вообще не попадут в эталон. */
const selectWrongOption = async (cdp) => {
  const index = await evaluate(
    cdp,
    `(async () => {
      const { TOPICS } = await import("/js/data.js");
      const options = [...document.querySelectorAll(".option")];
      const texts = options.map((el) => (el.querySelector(".option__text")?.textContent || "").trim()).sort();
      let correctText = null;
      for (const topic of TOPICS) {
        for (const question of topic.questions) {
          const expected = question.options.map((text) => String(text).trim()).sort();
          if (JSON.stringify(expected) === JSON.stringify(texts)) {
            correctText = String(question.options[question.correct]).trim();
          }
        }
      }
      if (correctText === null) return 0;
      const wrong = options.findIndex(
        (el) => (el.querySelector(".option__text")?.textContent || "").trim() !== correctText
      );
      return wrong >= 0 ? wrong : 0;
    })()`
  );
  await click(cdp, `[data-action="select"][data-index="${index}"]`);
};

const openTaskWithDiff = async (cdp) => {
  await click(cdp, '[data-action="nav-practice"]');
  await waitForSelector(cdp, ".task-list");
  await click(cdp, '.task-row[data-task="l0-t1"]');
  await waitForSelector(cdp, ".task-view");
  await click(cdp, '[data-action="check-task"]');
  await waitForSelector(cdp, ".ds", 20000);
  const hasExpand = await evaluate(cdp, '!!document.querySelector("[data-action=toggle-diff]")');
  if (hasExpand) {
    await click(cdp, "[data-action=toggle-diff]");
    await waitForSelector(cdp, ".sline", 5000);
  }
};

let shotsDir = "";

const captureScreenshot = async (cdp, screen, width, theme) => {
  if (!shotsDir) return;
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  mkdirSync(shotsDir, { recursive: true });
  writeFileSync(join(shotsDir, `${screen}-${width}-${theme}.png`), Buffer.from(shot.data, "base64"));
};

const captureScreen = async (cdp, screen, selectors, verbose = false) => {
  const result = {};
  for (const width of WIDTHS) {
    result[String(width)] = {};
    for (const theme of THEMES) {
      await setViewport(cdp, width);
      await setTheme(cdp, theme);
      await settle(cdp);
      await captureScreenshot(cdp, screen, width, theme);
      result[String(width)][theme] = await readState(cdp, selectors);
    }
  }
  await setViewport(cdp, 390);
  await setTheme(cdp, "dark");
  await settle(cdp);
  if (verbose) process.stdout.write(`  ✓ ${screen}: ${WIDTHS.length * THEMES.length} состояния\n`);
  return result;
};

const collect = async (cdp, base, verbose = false) => {
  await cdp.send("Runtime.enable");
  await cdp.send("Page.enable");
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Fetch.enable", {
    patterns: [
      { urlPattern: "https://ce.judge0.com/*", requestStage: "Request" },
      { urlPattern: "https://java-quiz-sync.u-vouba.workers.dev/api/run", requestStage: "Request" },
    ],
  });
  attachRunMock(cdp);
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Moscow" });
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: fixtureScript() });
  await setViewport(cdp, 390);

  let opened = false;
  let lastError = null;
  for (let attempt = 1; attempt <= 2 && !opened; attempt += 1) {
    await cdp.send("Page.navigate", { url: `${base}?css-baseline=1` });
    try {
      await waitForSelector(cdp, ".home-hero", 25000);
      opened = true;
    } catch (error) {
      lastError = error;
      if (attempt === 1) await sleep(500);
    }
  }
  if (!opened) {
    const info = await evaluate(
      cdp,
      `JSON.stringify({
        url: location.href,
        title: document.title,
        ready: document.readyState,
        body: document.body ? document.body.textContent.trim().slice(0, 160) : "",
      })`
    ).catch(() => "нет доступа к странице");
    throw new Error(`Главная не отрисовалась: ${info} (${lastError?.message || "нет причины"})`);
  }
  await evaluate(cdp, "document.fonts.ready");
  await evaluate(
    cdp,
    `(() => {
      const style = document.createElement("style");
      style.id = "css-baseline-reset";
      style.textContent = "*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}";
      document.head.appendChild(style);
    })()`
  );
  await settle(cdp);

  const screens = {};

  if (verbose) process.stdout.write("Снимаю состояния...\n");
  screens.home = await captureScreen(cdp, "home", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.home], verbose);
  /* Дальше — состояние «есть что повторить»: 3 due-вопроса, quiz «Повторение»
     и блок «Разбор ошибок» на результате. Главная уже снята с meter. */
  await evaluate(cdp, `localStorage.setItem("java-quiz.srs.v1", ${JSON.stringify(JSON.stringify(DUE_SRS))})`);

  await click(cdp, '[data-action="nav-progress"]');
  await waitForSelector(cdp, ".progress-screen");
  screens.progress = await captureScreen(cdp, "progress", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.progress], verbose);

  await click(cdp, '[data-action="nav-home"]');
  await waitForSelector(cdp, ".home-hero");
  await openTaskWithDiff(cdp);
  screens.task = await captureScreen(cdp, "task", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.task], verbose);
  await cdp.send("Fetch.disable");

  await click(cdp, "#topbar-back");
  await waitForSelector(cdp, ".task-list");
  await click(cdp, '[data-action="nav-home"]');
  await waitForSelector(cdp, ".home-hero");

  await click(cdp, '.route-row[data-lecture="0"]');
  await waitForSelector(cdp, ".lecture-screen");
  screens.lecture = await captureScreen(cdp, "lecture", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.lecture], verbose);

  await click(cdp, '[data-action="open-summary"]');
  await waitForSelector(cdp, ".summary-screen");
  screens.summary = await captureScreen(cdp, "summary", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.summary], verbose);

  await click(cdp, "#topbar-back");
  await waitForSelector(cdp, ".lecture-screen");
  await click(cdp, "#topbar-back");
  await waitForSelector(cdp, ".home-hero");

  /* #47: отдельной строки «Повторение» больше нет. Квиз снимаем из карточки
     плана: первый пункт — вопрос, очередь из одного вопроса доходит до
     результата за один шаг. Поэтому эталон quiz/result снят на одном вопросе —
     CSS тот же, меняется только содержимое сессии. */
  await click(cdp, '[data-action="plan-start"]');
  await waitForSelector(cdp, ".quiz-screen");
  await selectWrongOption(cdp);
  await click(cdp, '[data-action="check"]');
  await waitForSelector(cdp, ".feedback");
  screens.quiz = await captureScreen(cdp, "quiz", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.quiz], verbose);

  for (let step = 0; step < 12; step += 1) {
    if (await evaluate(cdp, '!!document.querySelector(".result-screen")')) break;
    if (await evaluate(cdp, '!!document.querySelector("[data-action=select]:not([disabled])")')) {
      await selectWrongOption(cdp);
      await sleep(40);
    }
    if (await evaluate(cdp, '!!document.querySelector("[data-action=check]")')) {
      await click(cdp, '[data-action="check"]');
      await waitForSelector(cdp, ".feedback", 5000);
    }
    if (await evaluate(cdp, '!!document.querySelector("[data-action=next]")')) {
      await click(cdp, '[data-action="next"]');
      await sleep(120);
    }
  }
  await waitForSelector(cdp, ".result-screen", 10000);
  screens.result = await captureScreen(cdp, "result", [...COMMON_SELECTORS, ...SCREEN_SELECTORS.result], verbose);

  return screens;
};

/* ------------------------------------------------------------------ */
/* Сравнение                                                          */
/* ------------------------------------------------------------------ */

const orderedKeys = (first, second) => {
  const result = [...first];
  for (const key of second) if (!result.includes(key)) result.push(key);
  return result;
};

const formatValue = (value) => (typeof value === "string" ? JSON.stringify(value) : String(value));

const diffBaseline = (baseline, current) => {
  const diffs = [];
  const add = (screen, width, theme, selector, prop, was, became) => {
    diffs.push({ screen, width, theme, selector, prop, was, became });
  };
  /* Новый формат — экраны в корне; старый (с обёрткой screens) тоже читаем. */
  const knownScreens =
    baseline.screens && typeof baseline.screens === "object" ? baseline.screens : baseline;
  for (const screen of orderedKeys(SCREEN_ORDER, Object.keys(knownScreens))) {
    const expected = knownScreens[screen];
    const actual = current[screen] || (current.screens && current.screens[screen]);
    if (!actual) {
      add(screen, "—", "—", "—", "—", "экран есть", "экрана нет");
      continue;
    }
    if (!expected) {
      add(screen, "—", "—", "—", "—", "экрана нет", "экран появился");
      continue;
    }
    for (const width of orderedKeys(WIDTHS.map(String), Object.keys(expected))) {
      const expectedByTheme = expected[width];
      const actualByTheme = actual[width];
      if (!actualByTheme) {
        add(screen, width, "—", "—", "—", "ширина есть", "ширины нет");
        continue;
      }
      for (const theme of orderedKeys(THEMES, Object.keys(expectedByTheme || {}))) {
        const expectedSelectors = expectedByTheme?.[theme];
        const actualSelectors = actualByTheme[theme];
        if (!actualSelectors) {
          add(screen, width, theme, "—", "—", "тема есть", "темы нет");
          continue;
        }
        for (const selector of orderedKeys(actualSelectors ? Object.keys(actualSelectors) : [], expectedSelectors ? Object.keys(expectedSelectors) : [])) {
          const was = expectedSelectors ? expectedSelectors[selector] : undefined;
          const became = actualSelectors ? actualSelectors[selector] : undefined;
          if (was === undefined) {
            add(screen, width, theme, selector, "—", "селектора нет", "селектор появился");
            continue;
          }
          if (became === undefined) {
            add(screen, width, theme, selector, "—", "селектор есть", "селектора нет");
            continue;
          }
          const wasMissing = Boolean(was && was.__missing);
          const becameMissing = Boolean(became && became.__missing);
          if (wasMissing !== becameMissing) {
            add(screen, width, theme, selector, "—", wasMissing ? "элемента нет" : "элемент есть", becameMissing ? "элемента нет" : "элемент есть");
            continue;
          }
          if (wasMissing) continue;
          for (const prop of orderedKeys(PROPS, Object.keys(was || {}))) {
            const oldValue = was ? was[prop] : undefined;
            const newValue = became ? became[prop] : undefined;
            if (oldValue === newValue) continue;
            add(screen, width, theme, selector, prop, oldValue, newValue);
          }
        }
      }
    }
  }
  return diffs;
};

const printDiffs = (diffs) => {
  process.stdout.write(`РАСХОЖДЕНИЯ: ${diffs.length}\n`);
  for (const diff of diffs) {
    process.stdout.write(
      `${diff.screen} | ${diff.width} | ${diff.theme} | ${diff.selector} | ${diff.prop} | было: ${formatValue(diff.was)} → стало: ${formatValue(diff.became)}\n`
    );
  }
};

/* ------------------------------------------------------------------ */
/* main                                                               */
/* ------------------------------------------------------------------ */

const main = async () => {
  const options = parseArgs();
  shotsDir = options.shots;
  let server = null;
  let chrome = null;

  const cleanup = () => {
    try { chrome?.cleanup(); } catch (error) { /* noop */ }
    try { server?.close(); } catch (error) { /* noop */ }
  };
  process.on("exit", cleanup);
  process.on("SIGINT", () => {
    cleanup();
    process.exit(130);
  });

  let base = options.base;
  if (!(await probeBase(base))) {
    if (options.baseExplicit) throw new Error(`Сервер не отвечает: ${base}`);
    server = await startStaticServer();
    base = `http://127.0.0.1:${server.address().port}/`;
    process.stderr.write(`Сервер 8123 не отвечает — поднял временный: ${base}\n`);
  }
  if (!base.endsWith("/")) base += "/";

  chrome = await startChrome(options.chrome);
  let cdp;
  try {
    cdp = await connect(chrome.port);
    const screens = await collect(cdp, base, options.mode === "save");
    /* Ровно { screen: { width: { theme: { selector: { prop: value } } } } } —
       без метаданных: их место в design/baseline/README.md. */
    const current = {};
    for (const screen of SCREEN_ORDER) current[screen] = screens[screen];
    const text = `${JSON.stringify(current, null, 2)}\n`;

    if (options.mode === "save") {
      mkdirSync(dirname(options.baseline), { recursive: true });
      writeFileSync(options.baseline, text);
      const perScreen = SCREEN_ORDER.map((screen) => {
        const selectors = new Set();
        const state = current[screen];
        for (const width of WIDTHS.map(String)) {
          for (const theme of THEMES) {
            Object.keys(state[width][theme]).forEach((selector) => selectors.add(selector));
          }
        }
        return `${screen}=${selectors.size}`;
      });
      process.stdout.write(
        `Сохранено: ${options.baseline}\n` +
          `Экранов: ${SCREEN_ORDER.length}, состояний: ${SCREEN_ORDER.length * WIDTHS.length * THEMES.length}, ` +
          `свойств: ${PROPS.length}, селекторов: ${perScreen.join(", ")}\n`
      );
      return;
    }

    if (!existsSync(options.baseline)) {
      throw new Error(`Нет эталона ${options.baseline}; сначала запусти npm run css:baseline`);
    }
    let baseline;
    try {
      baseline = JSON.parse(readFileSync(options.baseline, "utf8"));
    } catch (error) {
      throw new Error(`Эталон не читается как JSON: ${error.message}`);
    }
    const diffs = diffBaseline(baseline, current);
    if (diffs.length > 0) {
      printDiffs(diffs);
      process.exitCode = 1;
      return;
    }
    /* Ноль расхождений — тихий успех, без вывода. */
  } finally {
    try { cdp?.ws.close(); } catch (error) { /* noop */ }
    chrome.cleanup();
    if (server) server.close();
  }
};

main().catch((error) => {
  process.stderr.write(`css-baseline: ${error.message}\n`);
  process.exitCode = 1;
});
