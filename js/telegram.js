/* Интеграция с Telegram Mini Apps: viewport, системная кнопка «назад»,
   подтверждение закрытия, вибрация. В браузере все функции — пустышки. */

import { themeColor } from "./theme.js?v=0.224";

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
  /* Цвет хрома — из того же helper, что meta[theme-color] (AC-14). */
  const hex = themeColor();
  safely(() => app.setHeaderColor && app.setHeaderColor(hex));
  safely(() => app.setBackgroundColor && app.setBackgroundColor(hex));
  safely(() => app.setBottomBarColor && app.setBottomBarColor(hex));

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
