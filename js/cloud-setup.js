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
} from "./storage.js?v=0.296";
import {
  loadCloud,
  mergeSnapshots,
  shouldTakeRemoteReset,
  scheduleSave,
  flushCloud,
  hasPending,
  markSynced,
  reportCloudProblem,
} from "./cloud.js?v=0.296";
import { setupTelegram } from "./telegram.js?v=0.296";
import { syncIcon } from "./icons.js?v=0.296";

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
  /* Тестовые швы: в проде не передаются, работают обычные тайминги. */
  saveTimings,
  loadRetryDelays = null,
}) => {
  /* Чтение и запись — разные каналы с разной ценой ошибки. Красный значок и
     баннер «Облако недоступно» относятся только к записи: неудача load не
     значит, что прогресс не сохраняется. */
  let lastLoadError = "";
  let lastSaveError = "";
  /* Сколько записей подряд не удалось. Красный значок — про устойчивую
     проблему, а не про один моргнувший запрос: первая-вторая неудача
     остаются «сохраняю», как и принято для чтения. */
  let saveFailures = 0;
  const SAVE_FAILURE_THRESHOLD = 3;
  const HARD_SAVE_STATUSES = [401, 403, 413];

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
  const LOAD_RETRY_DELAYS = loadRetryDelays || [1000, 3000, 8000, 20000, 45000];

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
    /* Чтение удалось — канал жив. Старую ошибку записи не тащим в интерфейс:
       следующий push либо подтвердит успех, либо снова её поставит. */
    lastSaveError = "";
    saveFailures = 0;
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
        lastLoadError = "";
        handleRemote(remote);
        if (hasPending()) push();
      })
      .catch((error) => {
        loadState = "failed";
        lastLoadError = error.message || String(error);
        /* Чтение — не критичный путь: запись важнее, а канал уже мог
           доказать живость сохранением. Красный значок и баннер «Облако
           недоступно» сюда не поднимаем — тихо повторяем в фоне. */
        console.warn(`[cloud] не удалось прочитать прогресс: ${lastLoadError}`);
        reportCloudProblem("load", (error && (error.code || error.status)) || "fail");
        if (lastSaveOkAt && Date.now() - lastSaveOkAt < 120000) {
          loadState = "ready";
          setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
          return;
        }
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

  /* Запись могла дойти, а ответ — потеряться (iOS усыпляет WebView посреди
     ответа). Перед тем как красить красным, спрашиваем облако: если там уже
     наш снимок (updatedAt не меньше локального) — синхронизировано. */
  const confirmInCloud = async () => {
    try {
      const remote = await loadCloud();
      const remoteAt = Number(remote && remote.updatedAt) || 0;
      const localAt = Number(snapshot().updatedAt) || 0;
      if (!remoteAt || !localAt || remoteAt < localAt) return false;
      markSynced();
      lastSaveError = "";
      lastLoadError = "";
      saveFailures = 0;
      lastSaveOkAt = Date.now();
      loadState = "ready";
      clearLoadRetry();
      setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
      return true;
    } catch (error) {
      lastLoadError = error.message || String(error);
      return false;
    }
  };

  const onCloudResult = (error) => {
    if (error && error.status === 409) {
      lastSaveError = "";
      saveFailures = 0;
      setCloudBadge("saving", "Облако сброшено на другом устройстве — применяю");
      loadCloud()
        .then((remote) => {
          if (remote) {
            clearPractice();
            clearPracticeLast();
            applySnapshot(remote);
            render();
          }
          lastLoadError = "";
          setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
        })
        .catch((loadError) => {
          /* Не применили сброс — это снова ошибка чтения, не записи. */
          lastLoadError = loadError.message || String(loadError);
          console.warn(`[cloud] не удалось применить сброс: ${lastLoadError}`);
          setCloudBadge("saving", "Не удалось обновить прогресс — повторим позже");
          scheduleLoadRetry();
        });
      return;
    }

    if (error && (error.code === "storage-broken" || error.code === "empty-snapshot")) {
      /* Снимок не отправлен намеренно: сначала надо починить локальное
         сохранение (или это осознанный сброс, разрешённый clearAll).
         Причина показана значком; баннер «Облако недоступно» здесь врёт
         (данные как раз локальные), поэтому lastSaveError не трогаем. */
      lastSaveError = "";
      setCloudBadge(
        "error",
        error.code === "storage-broken" ? STORAGE_BLOCKED_STATUS : EMPTY_BLOCKED_STATUS
      );
      return;
    }

    if (error) {
      reportCloudProblem(
        "save",
        `${(error.code || error.status || "err")}${error.background ? "-bg" : ""}`
      );
      const message = error.message || String(error);
      const hard =
        Boolean(error.status && HARD_SAVE_STATUSES.includes(error.status)) ||
        error.code === "too-large";
      if (error.background && !hard) {
        /* Отправка в фоне не подтвердилась: WebView уснул, ответ мог не дойти,
           а запрос при этом сохранён. Значок не красим и баннер не поднимаем —
           подтвердим чтением или следующей отправкой. */
        saveFailures = 0;
        lastSaveError = "";
        setCloudBadge("saving", "Сохраним, когда вернёмся в приложение");
        return;
      }
      saveFailures += 1;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        lastSaveError = message;
        showOffline();
        return;
      }
      if (!hard && saveFailures < SAVE_FAILURE_THRESHOLD) {
        /* Один моргнувший запрос — ещё не «облако недоступно»: держим
           «сохраняю» и не поднимаем баннер, повторим сами. */
        setCloudBadge("saving", `Повторяем сохранение в облако (${saveFailures} из ${SAVE_FAILURE_THRESHOLD})`);
        return;
      }
      /* Сначала проверяем, не дошла ли запись на самом деле. */
      confirmInCloud().then((confirmed) => {
        if (confirmed) return;
        lastSaveError = message;
        setCloudBadge("error", `Сохранение не удалось: ${message}`);
      });
      return;
    } else {
      lastSaveError = "";
      lastLoadError = "";
      saveFailures = 0;
      lastSaveOkAt = Date.now();
      loadState = "ready";
      clearLoadRetry();
      setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
    }
  };

  const push = () => {
    if (!hasPending()) return;
    setCloudBadge("saving", "Сохранение в Telegram…");
    scheduleSave(() => snapshot(), onCloudResult, saveTimings);
  };

  document.addEventListener("javaquiz:changed", () => {
    setCloudBadge("saving", "Сохранение в Telegram…");
    scheduleSave(() => snapshot(), onCloudResult, saveTimings);
  });

  const showOffline = () => {
    setCloudBadge("offline", "Нет сети — прогресс сохранён локально");
  };

  window.addEventListener("offline", showOffline);

  window.addEventListener("online", () => {
    ensureLoaded();
    flushCloud(() => snapshot(), onCloudResult, saveTimings);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      /* keepalive: iOS может усыпить WebView сразу после hidden. Обычный
         fetch в этот момент обрывается (Cloudflare пишет 499), keepalive —
         доживает. abort-таймаут здесь не нужен и вреден. */
      flushCloud(() => snapshot(), onCloudResult, {
        ...(saveTimings || {}),
        keepalive: true,
      });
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
    /* Для баннера: только ошибка записи. Ошибка чтения живёт отдельно. */
    getLastCloudError: () => lastSaveError,
    getLastLoadError: () => lastLoadError,
  };
};
