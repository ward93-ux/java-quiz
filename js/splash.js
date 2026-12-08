/* Splash «Ось»: launch/reload home, один раз.
   Статическая разметка — index.html; здесь тайминг, skip, slow, safety, exit/handoff. */

export const SPLASH_SLOW_MS = 600;
export const SPLASH_T_CAP_MS = 2500;
export const SPLASH_SAFETY_MS = 8000;
export const SPLASH_HIDE_MS = 320;
export const SPLASH_MIN_MS = 1000;

export const shouldSkipSplash = ({
  search = "",
  pathname = "",
  historyScreen = null,
  startParam = "",
} = {}) => {
  const params = new URLSearchParams(search);
  if (params.has("smoke") || params.has("css-baseline") || params.has("preview")) return true;
  if (params.get("splash") === "off") return true;
  if (String(pathname || "").startsWith("/admin")) return true;
  if (historyScreen && historyScreen !== "home") return true;
  const start = params.get("start");
  if (start && start !== "home") return true;
  if (startParam === "review" || startParam === "progress") return true;
  return false;
};

const splashTopMode = () => {
  const attr = document.documentElement.dataset.splashTop;
  if (attr === "fullscreen" || attr === "expanded" || attr === "pwa") return attr;
  const app = window.Telegram && window.Telegram.WebApp;
  if (!app || !app.initData) return "pwa";
  return app.isFullscreen ? "fullscreen" : "expanded";
};

const reducedMotion = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

let state = null;

const clearTimer = (key) => {
  if (!state || !state[key]) return;
  window.clearTimeout(state[key]);
  state[key] = 0;
};

const clearAllTimers = () => {
  ["slowTimer", "capTimer", "safetyTimer", "hideTimer", "minTimer"].forEach(clearTimer);
};

const finish = ({ immediate = false } = {}) => {
  if (!state || state.finished) return;
  const current = state;
  state = { ...current, active: false, finished: true, exiting: false, exitQueued: false };
  clearAllTimers();
  window.removeEventListener("error", onError);
  window.removeEventListener("unhandledrejection", onError);
  document.documentElement.classList.remove("is-splash");
  document.body.classList.remove("is-splash-lock");
  if (current.el) {
    current.el.hidden = true;
    current.el.classList.remove("is-in", "is-out", "is-slow");
    current.el.dataset.state = immediate ? "done" : "exit";
  }
  try {
    window.scrollTo(0, current.scrollY || 0);
  } catch (error) {}
};

const onError = () => {
  if (!state || state.finished || state.ready) return;
  finish({ immediate: true });
};

const handoff = () => {
  if (!state || !state.el) return;
  const mark = state.el.querySelector(".sp-mark--hero");
  if (!mark) return;
  const brandline = document.documentElement.classList.contains("is-h2")
    ? document.querySelector(".h2-brandline__mark")
    : null;
  const target = brandline || document.querySelector(".brand__logo");
  if (!target || typeof target.getBoundingClientRect !== "function") return;
  const targetRect = target.getBoundingClientRect();
  if (!(targetRect.width > 0)) return;
  const hero = mark.parentElement;
  if (!hero) return;
  const heroRect = hero.getBoundingClientRect();
  const markSize = mark.offsetWidth || heroRect.width;
  if (!(markSize > 0)) return;
  const markX = heroRect.left + mark.offsetLeft;
  const markY = heroRect.top + mark.offsetTop;
  mark.style.setProperty("--hx", `${targetRect.left - markX}px`);
  mark.style.setProperty("--hy", `${targetRect.top - markY}px`);
  mark.style.setProperty("--hs", String(targetRect.width / markSize));
};

const beginExit = () => {
  if (!state || !state.el || state.finished || state.exiting) return;
  state.exiting = true;
  state.exitQueued = false;
  clearAllTimers();

  if (reducedMotion()) {
    finish({ immediate: true });
    return;
  }

  /* is-out держит splash видимым, пока is-splash снимает app hidden */
  state.el.dataset.state = "exit";
  state.el.classList.add("is-out");
  document.documentElement.classList.remove("is-splash");
  handoff();
  state.hideTimer = window.setTimeout(() => finish(), SPLASH_HIDE_MS);
};

const startExit = ({ manual = false } = {}) => {
  if (!state || !state.el || state.finished || state.exiting || state.exitQueued) return;
  if (!manual && state.hold) return;
  if (!manual && (!state.ready || (!state.tStable && !reducedMotion()))) return;

  const started = state.startedAt || performance.now();
  const remaining = Math.max(0, SPLASH_MIN_MS - (performance.now() - started));
  if (remaining > 0) {
    state.exitQueued = true;
    state.minTimer = window.setTimeout(() => {
      if (!state || state.finished) return;
      state.minTimer = 0;
      state.exitQueued = false;
      beginExit();
    }, remaining);
    return;
  }
  beginExit();
};

const maybeExit = () => {
  if (!state || state.finished || state.exiting || state.exitQueued || state.hold) return;
  if (!state.ready) return;
  if (!state.tStable && !reducedMotion()) return;
  startExit();
};

export const appReady = () => {
  if (!state || !state.active || state.finished) return;
  if (state.hold) return;
  if (state.ready) return;
  state.ready = true;
  maybeExit();
};

export const tStable = () => {
  if (!state || !state.active || state.finished) return;
  if (state.tStable) return;
  state.tStable = true;
  clearTimer("capTimer");
  maybeExit();
};

const splashApi = () => ({
  appReady,
  tStable,
  exit: () => startExit({ manual: true }),
  state: () => ({
    active: Boolean(state && state.active),
    finished: Boolean(state && state.finished),
    ready: Boolean(state && state.ready),
    tStable: Boolean(state && state.tStable),
    slow: Boolean(state && state.slow),
    hold: Boolean(state && state.hold),
    mode: (state && state.mode) || splashTopMode(),
    hidden: Boolean(state && state.el && state.el.hidden),
    startedAt: (state && state.startedAt) || 0,
    exitQueued: Boolean(state && state.exitQueued),
    minLeft:
      state && state.active && !state.finished
        ? Math.max(0, SPLASH_MIN_MS - (performance.now() - state.startedAt))
        : 0,
  }),
});

export const initSplash = () => {
  if (state) return state.active;
  const el = document.getElementById("splash");
  if (!el) {
    state = { active: false, finished: true, el: null, mode: splashTopMode(), hold: false };
    window.__splash = splashApi();
    return false;
  }

  const search = window.location.search || "";
  const skip = shouldSkipSplash({
    search,
    pathname: window.location.pathname || "",
    historyScreen: window.history.state && window.history.state.screen,
    startParam: (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initDataUnsafe
      && window.Telegram.WebApp.initDataUnsafe.start_param) || "",
  });
  if (skip) {
    el.hidden = true;
    document.documentElement.classList.remove("is-splash");
    document.body.classList.remove("is-splash-lock");
    state = { active: false, finished: true, el, mode: splashTopMode(), hold: false };
    window.__splash = splashApi();
    return false;
  }

  const params = new URLSearchParams(search);
  const qa = params.get("splash");
  const hold = qa === "start" || qa === "slow";
  const mode = splashTopMode();
  document.documentElement.dataset.splashTop = mode;

  const version = document.querySelector(".sp-endver");
  const footer = document.querySelector(".footer__version");
  if (version && footer) version.textContent = (footer.textContent || "").trim();

  el.hidden = false;
  document.documentElement.classList.add("is-splash");
  document.body.classList.add("is-splash-lock");

  state = {
    active: true,
    el,
    mode,
    hold,
    ready: false,
    tStable: mode !== "fullscreen",
    exiting: false,
    finished: false,
    slow: false,
    startedAt: window.__splashStartedAt || performance.now(),
    exitQueued: false,
    scrollY: window.scrollY || 0,
    slowTimer: 0,
    capTimer: 0,
    safetyTimer: 0,
    hideTimer: 0,
    minTimer: 0,
  };

  /* entrance — следующий кадр; exit ждёт минимум 1000 мс от появления */
  window.requestAnimationFrame(() => {
    if (!state || state.finished) return;
    state.el.classList.add("is-in");
  });

  state.slowTimer = window.setTimeout(() => {
    if (!state || state.finished || state.ready) return;
    state.slow = true;
    state.el.classList.add("is-slow");
  }, SPLASH_SLOW_MS);

  if (mode === "fullscreen") {
    state.capTimer = window.setTimeout(() => {
      if (!state || state.finished) return;
      tStable();
    }, SPLASH_T_CAP_MS);
  }

  state.safetyTimer = window.setTimeout(() => {
    if (!state || state.finished || state.ready) return;
    finish({ immediate: true });
  }, SPLASH_SAFETY_MS);

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onError);
  const onPageShow = (event) => {
    if (event.persisted) finish({ immediate: true });
  };
  window.addEventListener("pageshow", onPageShow);

  window.__splash = splashApi();

  return true;
};
