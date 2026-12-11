/* Синхронизация с облаком: загрузка, сохранение, индикатор, разрешение сброса. */

import {
  snapshot,
  applySnapshot,
  hasReset,
  resetTimestamp,
  clearAll,
  clearExplanation,
  clearExplanationCode,
  clearExplanationPhrase,
  clearExplanationSrs,
  clearPractice,
  clearPracticeLast,
} from "./storage.js?v=0.283";
import {
  loadCloud,
  mergeSnapshots,
  shouldTakeRemoteReset,
  scheduleSave,
  flushCloud,
  hasPending,
} from "./cloud.js?v=0.283";
import { setupTelegram } from "./telegram.js?v=0.283";
import { syncIcon } from "./icons.js?v=0.283";

const STORAGE_BLOCKED_STATUS = "Облако не обновлено — сначала восстановите сохранение";
const EMPTY_BLOCKED_STATUS = "Облако не обновлено — пустой прогресс не отправлен";

export const createCloudSetup = ({
  cloudBadge,
  isTelegram,
  onBack,
  render,
  onFullscreenChange,
  onFullscreenUnsupported,
  onViewportChange,
}) => {
  let lastCloudError = "";

const CLOUD_ICON_STATES = ["synced", "saving", "offline", "error", "initial"];

/* Пять наложенных иконок: в expanded видна одна, в H2 — cross-fade по data-state. */
const cloudStack = () =>
  CLOUD_ICON_STATES.map(
    (name) =>
      `<span class="cloud-badge__layer" data-cloud-icon="${name}">${syncIcon(name)}</span>`
  ).join("");

const setCloudBadge = (state, title) => {
  if (!cloudBadge) return;
  if (!state) {
    cloudBadge.hidden = true;
    return;
  }
  cloudBadge.hidden = false;
  /* innerHTML один раз: смена data-state даёт cross-fade 150 мс, а не пересборку */
  if (!cloudBadge.querySelector(".cloud-badge__layer")) cloudBadge.innerHTML = cloudStack();
  cloudBadge.title = title;
  cloudBadge.setAttribute("role", "img");
  cloudBadge.setAttribute("aria-label", title || "Статус синхронизации");
  cloudBadge.dataset.state = state;
};

const setupCloud = () => {
  if (!isTelegram()) return;

  setupTelegram({ onBack, onFullscreenChange, onFullscreenUnsupported, onViewportChange });
  setCloudBadge("initial", "Загрузка прогресса из Telegram");

  let loadState = "idle";
  let loadRetryIndex = 0;
  let loadRetryTimer = null;
  let lastSaveOkAt = 0;
  const LOAD_RETRY_DELAYS = [1000, 3000, 8000, 20000, 45000];

  const clearLoadRetry = () => {
    if (loadRetryTimer) {
      clearTimeout(loadRetryTimer);
      loadRetryTimer = null;
    }
  };

  const handleRemote = (remote) => {
    /* сброс сделали на другом устройстве — оно важнее старых локальных данных */
    if (remote && shouldTakeRemoteReset(snapshot(), remote)) {
      /* Сброс — это не merge: сначала чистим ВСЁ локальное, затем применяем
         пустой/сброшенный снимок. Иначе лекции/экзамены могут воскреснуть. */
      clearAll();
      /* практика и «Продолжить» удаляются до применения снимка (AC-74) */
      clearPractice();
      clearPracticeLast();
      applySnapshot(remote);
      /* локальный прогресс «Разбора» чистим вместе с остальным, иначе он
         «воскреснет» после сброса с другого устройства */
      clearExplanation();
      clearExplanationCode();
      clearExplanationPhrase();
      clearExplanationSrs();
      render();
      setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
      return;
    }

    /* свой сброс ещё не улетел в облако — не подтягиваем старое обратно */
    if (hasReset() && !(remote && Number(remote.resetAt) >= resetTimestamp())) {
      scheduleSave(
        () => snapshot(),
        (error) => {
          if (error) {
            setCloudBadge("error", "Сброс сохранён локально — облако обновится позже");
            return;
          }
          setCloudBadge("synced", "Прогресс сброшен и синхронизирован");
        },
        { saveDelay: 0, retryDelays: [2000, 10000], allowEmpty: true }
      );
      return;
    }

    if (remote) {
      applySnapshot(mergeSnapshots(snapshot(), remote));
      render();
    }
    setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
  };

  const scheduleLoadRetry = () => {
    if (loadRetryTimer || loadRetryIndex >= LOAD_RETRY_DELAYS.length) return;
    const delay = LOAD_RETRY_DELAYS[loadRetryIndex];
    loadRetryIndex += 1;
    loadRetryTimer = setTimeout(() => {
      loadRetryTimer = null;
      requestLoad();
    }, delay);
  };

  const requestLoad = () => {
    if (loadState === "loading") return;
    clearLoadRetry();
    loadState = "loading";
    setCloudBadge("saving", loadRetryIndex ? "Повторная загрузка из Telegram…" : "Загрузка прогресса из Telegram");

    loadCloud()
      .then((remote) => {
        loadState = "ready";
        loadRetryIndex = 0;
        lastCloudError = "";
        handleRemote(remote);
        if (hasPending()) push();
      })
      .catch((error) => {
        loadState = "failed";
        lastCloudError = error.message || String(error);
        /* WebView на старте может ещё не иметь сети: «Load failed» лечится
           повтором. Успешное сохранение уже доказало, что канал жив, поэтому
           не перетираем «синхронизировано» красным значком. */
        if (lastSaveOkAt && Date.now() - lastSaveOkAt < 120000) {
          loadState = "ready";
          setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
          return;
        }
        /* Загрузка — не критичный путь: сохранение уже работает и доказывает,
           что связь есть. Поэтому неудача загрузки больше не красит значок
           в красный и не пугает: тихо повторяем, значок остаётся нейтральным. */
        setCloudBadge(
          loadRetryIndex >= LOAD_RETRY_DELAYS.length ? "synced" : "saving",
          loadRetryIndex >= LOAD_RETRY_DELAYS.length
            ? "Прогресс сохранён в облаке"
            : "Догружаем прогресс из Telegram…"
        );
        scheduleLoadRetry();
      });
  };

  const ensureLoaded = () => {
    if (loadState !== "failed") return;
    loadRetryIndex = 0;
    requestLoad();
  };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setCloudBadge("offline", "Нет сети — прогресс сохранён локально");
  }

  requestLoad();

  const onCloudResult = (error) => {
    if (error && error.status === 409) {
      lastCloudError = "";
      setCloudBadge("saving", "Облако сброшено на другом устройстве — применяю");
      loadCloud()
        .then((remote) => {
          if (remote) {
            clearPractice();
            clearPracticeLast();
            applySnapshot(remote);
            render();
          }
          setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
        })
        .catch((loadError) => {
          lastCloudError = loadError.message || String(loadError);
          setCloudBadge("error", `Не удалось применить сброс: ${lastCloudError}`);
        });
      return;
    }

    if (error && (error.code === "storage-broken" || error.code === "empty-snapshot")) {
      /* Снимок не отправлен намеренно: сначала надо починить локальное
         сохранение (или это осознанный сброс, разрешённый clearAll). */
      lastCloudError = "";
      setCloudBadge(
        "error",
        error.code === "storage-broken" ? STORAGE_BLOCKED_STATUS : EMPTY_BLOCKED_STATUS
      );
      return;
    }

    if (error) {
      lastCloudError = error.message || String(error);
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        showOffline();
      } else {
        setCloudBadge("error", `Сохранение не удалось: ${lastCloudError}`);
      }
    } else {
      lastCloudError = "";
      lastSaveOkAt = Date.now();
      loadState = "ready";
      clearLoadRetry();
      setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
    }
  };

  const push = () => {
    if (!hasPending()) return;
    setCloudBadge("saving", "Сохранение в Telegram…");
    scheduleSave(() => snapshot(), onCloudResult);
  };

  document.addEventListener("javaquiz:changed", () => {
    setCloudBadge("saving", "Сохранение в Telegram…");
    scheduleSave(() => snapshot(), onCloudResult);
  });

  const showOffline = () => {
    setCloudBadge("offline", "Нет сети — прогресс сохранён локально");
  };

  window.addEventListener("offline", showOffline);

  window.addEventListener("online", () => {
    ensureLoaded();
    flushCloud(() => snapshot(), onCloudResult);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushCloud(() => snapshot(), onCloudResult);
    } else {
      ensureLoaded();
      push();
    }
  });

  if (hasPending()) push();
};

  return {
    setupCloud,
    setCloudBadge,
    getLastCloudError: () => lastCloudError,
  };
};
