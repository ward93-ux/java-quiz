/* Облачный прогресс для Telegram Mini App.
   Хранилище — Telegram CloudStorage: meta + чанки по ~3800 байт, с чексуммой.
   Вне Telegram модуль не активен: сайт работает на localStorage. */

import { TOPICS } from "./data.js";

const META_KEY = "jq:meta";
const CHUNK_PREFIX = "jq:c";
const CHUNK_BYTES = 3800;
const FORMAT_VERSION = 1;
const SAVE_DELAY = 2500;
const CALL_TIMEOUT = 8000;

const webApp = () => (typeof window !== "undefined" && window.Telegram && window.Telegram.WebApp) || null;

export const isTelegram = () => {
  const app = webApp();
  return Boolean(app && app.initData);
};

/* ---------- Интерфейс внутри Telegram ---------- */

const safely = (fn) => {
  try {
    fn();
  } catch (error) {
    /* метод может отсутствовать в старых клиентах */
  }
};

export const setupTelegramUi = () => {
  const app = webApp();
  if (!app) return;

  if (typeof document !== "undefined") document.body.classList.add("is-telegram");

  safely(() => app.ready && app.ready());
  safely(() => app.expand && app.expand());
  safely(() => app.disableVerticalSwipes && app.disableVerticalSwipes());
  /* Отступы под кнопки Telegram. contentSafeAreaInset есть с Bot API 8.0,
     но в режиме Fullsize часто приходит нулевым — берём минимум 56 px. */
  const applyInsets = () => {
    if (typeof document === "undefined") return;

    const safe = app.contentSafeAreaInset || app.safeAreaInset || {};
    const expanded = Boolean(app.isExpanded) || Boolean(app.isFullscreen);
    /* в Telegram всегда резервируем место под кнопки «Закрыть» и меню */
    const top = Math.max(Number(safe.top) || 0, 56);
    const bottom = Math.max(Number(safe.bottom) || 0, 0);

    document.documentElement.style.setProperty("--jq-tg-top", `${top}px`);
    document.documentElement.style.setProperty("--jq-tg-bottom", `${bottom}px`);
    document.body.classList.toggle("is-tg-fullscreen", Boolean(app.isFullscreen));
    document.body.classList.toggle("is-tg-expanded", expanded);

    if (!document.querySelector(".tg-shade")) {
      const shade = document.createElement("div");
      shade.className = "tg-shade";
      document.body.appendChild(shade);
    }
  };

  applyInsets();
  safely(() => app.onEvent && app.onEvent("viewportChanged", applyInsets));
  safely(() => app.onEvent && app.onEvent("fullscreenChanged", applyInsets));

  safely(() => app.setHeaderColor && app.setHeaderColor("#0b0f14"));
  safely(() => app.setBackgroundColor && app.setBackgroundColor("#0b0f14"));
  safely(() => app.setBottomBarColor && app.setBottomBarColor("#0b0f14"));

  /* полноэкранный режим — там, где поддерживается (Bot API 8.0+) */
  safely(() => {
    if (app.isVersionAtLeast && app.isVersionAtLeast("8.0") && app.requestFullscreen) {
      app.requestFullscreen();
    }
  });
};

/* ---------- Чексумма и нарезка ---------- */

export const checksum = (text) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
};

export const chunkString = (text, maxBytes = CHUNK_BYTES) => {
  const encoder = new TextEncoder();
  const chunks = [];
  let current = "";
  let bytes = 0;

  for (const char of text) {
    const size = encoder.encode(char).length;
    if (bytes + size > maxBytes && current) {
      chunks.push(current);
      current = "";
      bytes = 0;
    }
    current += char;
    bytes += size;
  }

  if (current) chunks.push(current);
  return chunks.length ? chunks : [""];
};

/* ---------- Обёртки CloudStorage ---------- */

const withTimeout = (run) =>
  new Promise((resolve, reject) => {
    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      reject(new Error("cloud-timeout"));
    }, CALL_TIMEOUT);

    const done = (error, result) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) reject(new Error(String(error)));
      else resolve(result);
    };

    try {
      run(done);
    } catch (error) {
      clearTimeout(timer);
      reject(error);
    }
  });

const cloudStorage = () => {
  const app = webApp();
  return app ? app.CloudStorage : null;
};

const getItems = (keys) =>
  withTimeout((done) => cloudStorage().getItems(keys, (error, values) => done(error, values)));

const setItem = (key, value) =>
  withTimeout((done) => cloudStorage().setItem(key, value, (error) => done(error)));

const removeItems = (keys) =>
  withTimeout((done) => cloudStorage().removeItems(keys, (error) => done(error)));

/* ---------- Слияние ---------- */

const mergeTopic = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return { best: Math.max(a.best, b.best), attempts: Math.max(a.attempts, b.attempts) };
};

const mergeSrsRecord = (a, b) => {
  if (!a) return b;
  if (!b) return a;

  const streak = Math.max(a.streak, b.streak);
  const leader = a.streak === streak ? a : b;

  return {
    streak,
    due: leader.due,
    seen: Math.max(a.seen || 0, b.seen || 0),
  };
};

export const mergeSnapshots = (local, remote) => {
  if (!remote) return local;
  if (!local) return remote;

  const topics = { ...(remote.progress.topics || {}) };
  for (const [id, record] of Object.entries(local.progress.topics || {})) {
    if (!TOPICS.some((topic) => topic.id === id)) continue;
    topics[id] = mergeTopic(record, topics[id]);
  }

  const srs = { ...(remote.srs || {}) };
  for (const [id, record] of Object.entries(local.srs || {})) {
    srs[id] = mergeSrsRecord(record, srs[id]);
  }

  const practice = { ...(remote.practice || {}) };
  for (const [id, record] of Object.entries(local.practice || {})) {
    const other = practice[id] || {};
    practice[id] = {
      solved: Boolean(record.solved || other.solved),
      code: record.code || other.code || "",
    };
  }

  return {
    progress: {
      topics,
      attempts: Math.max(local.progress.attempts || 0, remote.progress.attempts || 0),
      correct: Math.max(local.progress.correct || 0, remote.progress.correct || 0),
    },
    srs,
    practice,
  };
};

/* ---------- Чтение и запись ---------- */

const parseMeta = (value) => {
  try {
    const meta = JSON.parse(value);
    if (!meta || meta.v !== FORMAT_VERSION) return null;
    if (!Number.isInteger(meta.chunks) || meta.chunks < 1) return null;
    if (typeof meta.checksum !== "string") return null;
    return meta;
  } catch (error) {
    return null;
  }
};

export const loadCloud = async () => {
  if (!isTelegram()) throw new Error("not-telegram");

  const metaValues = await getItems([META_KEY]);
  const meta = parseMeta(metaValues[META_KEY]);
  if (!meta) return null;

  const keys = Array.from({ length: meta.chunks }, (_, index) => `${CHUNK_PREFIX}${index + 1}`);
  const values = await getItems(keys);
  const text = keys.map((key) => values[key] || "").join("");

  if (!text || checksum(text) !== meta.checksum) {
    throw new Error("cloud-corrupted");
  }

  const data = JSON.parse(text);
  if (!data || typeof data !== "object" || !data.progress) return null;

  return {
    progress: {
      topics: data.progress.topics || {},
      attempts: Number(data.progress.attempts) || 0,
      correct: Number(data.progress.correct) || 0,
    },
    srs: data.srs || {},
    practice: data.practice || {},
  };
};

export const saveCloud = async (snapshot) => {
  if (!isTelegram()) throw new Error("not-telegram");

  const text = JSON.stringify(snapshot);
  const chunks = chunkString(text);

  for (let index = 0; index < chunks.length; index += 1) {
    await setItem(`${CHUNK_PREFIX}${index + 1}`, chunks[index]);
  }

  const previous = parseMeta((await getItems([META_KEY]))[META_KEY]);
  if (previous && previous.chunks > chunks.length) {
    const extra = Array.from(
      { length: previous.chunks - chunks.length },
      (_, index) => `${CHUNK_PREFIX}${chunks.length + index + 1}`
    );
    await removeItems(extra);
  }

  await setItem(
    META_KEY,
    JSON.stringify({
      v: FORMAT_VERSION,
      chunks: chunks.length,
      checksum: checksum(text),
      updatedAt: new Date().toISOString(),
    })
  );

  return { chunks: chunks.length, bytes: text.length };
};

/* ---------- Дебаунс ---------- */

let saveTimer = null;

export const scheduleSave = (getSnapshot, onDone) => {
  if (!isTelegram()) return;
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(async () => {
    try {
      await saveCloud(getSnapshot());
      if (onDone) onDone(null);
    } catch (error) {
      if (onDone) onDone(error);
    }
  }, SAVE_DELAY);
};
