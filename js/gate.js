/* Мягкий затвор доступа по Telegram-ID.
   Классический синхронный скрипт (без ESM). Чистая часть — resolve —
   не обращается к window/document/location: среда приходит аргументами.
   DOM/Telegram-обвязка работает только при наличии среды. */

(function () {
  "use strict";

  const OWNER_IDS = Object.freeze([149809532]);

  /* Те же значения, что THEME_HEX в js/theme.js. */
  const THEME_HEX = Object.freeze({ dark: "#0d0f12", light: "#f3f1ec" });

  function readProp(target, key) {
    if (target === null || target === undefined) return undefined;
    try {
      return target[key];
    } catch (error) {
      return undefined;
    }
  }

  function normalizeId(value) {
    if (typeof value !== "number" && typeof value !== "string") return null;
    if (typeof value === "string" && value.trim() === "") return null;
    const id = Number(value);
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return id;
  }

  function isLocalhost(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1";
  }

  function resolve(input) {
    const source = input && typeof input === "object" ? input : {};
    const rawWebApp = readProp(source, "webApp");
    const webApp = rawWebApp && typeof rawWebApp === "object" ? rawWebApp : null;
    const rawHostname = readProp(source, "hostname");
    const hostname = typeof rawHostname === "string" ? rawHostname : "";
    const telegramSignals = readProp(source, "telegramSignals") === true;

    const rawInitData = readProp(webApp, "initData");
    const initData = typeof rawInitData === "string" ? rawInitData : "";
    const hasTelegram = Boolean(webApp && initData);

    if (!hasTelegram) {
      if (!webApp && telegramSignals) {
        return { access: "fail-open", reason: "telegram-object-missing" };
      }
      if (isLocalhost(hostname)) {
        return { access: "allowed", reason: "test-localhost" };
      }
      return { access: "denied", reason: "no-telegram" };
    }

    const unsafe = readProp(webApp, "initDataUnsafe");
    if (!unsafe || typeof unsafe !== "object") {
      return { access: "fail-open", reason: "no-user" };
    }
    const user = readProp(unsafe, "user");
    if (!user || typeof user !== "object") {
      return { access: "fail-open", reason: "no-user" };
    }
    if (!Object.prototype.hasOwnProperty.call(user, "id")) {
      return { access: "fail-open", reason: "no-user" };
    }
    const rawId = readProp(user, "id");
    if (rawId === undefined) {
      return { access: "fail-open", reason: "no-user" };
    }
    const id = normalizeId(rawId);
    if (id !== null && OWNER_IDS.indexOf(id) !== -1) {
      return { access: "allowed", reason: "owner" };
    }
    return { access: "denied", reason: "foreign" };
  }

  function hasTelegramSignals() {
    try {
      const keys = [
        "tgWebAppData",
        "tgWebAppVersion",
        "tgWebAppPlatform",
        "tgWebAppThemeParams",
        "tgWebAppStartParam",
      ];
      const sources = [location.search, location.hash];
      for (let index = 0; index < sources.length; index += 1) {
        const raw = String(sources[index] || "").replace(/^[?#]/, "");
        if (!raw) continue;
        const params = new URLSearchParams(raw);
        for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
          if (params.get(keys[keyIndex])) return true;
        }
      }
    } catch (error) {
      return false;
    }
    return false;
  }

  function insetValue(inset, key) {
    const value = readProp(inset, key);
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : 0;
  }

  function applyDenied(root, webApp) {
    const rawInitData = readProp(webApp, "initData");
    if (!webApp || typeof rawInitData !== "string" || !rawInitData) return;
    const theme = readProp(root && root.dataset, "theme");
    const hex = theme === "light" ? THEME_HEX.light : THEME_HEX.dark;

    const calls = [
      ["ready", []],
      ["expand", []],
      ["setHeaderColor", [hex]],
      ["setBackgroundColor", [hex]],
      ["setBottomBarColor", [hex]],
    ];
    calls.forEach(function (entry) {
      try {
        const method = readProp(webApp, entry[0]);
        if (typeof method === "function") method.apply(webApp, entry[1]);
      } catch (error) {}
    });

    try {
      const safe = readProp(webApp, "safeAreaInset");
      const content = readProp(webApp, "contentSafeAreaInset");
      const top = insetValue(safe, "top") + insetValue(content, "top");
      const bottom = insetValue(safe, "bottom") + insetValue(content, "bottom");
      if (root && root.style && typeof root.style.setProperty === "function") {
        root.style.setProperty("--gate-top", Math.round(top) + "px");
        root.style.setProperty("--gate-bottom", Math.round(bottom) + "px");
      }
    } catch (error) {}
  }

  globalThis.JavaTimeGate = Object.freeze({ OWNER_IDS, resolve });

  if (typeof document !== "undefined" && typeof window !== "undefined") {
    try {
      const webApp = (window.Telegram && window.Telegram.WebApp) || null;
      const telegramSignals = hasTelegramSignals();
      const decision = resolve({
        webApp: webApp,
        hostname: location.hostname,
        telegramSignals: telegramSignals,
      });
      document.documentElement.dataset.access = decision.access;
      if (decision.access === "denied") applyDenied(document.documentElement, webApp);
    } catch (error) {
      try {
        document.documentElement.dataset.access = "fail-open";
      } catch (nestedError) {}
    }
  }
})();
