/* #111: замер холодного старта на throttled mobile.
   Usage: node tools/perf-baseline.mjs [url]
   Печатает JSON и markdown-блок для docs/performance-baseline.md. */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL_TO_TEST = process.argv[2] || process.env.PERF_URL || "https://ward93-ux.github.io/java-quiz/";
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PORT = Number(process.env.PERF_PORT || 9223);
const NETWORK = {
  offline: false,
  latency: 150,
  downloadThroughput: (1.6 * 1024 * 1024) / 8,
  uploadThroughput: (750 * 1024) / 8,
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

if (!existsSync(CHROME)) {
  console.error(`Chrome не найден: ${CHROME}`);
  process.exit(1);
}
if (typeof WebSocket === "undefined") {
  console.error("Нужен Node 22+ с глобальным WebSocket");
  process.exit(1);
}

const profile = mkdtempSync(join(tmpdir(), "jq-perf-"));
let chrome;
let ws;
const cleanup = () => {
  try { ws?.close(); } catch {}
  try { chrome?.kill("SIGKILL"); } catch {}
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
};
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });

const waitForJson = async (path, timeout = 15000) => {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const response = await fetch(`http://127.0.0.1:${PORT}${path}`);
      if (response.ok) return response.json();
    } catch {}
    await sleep(100);
  }
  throw new Error(`Chrome не поднялся: ${path}`);
};

const connect = async () => {
  chrome = spawn(CHROME, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-crash-reporter",
    "--disable-dev-shm-usage",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-default-apps",
    "--disable-sync",
    "--metrics-recording-only",
    "about:blank",
  ], { stdio: "ignore" });

  await waitForJson("/json/version");
  const targets = await waitForJson("/json/list");
  const page = targets.find((target) => target.type === "page");
  if (!page?.webSocketDebuggerUrl) throw new Error("Chrome: нет page target");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  ws = socket;
  let id = 0;
  const pending = new Map();
  const events = new Map();
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(message.error.message));
      else resolve(message.result);
      return;
    }
    const handlers = events.get(message.method) || [];
    handlers.forEach((handler) => handler(message.params));
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const callId = ++id;
      pending.set(callId, { resolve, reject });
      socket.send(JSON.stringify({ id: callId, method, params }));
    });
  const once = (method) =>
    new Promise((resolve) => {
      const handler = (params) => {
        const list = events.get(method) || [];
        events.set(method, list.filter((item) => item !== handler));
        resolve(params);
      };
      events.set(method, [...(events.get(method) || []), handler]);
    });
  return { send, once };
};

const evaluate = async (send, expression) => {
  const result = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || "evaluate failed");
  }
  return result.result.value;
};

const main = async () => {
  const { send, once } = await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Network.emulateNetworkConditions", NETWORK);
  await send("Emulation.setDeviceMetricsOverride", {
    width: 390,
    height: 844,
    deviceScaleFactor: 3,
    mobile: true,
  });
  await send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `window.__perfLongTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            window.__perfLongTasks.push({ start: entry.startTime, duration: entry.duration });
          }
        }).observe({ type: "longtask", buffered: true });
      } catch (error) {}`,
  });

  const loaded = once("Page.loadEventFired");
  const testUrl = new URL(URL_TO_TEST);
  testUrl.searchParams.set("rum-test", "1");
  await send("Page.navigate", { url: testUrl.href });
  await loaded;

  const started = Date.now();
  while (Date.now() - started < 15000) {
    const ready = await evaluate(send, "Boolean(document.querySelector('.home-hero'))");
    if (ready) break;
    await sleep(50);
  }
  const result = await evaluate(send, `(() => {
    const nav = performance.getEntriesByType("navigation")[0] || {};
    const paints = Object.fromEntries(performance.getEntriesByType("paint").map((entry) => [entry.name, entry.startTime]));
    const resources = performance.getEntriesByType("resource");
    const transfer = resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0);
    const encoded = resources.reduce((sum, entry) => sum + (entry.encodedBodySize || 0), 0);
    const longTasks = window.__perfLongTasks || [];
    return {
      ready: performance.now(),
      fcp: paints["first-contentful-paint"] || null,
      lcp: null,
      domContentLoaded: nav.domContentLoadedEventEnd || null,
      load: nav.loadEventEnd || null,
      domInteractive: nav.domInteractive || null,
      transferBytes: transfer,
      encodedBytes: encoded,
      requests: resources.length,
      longTasks: longTasks.length,
      longTaskMs: longTasks.reduce((sum, entry) => sum + entry.duration, 0),
      maxLongTaskMs: longTasks.reduce((max, entry) => Math.max(max, entry.duration), 0),
      scripts: resources.filter((entry) => /\\.js(\\?|$)/.test(entry.name)).map((entry) => ({
        name: entry.name.replace(location.origin, ""),
        transferSize: entry.transferSize || 0,
      })),
    };
  })()`);
  await sleep(2500);
  const markdown = `## ${URL_TO_TEST}\n\nХолодный старт, Fast 3G, CPU 4×, viewport 390×844.\n\n| Метрика | Значение |\n|---|---:|\n| App ready (proxy TTI) | ${Math.round(result.ready)} мс |\n| FCP | ${result.fcp ? Math.round(result.fcp) : "—"} мс |\n| DOMContentLoaded | ${result.domContentLoaded ? Math.round(result.domContentLoaded) : "—"} мс |\n| DOM interactive | ${result.domInteractive ? Math.round(result.domInteractive) : "—"} мс |\n| Load | ${result.load ? Math.round(result.load) : "—"} мс |\n| Long tasks | ${result.longTasks} / ${Math.round(result.longTaskMs)} мс |\n| Max long task | ${Math.round(result.maxLongTaskMs)} мс |\n| Requests | ${result.requests} |\n| Transfer | ${Math.round(result.transferBytes / 1024)} КБ |\n| Encoded | ${Math.round(result.encodedBytes / 1024)} КБ |\n`;
  console.log(markdown);
  console.log(JSON.stringify(result, null, 2));
  cleanup();
  process.exit(0);
};

main().catch((error) => {
  console.error(error.stack || error.message);
  cleanup();
  process.exit(1);
});
