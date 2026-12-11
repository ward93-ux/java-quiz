/* Интеграция с Telegram Mini Apps: viewport, fullscreen-состояние,
   системная кнопка «назад», подтверждение закрытия, вибрация.
   В браузере все функции — пустышки. Ядро fullscreen (H2): версия не поднята. */

import { themeColor } from "./theme.js?v=0.279";

const webApp = () => (typeof window !== "undefined" && window.Telegram && window.Telegram.WebApp) || null;

const safely = (fn) => {
  try {
    fn();
  } catch (error) {
    /* метод может отсутствовать в старых клиентах */
  }
};

export const isTelegram = () => {
  const app = webApp();
  return Boolean(app && app.initData);
};

/* ---------- Fullscreen: состояния и поддержка ---------- */

export const FULLSCREEN_PENDING_MS = 1500;
export const FULLSCREEN_CONFIRM_MS = 500;

/* content.top при fullscreen иногда приходит нулём первым кадром.
   T = safe + fallback, пока content не подтвердится (research §4.5). */
export const FULLSCREEN_CONTENT_FALLBACK = Object.freeze({
  ios: 46,
  android: 46,
  web: 56,
  webk: 56,
  weba: 59,
  tdesktop: 46,
});

/* Состояния: unsupported | expanded | confirming | pending-enter | fullscreen | pending-exit. */
let fullscreenState = "unsupported";
let pendingTimer = null;
let boundApp = null;
let unsupportedHandler = null;
let changeHandler = null;
let viewportHandler = null;

const defaultTimers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id),
};
let timers = defaultTimers;

const clearPending = () => {
  if (pendingTimer !== null) timers.clearTimeout(pendingTimer);
  pendingTimer = null;
};

const rootElement = () => (typeof document !== "undefined" ? document.documentElement : null);
const bodyElement = () => (typeof document !== "undefined" ? document.body : null);

const toggleClass = (element, name, force) => {
  if (element && element.classList && typeof element.classList.toggle === "function") {
    element.classList.toggle(name, force);
  }
};

const setVar = (name, value) => {
  const root = rootElement();
  if (root && root.style && typeof root.style.setProperty === "function") {
    root.style.setProperty(name, `${value}px`);
  }
};

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

/* T = safe + content; если content.top = 0 — safe + платформенный fallback. */
export const resolveTopInset = ({
  fullscreen = false,
  isFullscreen: fullscreenAlias = false,
  platform = "",
  safe = {},
  content = {},
} = {}) => {
  if (!fullscreen && !fullscreenAlias) return 0;
  const key = String(platform || "").toLowerCase();
  const fallback = Number(FULLSCREEN_CONTENT_FALLBACK[key]) || 0;
  return Math.round(num(safe.top) + (num(content.top) > 0 ? num(content.top) : fallback));
};

/* B = safe + content. */
export const resolveBottomInset = ({ safe = {}, content = {} } = {}) =>
  Math.round(num(safe.bottom) + num(content.bottom));

const confirmed = (state = fullscreenState) => state === "fullscreen" || state === "pending-exit";

export const isFullscreenSupported = (app = webApp()) => {
  if (!app) return false;
  if (typeof app.isVersionAtLeast !== "function") return false;
  let versionOk = false;
  try {
    versionOk = Boolean(app.isVersionAtLeast("8.0"));
  } catch (error) {
    versionOk = false;
  }
  return versionOk && typeof app.requestFullscreen === "function" && typeof app.exitFullscreen === "function";
};

export const getFullscreenState = () => fullscreenState;

export const isFullscreen = () => confirmed();

const notifyChange = () => {
  if (typeof changeHandler !== "function") return;
  try {
    changeHandler(fullscreenState);
  } catch (error) {
    /* колбэк приложения не должен ломать ядро */
  }
};

const applyViewport = () => {
  const app = webApp();
  if (!app) return;

  const safe = app.safeAreaInset || {};
  const content = app.contentSafeAreaInset || {};
  const full = confirmed();
  const top = resolveTopInset({ fullscreen: full, platform: app.platform, safe, content });
  const bottom = resolveBottomInset({ safe, content });
  const expanded = Boolean(app.isExpanded) || Boolean(app.isFullscreen);

  setVar("--jq-top", top);
  setVar("--jq-bottom", bottom);

  const root = rootElement();
  if (root) {
    toggleClass(root, "is-tg-fullscreen", full);
    if (root.dataset) root.dataset.tgFullscreen = fullscreenState;
  }
  const body = bodyElement();
  toggleClass(body, "is-tg-expanded", expanded);
  /* legacy-хук 0.229: body-класс остаётся для существующего CSS */
  toggleClass(body, "is-tg-fullscreen", full);

  if (typeof viewportHandler === "function") {
    try {
      viewportHandler();
    } catch (error) {
      /* приложение не должно ломать ядро */
    }
  }
};

const setState = (next) => {
  clearPending();
  const changed = fullscreenState !== next;
  fullscreenState = next;
  applyViewport();
  if (changed) notifyChange();
};

const notifyUnsupported = () => {
  if (typeof unsupportedHandler !== "function") return;
  const handler = unsupportedHandler;
  unsupportedHandler = null;
  try {
    handler();
  } catch (error) {
    /* без console.error */
  }
};

const markUnsupported = () => {
  setState("unsupported");
  notifyUnsupported();
};

const schedulePending = (next, delay = FULLSCREEN_PENDING_MS) => {
  clearPending();
  pendingTimer = timers.setTimeout(() => {
    pendingTimer = null;
    setState(next);
  }, delay);
};

/* ---------- Fullscreen: события SDK ---------- */

const handleFullscreenChanged = () => {
  const app = webApp();
  if (!app) return;
  setState(app.isFullscreen ? "fullscreen" : "expanded");
};

const handleFullscreenFailed = (arg) => {
  const app = webApp();
  if (!app) return;
  const error = arg && arg.error;
  const direction = fullscreenState;

  if (direction === "pending-enter") {
    if (error === "ALREADY_FULLSCREEN") setState("fullscreen");
    else if (error === "UNSUPPORTED") markUnsupported();
    else setState("expanded");
    return;
  }

  if (direction === "pending-exit") {
    /* iOS шлёт ALREADY_FULLSCREEN, когда уже вышли; UNSUPPORTED — остаёмся
       в fullscreen, но приложение может показать тост. */
    setState(error === "ALREADY_FULLSCREEN" ? "expanded" : "fullscreen");
    if (error === "UNSUPPORTED") notifyUnsupported();
    return;
  }

  if (error === "ALREADY_FULLSCREEN") {
    setState(app.isFullscreen ? "fullscreen" : "expanded");
    return;
  }

  if (error === "UNSUPPORTED" && fullscreenState !== "fullscreen") {
    markUnsupported();
  }
};

const handleContentSafeAreaChanged = () => {
  const app = webApp();
  if (!app) return;
  const contentTop = num((app.contentSafeAreaInset || {}).top);
  /* content.top > 0 подтверждает fullscreen, в том числе внешний вход
     (кнопка TG/Desktop): research §4.2 правило 7. */
  if (contentTop > 0 && fullscreenState !== "fullscreen" && fullscreenState !== "pending-exit") {
    setState("fullscreen");
    return;
  }
  applyViewport();
};

const handleActivated = () => {
  const app = webApp();
  if (!app) return;
  if (fullscreenState === "confirming") {
    const contentTop = num((app.contentSafeAreaInset || {}).top);
    if (contentTop > 0) {
      setState("fullscreen");
      return;
    }
    if (!app.isFullscreen) {
      setState("expanded");
      return;
    }
    /* hint ещё true, content не пришёл — confirming продолжает ждать таймер */
  }
  applyViewport();
};

const bindAppEvents = (app) => {
  if (boundApp === app) return;
  boundApp = app;
  ["viewportChanged", "safeAreaChanged"].forEach((event) =>
    safely(() => app.onEvent && app.onEvent(event, applyViewport))
  );
  safely(() => app.onEvent && app.onEvent("contentSafeAreaChanged", handleContentSafeAreaChanged));
  safely(() => app.onEvent && app.onEvent("fullscreenChanged", handleFullscreenChanged));
  safely(() => app.onEvent && app.onEvent("fullscreenFailed", handleFullscreenFailed));
  safely(() => app.onEvent && app.onEvent("activated", handleActivated));
};

/* ---------- Fullscreen: публичное API (только из клика) ---------- */

export const requestFullscreen = () => {
  const app = webApp();
  if (!app || !isFullscreenSupported(app) || fullscreenState !== "expanded") return false;
  setState("pending-enter");
  schedulePending("expanded");
  try {
    app.requestFullscreen();
  } catch (error) {
    /* SDK < 8.0 пишет в console.error до throw; guard выше не пускает.
       Любой другой throw — остаёмся в консервативном unsupported. */
    markUnsupported();
    return false;
  }
  return true;
};

export const exitFullscreen = () => {
  const app = webApp();
  if (!app || !isFullscreenSupported(app) || fullscreenState !== "fullscreen") return false;
  setState("pending-exit");
  schedulePending("fullscreen");
  try {
    app.exitFullscreen();
  } catch (error) {
    setState("fullscreen");
    return false;
  }
  return true;
};

export const toggleFullscreen = () => {
  if (fullscreenState === "expanded") return requestFullscreen();
  if (fullscreenState === "fullscreen") return exitFullscreen();
  return false;
};

/* ---------- setupTelegram ---------- */

export const setupTelegram = ({
  onBack,
  onFullscreenUnsupported,
  onFullscreenChange,
  onViewportChange,
  timers: injectedTimers,
} = {}) => {
  const app = webApp();
  const telegram = isTelegram();
  toggleClass(rootElement(), "is-telegram", telegram);
  toggleClass(bodyElement(), "is-telegram", telegram);

  if (!telegram) {
    boundApp = null;
    unsupportedHandler = null;
    changeHandler = null;
    viewportHandler = null;
    clearPending();
    fullscreenState = "unsupported";
    const root = rootElement();
    if (root) {
      toggleClass(root, "is-tg-fullscreen", false);
      if (root.dataset) root.dataset.tgFullscreen = "unsupported";
    }
    toggleClass(bodyElement(), "is-tg-fullscreen", false);
    toggleClass(bodyElement(), "is-tg-expanded", false);
    setVar("--jq-top", 0);
    setVar("--jq-bottom", 0);
    return false;
  }

  clearPending();
  unsupportedHandler = typeof onFullscreenUnsupported === "function" ? onFullscreenUnsupported : null;
  changeHandler = typeof onFullscreenChange === "function" ? onFullscreenChange : null;
  viewportHandler = typeof onViewportChange === "function" ? onViewportChange : null;
  timers =
    injectedTimers && typeof injectedTimers.setTimeout === "function" && typeof injectedTimers.clearTimeout === "function"
      ? injectedTimers
      : defaultTimers;

  const previousApp = boundApp;
  const freshApp = previousApp !== app;
  if (freshApp) {
    /* новый клиент: не тащим состояние прошлого setup (тесты/повторный init) */
    clearPending();
    fullscreenState = "unsupported";
  }
  const supported = isFullscreenSupported(app);
  if (supported) bindAppEvents(app);

  safely(() => app.ready && app.ready());
  safely(() => app.expand && app.expand());
  safely(() => app.disableVerticalSwipes && app.disableVerticalSwipes());
  /* Цвет хрома — из того же helper, что meta[theme-color] (AC-14). */
  const hex = themeColor();
  safely(() => app.setHeaderColor && app.setHeaderColor(hex));
  safely(() => app.setBackgroundColor && app.setBackgroundColor(hex));
  safely(() => app.setBottomBarColor && app.setBottomBarColor(hex));

  if (!supported) {
    clearPending();
    fullscreenState = "unsupported";
    applyViewport();
  } else if (freshApp && fullscreenState === "unsupported") {
    /* Первый setup / новый клиент. Без request: isFullscreen — hint, content
       подтверждает. hint true + content 0 → confirming 500 мс (research §4.2). */
    const contentTop = num((app.contentSafeAreaInset || {}).top);
    if (contentTop > 0) setState("fullscreen");
    else if (app.isFullscreen) {
      setState("confirming");
      schedulePending("expanded", FULLSCREEN_CONFIRM_MS);
    } else setState("expanded");
  } else {
    /* Идемпотентный повтор: состояние не сбрасываем, только инсеты. */
    applyViewport();
  }

  if (onBack) {
    safely(() =>
      app.BackButton &&
      app.BackButton.onClick(() => {
        onBack();
      })
    );
  }

  return true;
};

/* ---------- Кнопки и состояния ---------- */

export const setBackButton = (visible) => {
  const app = webApp();
  if (!app || !app.BackButton) return;
  safely(() => (visible ? app.BackButton.show() : app.BackButton.hide()));
};

export const setClosingConfirmation = (enabled) => {
  const app = webApp();
  if (!app) return;
  safely(() => (enabled ? app.enableClosingConfirmation && app.enableClosingConfirmation() : app.disableClosingConfirmation && app.disableClosingConfirmation()));
};

/* ---------- Тактильная связь ---------- */

const impact = (style) => {
  const app = webApp();
  if (!app || !app.HapticFeedback) return;
  safely(() => app.HapticFeedback.impactOccurred(style));
};

export const hapticSuccess = () => impact("medium");
export const hapticError = () => impact("rigid");
