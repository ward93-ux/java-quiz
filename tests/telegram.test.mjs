/* Ядро fullscreen в Telegram Mini Apps: guard, состояния, инсеты, классы.
   Без браузера: document/window/WebApp — лёгкие стабы, таймеры — очередь. */

let passed = 0;
let failed = 0;

const test = (name, fn) => {
  try {
    fn();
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

const classList = () => {
  const set = new Set();
  return {
    add: (...names) => names.forEach((name) => set.add(name)),
    remove: (...names) => names.forEach((name) => set.delete(name)),
    toggle: (name, force) => {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) set.add(name);
      else set.delete(name);
      return Boolean(force);
    },
    contains: (name) => set.has(name),
  };
};

const makeElement = () => ({
  classList: classList(),
  dataset: {},
  style: {
    props: {},
    setProperty(name, value) {
      this.props[name] = value;
    },
  },
});

let root = makeElement();
let body = makeElement();

const mountDocument = () => {
  root = makeElement();
  body = makeElement();
  globalThis.document = { documentElement: root, body };
};

mountDocument();

const store = new Map([["java-quiz.theme.v1", "dark"]]);
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};

const fakeWindow = {
  matchMedia: () => ({ matches: false, addEventListener() {} }),
  Telegram: { WebApp: null },
};
globalThis.window = fakeWindow;

const consoleErrors = [];
const originalConsoleError = console.error;
console.error = (...args) => consoleErrors.push(args);

const {
  setupTelegram,
  getFullscreenState,
  isFullscreen,
  isFullscreenSupported,
  requestFullscreen,
  exitFullscreen,
  toggleFullscreen,
  resolveTopInset,
  resolveBottomInset,
  FULLSCREEN_PENDING_MS,
  FULLSCREEN_CONFIRM_MS,
  FULLSCREEN_CONTENT_FALLBACK,
} = await import("../js/telegram.js");

const makeTimers = () => {
  const queue = [];
  return {
    queue,
    setTimeout(fn, ms) {
      const item = { fn, ms };
      queue.push(item);
      return item;
    },
    clearTimeout(item) {
      const index = queue.indexOf(item);
      if (index >= 0) queue.splice(index, 1);
    },
    runOne() {
      const item = queue.shift();
      if (item) item.fn();
      return item;
    },
  };
};

const makeApp = (over = {}) => ({
  initData: "query_id=test",
  isExpanded: true,
  isFullscreen: false,
  safeAreaInset: { top: 0, bottom: 0, left: 0, right: 0 },
  contentSafeAreaInset: { top: 0, bottom: 0 },
  version: "8.0",
  calls: { request: 0, exit: 0 },
  handlers: {},
  isVersionAtLeast(version) {
    return Number(this.version) >= Number(version);
  },
  requestFullscreen() {
    this.calls.request += 1;
  },
  exitFullscreen() {
    this.calls.exit += 1;
  },
  onEvent(name, fn) {
    (this.handlers[name] = this.handlers[name] || []).push(fn);
  },
  emit(name, arg) {
    (this.handlers[name] || []).forEach((fn) => fn(arg));
  },
  ready() {},
  expand() {},
  disableVerticalSwipes() {},
  setHeaderColor() {},
  setBackgroundColor() {},
  setBottomBarColor() {},
  BackButton: { onClick() {}, show() {}, hide() {} },
  HapticFeedback: { impactOccurred() {} },
  ...over,
});

const setup = (app, options = {}) => {
  fakeWindow.Telegram.WebApp = app;
  mountDocument();
  const timers = options.timers || makeTimers();
  const result = setupTelegram({ timers, ...options });
  return { app, timers, result };
};

/* ---------- Guard и старые клиенты ---------- */

test("guard <8.0: поддержки нет, request/exit не вызываются", () => {
  const app = makeApp({ version: "7.9" });
  const { timers, result } = setup(app);
  assert(result === true, "setupTelegram вернул false");
  assert(isFullscreenSupported() === false, "поддержка 7.9");
  assert(getFullscreenState() === "unsupported", getFullscreenState());
  assert(requestFullscreen() === false, "request на 7.9");
  assert(exitFullscreen() === false, "exit на 7.9");
  assert(app.calls.request === 0 && app.calls.exit === 0, JSON.stringify(app.calls));
  assert(timers.queue.length === 0, "появился таймер");
  assert(root.dataset.tgFullscreen === "unsupported", root.dataset.tgFullscreen);
  assert(!root.classList.contains("is-tg-fullscreen"), "класс fullscreen на 7.9");
});

test("нет API: setup возвращает false, классов Telegram нет", () => {
  fakeWindow.Telegram.WebApp = null;
  mountDocument();
  const result = setupTelegram({ timers: makeTimers() });
  assert(result === false, "setup без API");
  assert(getFullscreenState() === "unsupported", getFullscreenState());
  assert(!root.classList.contains("is-telegram"), "html.is-telegram без API");
  assert(root.dataset.tgFullscreen === "unsupported", root.dataset.tgFullscreen);
  assert(requestFullscreen() === false, "request без API");
});

test("нет методов fullscreen: поддержки нет, вызовов нет", () => {
  const app = makeApp({ requestFullscreen: undefined, exitFullscreen: undefined });
  setup(app);
  assert(isFullscreenSupported() === false, "поддержка без методов");
  assert(getFullscreenState() === "unsupported", getFullscreenState());
  assert(requestFullscreen() === false, "request без методов");
  assert(app.calls.request === 0, "request вызван");
});

test("нет isVersionAtLeast: клиент < 6.1 не поддерживается", () => {
  const app = makeApp({ isVersionAtLeast: undefined });
  setup(app);
  assert(isFullscreenSupported() === false, "поддержка без isVersionAtLeast");
  assert(requestFullscreen() === false, "request без isVersionAtLeast");
});

/* ---------- Инсеты и классы ---------- */

test("T = safe + content (не max), B = сумма; классы на html", () => {
  const app = makeApp({
    isFullscreen: true,
    safeAreaInset: { top: 59, bottom: 24 },
    contentSafeAreaInset: { top: 46, bottom: 10 },
  });
  setup(app);
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(isFullscreen() === true, "isFullscreen false");
  assert(root.style.props["--jq-top"] === "105px", root.style.props["--jq-top"]);
  assert(root.style.props["--jq-bottom"] === "34px", root.style.props["--jq-bottom"]);
  assert(root.classList.contains("is-telegram"), "html.is-telegram");
  assert(root.classList.contains("is-tg-fullscreen"), "html.is-tg-fullscreen");
  assert(root.dataset.tgFullscreen === "fullscreen", root.dataset.tgFullscreen);
  assert(body.classList.contains("is-telegram"), "body legacy-класс потерян");
  assert(body.classList.contains("is-tg-fullscreen"), "body legacy fullscreen потерян");
  assert(resolveTopInset({ fullscreen: true, safe: { top: 59 }, content: { top: 46 } }) === 105, "resolveTopInset");
  assert(resolveTopInset({ fullscreen: false, safe: { top: 59 }, content: { top: 46 } }) === 0, "expanded top");
  assert(resolveBottomInset({ safe: { bottom: 24 }, content: { bottom: 10 } }) === 34, "resolveBottomInset");
});

test("expanded: top 0 (не max), снизу сумма, класса fullscreen нет", () => {
  const app = makeApp({
    isFullscreen: false,
    safeAreaInset: { top: 20, bottom: 12 },
    contentSafeAreaInset: { top: 0, bottom: 8 },
  });
  const { result } = setup(app);
  assert(result === true, "setup");
  assert(getFullscreenState() === "expanded", getFullscreenState());
  assert(root.style.props["--jq-top"] === "0px", root.style.props["--jq-top"]);
  assert(root.style.props["--jq-bottom"] === "20px", root.style.props["--jq-bottom"]);
  assert(!root.classList.contains("is-tg-fullscreen"), "fullscreen-класс в expanded");
  assert(root.classList.contains("is-telegram"), "html.is-telegram");
  assert(app.calls.request === 0, "автозапрос fullscreen");
});

test("content.top > 0 при старте подтверждает fullscreen без request", () => {
  const app = makeApp({
    isFullscreen: false,
    safeAreaInset: { top: 47, bottom: 34 },
    contentSafeAreaInset: { top: 46, bottom: 0 },
  });
  setup(app);
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(root.style.props["--jq-top"] === "93px", root.style.props["--jq-top"]);
  assert(app.calls.request === 0, "request при старте");
});

test("stale isFullscreen + content 0 → confirming 500 мс → expanded", () => {
  const app = makeApp({
    isFullscreen: true,
    platform: "ios",
    safeAreaInset: { top: 59, bottom: 34 },
    contentSafeAreaInset: { top: 0, bottom: 0 },
  });
  const { timers } = setup(app);
  assert(getFullscreenState() === "confirming", getFullscreenState());
  assert(isFullscreen() === false, "confirming не fullscreen");
  assert(root.dataset.tgFullscreen === "confirming", root.dataset.tgFullscreen);
  assert(!root.classList.contains("is-tg-fullscreen"), "класс fullscreen в confirming");
  assert(root.style.props["--jq-top"] === "0px", root.style.props["--jq-top"]);
  assert(timers.queue.length === 1, `таймеров: ${timers.queue.length}`);
  assert(timers.queue[0].ms === FULLSCREEN_CONFIRM_MS, `ms: ${timers.queue[0].ms}`);
  assert(app.calls.request === 0, "request при confirming");
  timers.runOne();
  assert(getFullscreenState() === "expanded", getFullscreenState());
  assert(root.style.props["--jq-top"] === "0px", "top после timeout");
  assert(!root.classList.contains("is-tg-fullscreen"), "класс после timeout");
});

test("confirming + contentSafeAreaChanged > 0 → fullscreen, таймер снят", () => {
  const app = makeApp({
    isFullscreen: true,
    platform: "ios",
    safeAreaInset: { top: 59, bottom: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0 },
  });
  const { timers } = setup(app);
  assert(getFullscreenState() === "confirming", getFullscreenState());
  app.contentSafeAreaInset = { top: 46, bottom: 0 };
  app.emit("contentSafeAreaChanged");
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(root.style.props["--jq-top"] === "105px", root.style.props["--jq-top"]);
  assert(timers.queue.length === 0, "таймер confirming остался");
});

test("activated переоценивает confirming по content", () => {
  const app = makeApp({
    isFullscreen: true,
    platform: "ios",
    safeAreaInset: { top: 59, bottom: 0 },
    contentSafeAreaInset: { top: 0, bottom: 0 },
  });
  const { timers } = setup(app);
  assert(getFullscreenState() === "confirming", getFullscreenState());
  app.contentSafeAreaInset = { top: 46, bottom: 0 };
  app.emit("activated");
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(root.style.props["--jq-top"] === "105px", root.style.props["--jq-top"]);
  assert(timers.queue.length === 0, "таймер confirming остался");
});

test("fallback content: ios/android 46, web/webk 56, weba 59, tdesktop 46", () => {
  assert(FULLSCREEN_CONTENT_FALLBACK.ios === 46, "ios");
  assert(FULLSCREEN_CONTENT_FALLBACK.android === 46, "android");
  assert(FULLSCREEN_CONTENT_FALLBACK.web === 56, "web");
  assert(FULLSCREEN_CONTENT_FALLBACK.webk === 56, "webk");
  assert(FULLSCREEN_CONTENT_FALLBACK.weba === 59, "weba");
  assert(FULLSCREEN_CONTENT_FALLBACK.tdesktop === 46, "tdesktop");
  assert(
    resolveTopInset({ fullscreen: true, platform: "ios", safe: { top: 59 }, content: { top: 0 } }) === 105,
    "ios 59+46"
  );
  assert(
    resolveTopInset({ fullscreen: true, platform: "android", safe: { top: 24 }, content: { top: 0 } }) === 70,
    "android 24+46"
  );
  assert(
    resolveTopInset({ fullscreen: true, platform: "web", safe: { top: 0 }, content: { top: 0 } }) === 56,
    "web 0+56"
  );
  assert(
    resolveTopInset({ fullscreen: true, platform: "weba", safe: { top: 0 }, content: { top: 0 } }) === 59,
    "weba 0+59"
  );
  assert(
    resolveTopInset({ fullscreen: true, platform: "tdesktop", safe: { top: 0 }, content: { top: 0 } }) === 46,
    "tdesktop 0+46"
  );
  assert(
    resolveTopInset({ fullscreen: true, platform: "ios", safe: { top: 59 }, content: { top: 46 } }) === 105,
    "content приоритетнее fallback"
  );
  assert(
    resolveTopInset({ fullscreen: false, platform: "ios", safe: { top: 59 }, content: { top: 0 } }) === 0,
    "expanded top"
  );
  assert(
    resolveTopInset({ isFullscreen: true, platform: "ios", safe: { top: 59 }, content: { top: 0 } }) === 105,
    "alias isFullscreen"
  );
});

test("fullscreenChanged true + content 0 → fullscreen с fallback T", () => {
  const app = makeApp({
    isFullscreen: false,
    platform: "ios",
    safeAreaInset: { top: 59, bottom: 34 },
    contentSafeAreaInset: { top: 0, bottom: 0 },
  });
  setup(app);
  assert(getFullscreenState() === "expanded", getFullscreenState());
  app.isFullscreen = true;
  app.emit("fullscreenChanged");
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(isFullscreen() === true, "isFullscreen");
  assert(root.style.props["--jq-top"] === "105px", root.style.props["--jq-top"]);
  assert(root.classList.contains("is-tg-fullscreen"), "класс html");
});

test("initData пустой: вендор SDK не включает TG-классы", () => {
  const app = makeApp({ initData: "", version: "8.0" });
  const { result } = setup(app);
  assert(result === false, "setup без initData");
  assert(getFullscreenState() === "unsupported", getFullscreenState());
  assert(!root.classList.contains("is-telegram"), "html.is-telegram без initData");
  assert(!body.classList.contains("is-telegram"), "body.is-telegram без initData");
  assert(!root.classList.contains("is-tg-fullscreen"), "fullscreen без initData");
  assert(root.dataset.tgFullscreen === "unsupported", root.dataset.tgFullscreen);
  assert(requestFullscreen() === false, "request без initData");
  assert(app.calls.request === 0, "request вызван без initData");
});

/* ---------- Pending / ALREADY / UNSUPPORTED ---------- */

test("pending-enter: один request, таймаут 1500 → expanded", () => {
  const app = makeApp();
  const { timers } = setup(app);
  assert(getFullscreenState() === "expanded", getFullscreenState());
  assert(requestFullscreen() === true, "request не принят");
  assert(getFullscreenState() === "pending-enter", getFullscreenState());
  assert(app.calls.request === 1, `request: ${app.calls.request}`);
  assert(timers.queue.length === 1, `таймеров: ${timers.queue.length}`);
  assert(timers.queue[0].ms === FULLSCREEN_PENDING_MS, `ms: ${timers.queue[0].ms}`);
  assert(root.style.props["--jq-top"] === "0px", "top в pending");
  timers.runOne();
  assert(getFullscreenState() === "expanded", getFullscreenState());
  assert(app.calls.request === 1, "повторный request");
});

test("pending-enter + ALREADY_FULLSCREEN → fullscreen, таймер снят", () => {
  const app = makeApp();
  const { timers } = setup(app);
  requestFullscreen();
  app.emit("fullscreenFailed", { error: "ALREADY_FULLSCREEN" });
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(isFullscreen() === true, "isFullscreen");
  assert(timers.queue.length === 0, "таймер остался");
  assert(app.calls.request === 1, "повторный request");
});

test("pending-enter + UNSUPPORTED → unsupported, колбэк один раз", () => {
  const app = makeApp();
  let unsupported = 0;
  const { timers } = setup(app, { onFullscreenUnsupported: () => { unsupported += 1; } });
  requestFullscreen();
  app.emit("fullscreenFailed", { error: "UNSUPPORTED" });
  assert(getFullscreenState() === "unsupported", getFullscreenState());
  assert(unsupported === 1, `колбэков: ${unsupported}`);
  assert(timers.queue.length === 0, "таймер остался");
  assert(requestFullscreen() === false, "повторный request");
  assert(unsupported === 1, "повторный toast-колбэк");
});

test("pending-enter + неизвестная ошибка → expanded", () => {
  const app = makeApp();
  setup(app);
  requestFullscreen();
  app.emit("fullscreenFailed", { error: "SOMETHING_ELSE" });
  assert(getFullscreenState() === "expanded", getFullscreenState());
});

test("exit: pending-exit → fullscreenChanged false → expanded", () => {
  const app = makeApp({
    isFullscreen: true,
    safeAreaInset: { top: 59, bottom: 34 },
    contentSafeAreaInset: { top: 46, bottom: 0 },
  });
  const { timers } = setup(app);
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(exitFullscreen() === true, "exit не принят");
  assert(getFullscreenState() === "pending-exit", getFullscreenState());
  assert(app.calls.exit === 1, `exit: ${app.calls.exit}`);
  assert(timers.queue.length === 1, "нет таймера exit");
  assert(timers.queue[0].ms === FULLSCREEN_PENDING_MS, `ms: ${timers.queue[0].ms}`);
  assert(root.style.props["--jq-top"] === "105px", "top в pending-exit");
  assert(isFullscreen() === true, "pending-exit не fullscreen");
  app.isFullscreen = false;
  app.emit("fullscreenChanged");
  assert(getFullscreenState() === "expanded", getFullscreenState());
  assert(isFullscreen() === false, "isFullscreen после exit");
  assert(root.style.props["--jq-top"] === "0px", "top после exit");
  assert(!root.classList.contains("is-tg-fullscreen"), "класс после exit");
  assert(timers.queue.length === 0, "таймер после события");
});

test("pending-exit + ALREADY_FULLSCREEN → expanded (iOS)", () => {
  const app = makeApp({ isFullscreen: true, contentSafeAreaInset: { top: 46, bottom: 0 } });
  setup(app);
  exitFullscreen();
  app.emit("fullscreenFailed", { error: "ALREADY_FULLSCREEN" });
  assert(getFullscreenState() === "expanded", getFullscreenState());
});

test("pending-exit + UNSUPPORTED → остаёмся fullscreen, колбэк один раз", () => {
  const app = makeApp({ isFullscreen: true, contentSafeAreaInset: { top: 46, bottom: 0 } });
  let unsupported = 0;
  setup(app, { onFullscreenUnsupported: () => { unsupported += 1; } });
  exitFullscreen();
  app.emit("fullscreenFailed", { error: "UNSUPPORTED" });
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(unsupported === 1, `колбэков: ${unsupported}`);
  assert(isFullscreen() === true, "isFullscreen");
});

test("pending-exit + таймаут → возврат в fullscreen", () => {
  const app = makeApp({ isFullscreen: true, contentSafeAreaInset: { top: 46, bottom: 0 } });
  const { timers } = setup(app);
  exitFullscreen();
  timers.runOne();
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
});

test("toggle: expanded → request, pending → no-op, fullscreen → exit", () => {
  const app = makeApp();
  setup(app);
  assert(toggleFullscreen() === true, "toggle в expanded");
  assert(getFullscreenState() === "pending-enter", getFullscreenState());
  assert(toggleFullscreen() === false, "toggle в pending");
  assert(app.calls.request === 1, "лишний request");
  app.isFullscreen = true;
  app.emit("fullscreenChanged");
  assert(toggleFullscreen() === true, "toggle в fullscreen");
  assert(app.calls.exit === 1, "exit не вызван");
  assert(getFullscreenState() === "pending-exit", getFullscreenState());
});

/* ---------- Внешние события ---------- */

test("fullscreenChanged true извне → fullscreen и T", () => {
  const app = makeApp();
  setup(app);
  app.isFullscreen = true;
  app.safeAreaInset = { top: 47, bottom: 34 };
  app.contentSafeAreaInset = { top: 46, bottom: 0 };
  app.emit("fullscreenChanged");
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(root.style.props["--jq-top"] === "93px", root.style.props["--jq-top"]);
  assert(root.classList.contains("is-tg-fullscreen"), "класс html");
});

test("contentSafeAreaChanged подтверждает внешний вход (content > 0)", () => {
  const app = makeApp();
  setup(app);
  /* даже если isFullscreen ещё не обновился — content.top > 0 подтверждает */
  app.safeAreaInset = { top: 59, bottom: 0 };
  app.contentSafeAreaInset = { top: 46, bottom: 0 };
  app.emit("contentSafeAreaChanged");
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
  assert(root.style.props["--jq-top"] === "105px", root.style.props["--jq-top"]);
});

test("fullscreenFailed без pending: ALREADY по isFullscreen", () => {
  const app = makeApp({ isFullscreen: false });
  setup(app);
  app.emit("fullscreenFailed", { error: "ALREADY_FULLSCREEN" });
  assert(getFullscreenState() === "expanded", getFullscreenState());
  app.isFullscreen = true;
  app.emit("fullscreenFailed", { error: "ALREADY_FULLSCREEN" });
  assert(getFullscreenState() === "fullscreen", getFullscreenState());
});

test("0 console.error за все сценарии", () => {
  assert(consoleErrors.length === 0, `console.error: ${consoleErrors.length}`);
});

console.log(`\n${passed} / ${passed + failed} проверок прошло`);
if (failed) process.exit(1);

/* восстановить консоль для остальных файлов не нужно: процесс отдельный */
void originalConsoleError;
