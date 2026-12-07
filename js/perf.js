/* #111 RUM: один анонимный замер на загрузку. Без кода, ответов и профиля.
   Отправка после load/idle; ошибка сети не влияет на приложение. */

const ENDPOINT = "https://java-quiz-sync.u-vouba.workers.dev/api/perf";
const SESSION_KEY = "java-quiz.perf.sent.v1";

let readyAt = null;
let sent = false;
let scheduled = false;
let longTasks = [];
let errorCount = 0;

const safeSession = (action) => {
  try {
    return action();
  } catch (error) {
    return null;
  }
};

const collect = () => {
  const nav = performance.getEntriesByType("navigation")[0] || {};
  const paints = Object.fromEntries(
    performance.getEntriesByType("paint").map((entry) => [entry.name, entry.startTime])
  );
  const resources = performance.getEntriesByType("resource");
  const connection = navigator.connection || {};
  return {
    version: document.querySelector(".footer__version")?.textContent?.trim() || "unknown",
    appReadyMs: readyAt == null ? null : Math.round(readyAt),
    fcpMs: paints["first-contentful-paint"] ? Math.round(paints["first-contentful-paint"]) : null,
    dclMs: nav.domContentLoadedEventEnd ? Math.round(nav.domContentLoadedEventEnd) : null,
    loadMs: nav.loadEventEnd ? Math.round(nav.loadEventEnd) : null,
    domInteractiveMs: nav.domInteractive ? Math.round(nav.domInteractive) : null,
    navType: nav.type || "navigate",
    effectiveType: connection.effectiveType || "",
    rttMs: connection.rtt ? Math.round(connection.rtt) : null,
    downlinkKbps: connection.downlink ? Math.round(connection.downlink * 1024) : null,
    deviceMemory: navigator.deviceMemory || null,
    hardwareConcurrency: navigator.hardwareConcurrency || null,
    swControlled: Boolean(navigator.serviceWorker && navigator.serviceWorker.controller),
    screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
    requests: resources.length,
    transferBytes: resources.reduce((sum, entry) => sum + (entry.transferSize || 0), 0),
    longTasks: longTasks.length,
    maxLongTaskMs: longTasks.reduce((max, entry) => Math.max(max, entry.duration), 0),
    errorCount,
    isTest:
      navigator.webdriver === true ||
      /^(localhost|127\.0\.0\.1)$/i.test(location.hostname) ||
      new URLSearchParams(location.search).has("rum-test"),
  };
};

const send = () => {
  if (sent) return false;
  sent = true;
  safeSession(() => sessionStorage.setItem(SESSION_KEY, "1"));
  const payload = collect();
  const body = JSON.stringify(payload);
  try {
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, body)) return true;
  } catch (error) {}
  try {
    fetch(ENDPOINT, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body,
    }).catch(() => {});
    return true;
  } catch (error) {
    return false;
  }
};

const schedule = () => {
  if (scheduled || sent) return;
  scheduled = true;
  const run = () => setTimeout(send, 1200);
  if (document.readyState === "complete") run();
  else window.addEventListener("load", run, { once: true });
};

export const markAppReady = () => {
  if (readyAt == null) readyAt = performance.now();
  schedule();
};

export const startPerf = () => {
  if (safeSession(() => sessionStorage.getItem(SESSION_KEY))) {
    sent = true;
    return;
  }
  try {
    new PerformanceObserver((list) => {
      longTasks = longTasks.concat(list.getEntries());
    }).observe({ type: "longtask", buffered: true });
  } catch (error) {}
  window.addEventListener("error", () => {
    errorCount += 1;
  });
  window.addEventListener("pagehide", send, { once: true });
  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule, { once: true });
};
