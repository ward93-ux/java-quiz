/* Тема: авто → светлая → тёмная. Выбор хранится в localStorage. */

const KEY = "java-quiz.theme.v1";
const ORDER = ["auto", "light", "dark"];

const media = () => window.matchMedia("(prefers-color-scheme: light)");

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

const apply = () => {
  const theme = currentTheme();
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = theme === "light" ? "#f4f6f8" : "#0b0f14";

  const app = window.Telegram && window.Telegram.WebApp;
  if (app && app.setHeaderColor) {
    try {
      app.setHeaderColor(theme === "light" ? "#f4f6f8" : "#0b0f14");
      app.setBackgroundColor(theme === "light" ? "#f4f6f8" : "#0b0f14");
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
      if (themePref() === "auto") apply();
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
  apply();
  return next;
};
