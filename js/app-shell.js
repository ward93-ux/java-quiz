/* Оболочка приложения: тема, шапка, service worker, обновление «пора повторить». */

import { initTheme, cycleTheme, themePref } from "./theme.js?v=0.255";
import {
  dueEntries,
  getStorageState,
  retryStorage,
  STORAGE_ERROR_TITLE,
  STORAGE_ERROR_TEXT,
} from "./storage.js?v=0.255";
import { showUpdateBar, isModalOpen } from "./ui.js?v=0.255";

export const setupShell = ({ state, render }) => {
const setupTheme = () => {
  initTheme();

  const button = document.getElementById("theme-btn");
  if (!button) return;

  const label = () => {
    const names = { auto: "Авто", light: "Светлая", dark: "Тёмная" };
    const short = { auto: "авто", light: "свет", dark: "тьма" };
    const pref = themePref();
    button.dataset.pref = pref;
    button.title = `Тема: ${names[pref]}. Нажми, чтобы переключить`;
    button.setAttribute("aria-label", `Тема: ${names[pref]}. Переключить тему`);
    const text = button.querySelector(".theme-btn__text");
    if (text) text.textContent = short[pref];
  };

  /* подпись режима показывается на секунду после клика и сворачивается */
  let revealTimer = 0;
  const reveal = () => {
    button.classList.add("is-reveal");
    clearTimeout(revealTimer);
    revealTimer = setTimeout(() => button.classList.remove("is-reveal"), 1000);
  };

  label();
  button.addEventListener("click", () => {
    cycleTheme();
    label();
    reveal();
  });
};

const setupHeader = () => {
  let ticking = false;
  const topbar = document.querySelector(".topbar");

  const measure = () => {
    if (!topbar) return;
    /* В H2 topbar скрыт: --topbar-h считает app.js от brandline + --jq-top. */
    if (document.documentElement.classList.contains("is-h2")) return;
    document.documentElement.style.setProperty("--topbar-h", `${topbar.offsetHeight}px`);
  };

  const apply = () => {
    document.body.classList.toggle("is-compact", window.scrollY > 48);
    measure();
    ticking = false;
  };

  window.addEventListener(
    "scroll",
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(apply);
    },
    { passive: true }
  );

  window.addEventListener("resize", measure, { passive: true });

  /* Fullscreen меняет высоту шапки после первой мерки — без observer
     --topbar-h остаётся старым. */
  if (topbar && typeof ResizeObserver !== "undefined") {
    new ResizeObserver(measure).observe(topbar, { box: "border-box" });
  }

  apply();
};

const setupOffline = () => {
  const bar = document.getElementById("offline-bar");
  if (!bar) return;

  const sync = () => {
    bar.hidden = navigator.onLine;
  };

  window.addEventListener("online", sync);
  window.addEventListener("offline", sync);
  sync();
};

const setupStorageNotice = () => {
  const bar = document.getElementById("storage-bar");
  if (!bar) return;

  const title = bar.querySelector(".offline-bar__title");
  const text = bar.querySelector(".offline-bar__text");
  if (title) title.textContent = STORAGE_ERROR_TITLE;
  if (text) text.textContent = STORAGE_ERROR_TEXT;

  const sync = () => {
    const storage = getStorageState();
    bar.hidden = !(storage.writeFailed || storage.corrupted || storage.probeOk === false);
  };

  const retry = document.getElementById("storage-retry");
  if (retry) {
    retry.addEventListener("click", () => {
      const recovered = retryStorage();
      sync();
      /* запись восстановилась — отдаём облаку то, что не ушло, и снимаем
         запрет на пуш обычным событием изменений */
      if (recovered) document.dispatchEvent(new Event("javaquiz:changed"));
    });
  }

  document.addEventListener("javaquiz:storage-error", sync);
  document.addEventListener("javaquiz:changed", sync);
  sync();
};

const setupServiceWorker = () => {
  if (!("serviceWorker" in navigator)) return;

  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((registration) => {
      registration.update().catch(() => {});
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) {
            showUpdateBar(() => worker.postMessage({ type: "SKIP_WAITING" }));
          }
        });
      });
    })
    .catch(() => {
      /* без SW сайт работает как обычно */
    });

  let reloading = false;
  let hadController = Boolean(navigator.serviceWorker.controller);

  const reload = () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) {
      /* первая установка: страница уже свежая, перезагружать не нужно */
      hadController = true;
      return;
    }
    if (reloading) return;

    /* Не рвём тест или задачу: показываем баннер, обновляемся по кнопке
       или когда пользователь сам вернётся на главную. */
    if (state.screen !== "home" || isModalOpen()) {
      showUpdateBar(reload);
      return;
    }

    reload();
  });



};

const REFRESH_TICK_MS = 60000;
let dueSnapshot = dueEntries().length;

const refreshDue = () => {
  const count = dueEntries().length;
  if (count === dueSnapshot) return;
  dueSnapshot = count;
  if (isModalOpen()) return;
  if (state.screen === "home" || state.screen === "progress") render();
};

window.setInterval(refreshDue, REFRESH_TICK_MS);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") refreshDue();
});

setupServiceWorker();
setupTheme();
setupHeader();
setupStorageNotice();
setupOffline();
};
