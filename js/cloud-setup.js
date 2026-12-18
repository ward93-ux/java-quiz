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
} from "./storage.js?v=0.313";
import {
  loadCloud,
  mergeSnapshots,
  shouldTakeRemoteReset,
  scheduleSave,
  flushCloud,
  hasPending,
  markSynced,
  reportCloudProblem,
  getLastSyncDiag,
  setForceFullNextSave,
  consumeUnconfirmedSave,
} from "./cloud.js?v=0.313";
import { setupTelegram } from "./telegram.js?v=0.313";
import { syncIcon } from "./icons.js?v=0.313";

const STORAGE_BLOCKED_STATUS = "Облако не обновлено — сначала восстановите сохранение";
const EMPTY_BLOCKED_STATUS = "Облако не обновлено — пустой прогресс не отправлен";
const DIAG_MAX = 64;

/* null/undefined — «значения нет», а не ноль: Number(null) === 0 (QA-129).
   Так поля lastDiag (base/serverRev/status/durMs по умолчанию null) не
   печатают «http-0», «rev 0» и «(0)». */
const finiteNumber = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const kbText = (bytes) => {
  const value = finiteNumber(bytes);
  const kb = (value === null ? 0 : value) / 1000;
  return `${kb.toFixed(1).replace(".", ",")} КБ`;
};

const secondsText = (ms) => {
  const value = finiteNumber(ms);
  return `${((value === null ? 0 : value) / 1000).toFixed(1).replace(".", ",")} с`;
};

/* Код из §3.1: фиксированные слова, числа и http-<status>; ничего
   пользовательского — строка уходит в текст баннера и в лог. */
const diagCode = (diag) => {
  const status = finiteNumber(diag.status);
  const serverCode = String(diag.serverCode || "");
  if (status === 409) {
    if (serverCode === "stale-after-reset") return "409 сброс";
    if (serverCode === "no-base") return "нет базы";
    return "409 конфликт";
  }
  if (status === 400) return "400";
  if (status === 401) return "401";
  if (status === 413) return "413";
  if (diag.code === "timeout" || diag.code === "deadline") return `нет ответа ${secondsText(diag.durMs)}`;
  if (status !== null) return `http-${status}`;
  return "сбой";
};

/* Одна строка диагностики ≤64 симв. (§3.1): префикс, код, rev, секции.
   При переполнении сначала убираем секции, затем rev, затем обрезаем. */
export const formatSyncDiag = (diag) => {
  if (!diag || typeof diag !== "object") return "";
  const kind = diag.kind;
  const patchBytes = finiteNumber(diag.patchBytes);
  const head =
    kind === "patch"
      ? `Патч ${patchBytes === null ? 0 : Math.max(0, patchBytes)} Б`
      : kind === "full" || kind === "full-gz"
        ? `Полный снимок ${kbText(diag.bytes)}`
        : "Снимок не отправлен";

  const parts = [head, diagCode(diag)];

  const base = finiteNumber(diag.base);
  const serverRev = finiteNumber(diag.serverRev);
  let rev = "";
  if (base !== null) {
    rev = `rev ${base}`;
    if (kind === "patch" && serverRev !== null) rev += ` (${serverRev})`;
  }

  const baseLine = rev ? `${parts.join(" · ")} · ${rev}` : parts.join(" · ");
  let line = baseLine;

  /* Правило 4: секции добавляются, только если строка остаётся в 64. */
  const sections = Array.isArray(diag.sections)
    ? diag.sections.filter((item) => typeof item === "string" && item)
    : [];
  if (sections.length) {
    const shown = sections.slice(0, 3);
    const tail = sections.length > shown.length ? ` +${sections.length - shown.length}` : "";
    const candidate = `${baseLine} · ${shown.join(", ")}${tail}`;
    if (candidate.length <= DIAG_MAX) line = candidate;
  }

  /* Правило 5: при переполнении — сначала секции (уже отброшены), затем rev. */
  if (line.length > DIAG_MAX) {
    const withoutRev = parts.join(" · ");
    if (withoutRev.length <= DIAG_MAX) line = withoutRev;
  }
  if (line.length > DIAG_MAX) line = `${line.slice(0, DIAG_MAX - 1)}…`;
  return line;
};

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
  /* Строка диагностики для баннера «Прогресса» (§3.1/AC-24). */
  let lastCloudDiag = "";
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
  /* Почему идёт цепочка повторов load: "conflict" не даёт раннему выходу
     по lastSaveOkAt оборвать разрешение 409 (§5.2, M-3/M-6). */
  let loadRetryReason = "";
  /* Два revision-conflict подряд (после успешных load+merge) → следующий
     save полный, §5.3. Сбрасывается на успешном save и на load вне конфликта. */
  let conflictStreak = 0;
  const LOAD_RETRY_DELAYS = loadRetryDelays || [1000, 3000, 8000, 20000, 45000];

  const clearLoadRetry = () => {
    if (loadRetryTimer) {
      clearTimeout(loadRetryTimer);
      loadRetryTimer = null;
    }
  };

  /* Общий путь сброса (§5.2/§5.4): и для handleRemote, и для 409.
     Сначала чистим ВСЁ локальное, затем применяем пустой/сброшенный снимок,
     иначе лекции/экзамены/«Разбор» могут воскреснуть. */
  const applyRemoteReset = (remote) => {
    clearAll();
    /* практика и «Продолжить» удаляются до применения снимка (AC-74) */
    clearPractice();
    clearPracticeLast();
    applySnapshot(remote);
    /* локальный прогресс «Разбора» чистим вместе с остальным */
    clearExplanation();
    clearExplanationCode();
    clearExplanationPhrase();
    clearExplanationSrs();
    lastSaveError = "";
    lastLoadError = "";
    lastCloudDiag = "";
    saveFailures = 0;
    conflictStreak = 0;
    /* После сброса «полный из-за конфликтов» не нужен: база уже не наша. */
    setForceFullNextSave(false);
    render();
    setCloudBadge("synced", "Прогресс сброшен на другом устройстве");
  };

  /* Возвращает: "reset" | "own-reset" | "merged" | "none". */
  const handleRemote = (remote) => {
    /* сброс сделали на другом устройстве — оно важнее старых локальных данных */
    if (remote && shouldTakeRemoteReset(snapshot(), remote)) {
      applyRemoteReset(remote);
      return "reset";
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
      return "own-reset";
    }

    if (remote) {
      applySnapshot(mergeSnapshots(snapshot(), remote));
      render();
    }
    /* Чтение удалось — канал жив. Старую ошибку записи не тащим в интерфейс:
       следующий push либо подтвердит успех, либо снова её поставит. */
    lastSaveError = "";
    lastCloudDiag = "";
    saveFailures = 0;
    setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
    return remote ? "merged" : "none";
  };

  const scheduleLoadRetry = () => {
    if (loadRetryTimer || loadRetryIndex >= LOAD_RETRY_DELAYS.length) return;
    const delay = LOAD_RETRY_DELAYS[loadRetryIndex];
    loadRetryIndex += 1;
    loadRetryTimer = setTimeout(() => {
      loadRetryTimer = null;
      /* reason переживает отложенную попытку (M-3/M-6). */
      requestLoad({ reason: loadRetryReason || "" });
    }, delay);
  };

  const requestLoad = ({ reason = "" } = {}) => {
    if (loadState === "loading") {
      /* Разрешение 409 не бросаем: дождёмся текущего чтения и повторим. */
      if (reason !== "conflict") return;
      setTimeout(() => requestLoad({ reason: "conflict" }), 30);
      return;
    }
    clearLoadRetry();
    /* M-6: состояние переустанавливается из аргумента, а сбрасывается
       только на успешном load — не внутри clearLoadRetry. */
    loadRetryReason = reason === "conflict" ? "conflict" : "";
    loadState = "loading";
    setCloudBadge("saving", loadRetryIndex ? "Повторная загрузка из Telegram…" : "Загрузка прогресса из Telegram");

    loadCloud()
      .then((remote) => {
        loadState = "ready";
        loadRetryIndex = 0;
        lastLoadError = "";
        const resolvedConflict = loadRetryReason === "conflict";
        loadRetryReason = "";
        clearLoadRetry();
        const action = handleRemote(remote);
        if (resolvedConflict && (action === "merged" || action === "none")) {
          /* Конфликт разрешён: счётчик — до повтора, полный снимок — только
             на втором подряд (§5.3). Если до этого была запись без вердикта
             сервера (потерянный ack/таймаут), 409 — следствие устаревшей базы,
             а не серия конфликтов: счётчик не растёт. */
          if (consumeUnconfirmedSave()) {
            conflictStreak = 0;
          } else {
            conflictStreak += 1;
            if (conflictStreak >= 2) setForceFullNextSave(true);
          }
          lastCloudDiag = "";
          setCloudBadge("saving", "Облако обновлено — повторяю сохранение");
          scheduleSave(() => snapshot(), onCloudResult, {
            ...(saveTimings || {}),
            saveDelay: 0,
          });
          return;
        }
        if (action !== "reset" && hasPending()) push();
      })
      .catch((error) => {
        loadState = "failed";
        lastLoadError = error.message || String(error);
        /* Чтение — не критичный путь: запись важнее, а канал уже мог
           доказать живость сохранением. Красный значок и баннер «Облако
           недоступно» сюда не поднимаем — тихо повторяем в фоне. */
        console.warn(`[cloud] не удалось прочитать прогресс: ${lastLoadError}`);
        reportCloudProblem("load", (error && (error.code || error.status)) || "fail");
        if (loadRetryReason === "conflict") {
          /* M-4: ранний выход по lastSaveOkAt запрещён — иначе цепочка
             обрывается на первой попытке, а сброс/merge не разрешены. */
          setCloudBadge("saving", "Не удалось обновить прогресс — повторим позже");
          scheduleLoadRetry();
          return;
        }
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
    requestLoad({ reason: "" });
  };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    setCloudBadge("offline", "Нет сети — прогресс сохранён локально");
  }

  requestLoad({ reason: "" });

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
      lastCloudDiag = "";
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
      /* 409 без кода (M-8) идёт тем же путём: load → shouldTakeRemoteReset →
         сброс или merge. Безусловного clearAll по факту 409 нет. */
      lastSaveError = "";
      saveFailures = 0;
      lastCloudDiag = formatSyncDiag(getLastSyncDiag());
      setCloudBadge("saving", "Облако обновилось — применяю изменения");
      requestLoad({ reason: "conflict" });
      return;
    }

    if (error && (error.code === "storage-broken" || error.code === "empty-snapshot")) {
      /* Снимок не отправлен намеренно: сначала надо починить локальное
         сохранение (или это осознанный сброс, разрешённый clearAll).
         Причина показана значком; баннер «Облако недоступно» здесь врёт
         (данные как раз локальные), поэтому lastSaveError не трогаем. */
      lastSaveError = "";
      lastCloudDiag = "";
      setCloudBadge(
        "error",
        error.code === "storage-broken" ? STORAGE_BLOCKED_STATUS : EMPTY_BLOCKED_STATUS
      );
      return;
    }

    if (error) {
      lastCloudDiag = formatSyncDiag(getLastSyncDiag());
      reportCloudProblem(
        "save",
        `${(error.code || error.status || "err")}${error.background ? "-bg" : ""}`
      );
      const message = error.message || String(error);
      const hard =
        Boolean(error.status && HARD_SAVE_STATUSES.includes(error.status)) ||
        error.code === "too-large";
      /* Нет ответа или 5xx — «вердикта нет»: запись могла дойти. */
      const ambiguous = !error.status || Number(error.status) >= 500;

      const applyFailure = () => {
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
        confirmInCloud().then((confirmed) => {
          if (confirmed) return;
          lastSaveError = message;
          setCloudBadge("error", `Сохранение не удалось: ${message}`);
        });
      };

      if (error.background && !hard) {
        /* Отправка в фоне не подтвердилась: WebView уснул, ответ мог не дойти,
           а запрос при этом сохранён. Значок не красим и баннер не поднимаем —
           подтвердим чтением или следующей отправкой. */
        saveFailures = 0;
        lastSaveError = "";
        setCloudBadge("saving", "Сохраним, когда вернёмся в приложение");
        return;
      }

      /* Ответ мог потеряться, а запись уже в облаке. Вместо ожидания полного
         срока и слепого повтора — дешёвое чтение (622 Б) и сверка updatedAt:
         подтвердилось — зелёный сразу, нет — обычная логика повторов. */
      if (!hard && ambiguous) {
        confirmInCloud().then((confirmed) => {
          if (!confirmed) applyFailure();
        });
        return;
      }

      applyFailure();
      return;
    } else {
      lastSaveError = "";
      lastLoadError = "";
      lastCloudDiag = "";
      saveFailures = 0;
      conflictStreak = 0;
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
    /* Строка диагностики для баннера «Прогресса» (§3.1/AC-24). */
    getLastCloudDiag: () => lastCloudDiag,
  };
};
