/* Тема: авто → светлая → тёмная. Выбор хранится в localStorage. */

const KEY = "java-quiz.theme.v1";
const ORDER = ["auto", "light", "dark"];

const media = () => window.matchMedia("(prefers-color-scheme: light)");

/* Единственный helper цвета: meta[theme-color] и хром Telegram берут hex здесь. */
const THEME_HEX = { dark: "#0d0f12", light: "#f3f1ec" };

export const themePref = () => {
  try {
    const saved = localStorage.getItem(KEY);
    return ORDER.includes(saved) ? saved : "auto";
  } catch (error) {
    return "auto";
  }
};

export const currentTheme = () => {
  const pref = themePref();
  if (pref !== "auto") return pref;
  return media().matches ? "light" : "dark";
};

export const themeColor = (theme = currentTheme()) => THEME_HEX[theme] || THEME_HEX.dark;

let themeTimer = 0;

const markThemeChange = () => {
  if (typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return;
  }
  const root = document.documentElement;
  root.classList.add("is-theme-changing");
  if (themeTimer) window.clearTimeout(themeTimer);
  themeTimer = window.setTimeout(() => {
    themeTimer = 0;
    root.classList.remove("is-theme-changing");
  }, 220);
};

const apply = () => {
  const theme = currentTheme();
  const hex = themeColor(theme);
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = hex;

  const app = window.Telegram && window.Telegram.WebApp;
  if (app) {
    try {
      if (app.setHeaderColor) app.setHeaderColor(hex);
      if (app.setBackgroundColor) app.setBackgroundColor(hex);
      if (app.setBottomBarColor) app.setBottomBarColor(hex);
    } catch (error) {
      /* старый клиент */
    }
  }
};

export const initTheme = () => {
  apply();

  const watcher = media();
  if (watcher.addEventListener) {
    watcher.addEventListener("change", () => {
      if (themePref() === "auto") {
        markThemeChange();
        apply();
      }
    });
  }
};

export const cycleTheme = () => {
  const next = ORDER[(ORDER.indexOf(themePref()) + 1) % ORDER.length];
  try {
    localStorage.setItem(KEY, next);
  } catch (error) {
    /* приватный режим */
  }
  markThemeChange();
  apply();
  return next;
};
