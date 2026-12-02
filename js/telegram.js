/* Интеграция с Telegram Mini Apps: viewport, системная кнопка «назад»,
   подтверждение закрытия, вибрация. В браузере все функции — пустышки. */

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

const setVar = (name, value) => {
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty(name, `${value}px`);
  }
};

/* ---------- Viewport ---------- */

const applyViewport = () => {
  const app = webApp();
  if (!app) return;

  const safe = app.safeAreaInset || {};
  const content = app.contentSafeAreaInset || {};
  const expanded = Boolean(app.isExpanded) || Boolean(app.isFullscreen);

  const top = Math.max(Number(content.top) || 0, Number(safe.top) || 0);
  const bottom = Math.max(Number(content.bottom) || 0, Number(safe.bottom) || 0);

  setVar("--jq-top", top);
  setVar("--jq-bottom", bottom);

  if (typeof document !== "undefined") {
    document.body.classList.toggle("is-tg-expanded", expanded);
    document.body.classList.toggle("is-tg-fullscreen", Boolean(app.isFullscreen));
  }
};

export const setupTelegram = ({ onBack } = {}) => {
  const app = webApp();
  if (!app) return false;

  if (typeof document !== "undefined") document.body.classList.add("is-telegram");

  safely(() => app.ready && app.ready());
  safely(() => app.expand && app.expand());
  safely(() => app.disableVerticalSwipes && app.disableVerticalSwipes());
  safely(() => app.setHeaderColor && app.setHeaderColor("#0b0f14"));
  safely(() => app.setBackgroundColor && app.setBackgroundColor("#0b0f14"));
  safely(() => app.setBottomBarColor && app.setBottomBarColor("#0b0f14"));

  applyViewport();
  ["viewportChanged", "safeAreaChanged", "contentSafeAreaChanged", "fullscreenChanged"].forEach((event) =>
    safely(() => app.onEvent && app.onEvent(event, applyViewport))
  );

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

export const telegramDiagnostics = () => {
  const app = webApp();
  if (!app) return null;
  return {
    version: app.version || "?",
    platform: app.platform || "?",
    expanded: Boolean(app.isExpanded),
    fullscreen: Boolean(app.isFullscreen),
    safeTop: Math.round((app.safeAreaInset && app.safeAreaInset.top) || 0),
    contentTop: Math.round((app.contentSafeAreaInset && app.contentSafeAreaInset.top) || 0),
    viewport: Math.round(app.viewportHeight || 0),
  };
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

export const hapticTap = () => impact("light");
export const hapticSuccess = () => impact("medium");
export const hapticError = () => impact("rigid");
