/* Синхронизация с облаком: загрузка, сохранение, индикатор, разрешение сброса. */

import { snapshot, applySnapshot, hasReset, resetTimestamp } from "./storage.js?v=0.108";
import {
  loadCloud,
  mergeSnapshots,
  shouldTakeRemoteReset,
  scheduleSave,
  flushCloud,
  hasPending,
} from "./cloud.js?v=0.108";
import { setupTelegram } from "./telegram.js?v=0.108";

export const createCloudSetup = ({ cloudBadge, isTelegram, onBack, render }) => {
  let lastCloudError = "";

const CLOUD_PATHS = {
  synced:
    '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="m9.6 13.2 1.9 1.9 3.3-3.3"/>',
  saving:
    '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="M9.2 13.4h.01M12 13.4h.01M14.8 13.4h.01"/>',
  error:
    '<path d="M7 17.5h9.2a3.8 3.8 0 0 0 .6-7.56A5.4 5.4 0 0 0 6.4 9.4 3.7 3.7 0 0 0 7 17.5Z"/><path d="m9.8 11.8 4.4 4.4M14.2 11.8l-4.4 4.4"/>',
};

const cloudIcon = (state) =>
  `<svg class="cloud-badge__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${
    CLOUD_PATHS[state] || CLOUD_PATHS.synced
  }</svg>`;

const setCloudBadge = (state, title) => {
  if (!cloudBadge) return;
  if (!state) {
    cloudBadge.hidden = true;
    return;
  }
  cloudBadge.hidden = false;
  cloudBadge.innerHTML = cloudIcon(state);
  cloudBadge.title = title;
  cloudBadge.setAttribute("aria-label", title || "Статус синхронизации");
  cloudBadge.dataset.state = state;
};

const setupCloud = () => {
  if (!isTelegram()) return;

  setupTelegram({ onBack });
  setCloudBadge("syncing", "Загрузка прогресса из Telegram");

  loadCloud()
    .then((remote) => {
      /* сброс сделали на другом устройстве — оно важнее старых локальных данных */
      if (remote && shouldTakeRemoteReset(snapshot(), remote)) {
        applySnapshot(remote);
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
          { saveDelay: 0, retryDelays: [2000, 10000] }
        );
        return;
      }

      if (remote) {
        applySnapshot(mergeSnapshots(snapshot(), remote));
        render();
      }
      setCloudBadge("synced", "Прогресс синхронизирован с Telegram");
    })
    .catch((error) => {
      lastCloudError = error.message || String(error);
      setCloudBadge("error", `Загрузка не удалась: ${lastCloudError}`);
    });

  const onCloudResult = (error) => {
    if (error && error.status === 409) {
      lastCloudError = "";
      setCloudBadge("saving", "Облако сброшено на другом устройстве — применяю");
      loadCloud()
        .then((remote) => {
          if (remote) {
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

    if (error) {
      lastCloudError = error.message || String(error);
      setCloudBadge("error", `Сохранение не удалось: ${lastCloudError}`);
    } else {
      lastCloudError = "";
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

  window.addEventListener("online", () => {
    flushCloud(() => snapshot(), onCloudResult);
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushCloud(() => snapshot(), onCloudResult);
    } else {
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
