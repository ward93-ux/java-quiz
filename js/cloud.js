/* Облачный прогресс для Telegram Mini App.
   Хранилище — Telegram CloudStorage: meta + чанки по ~3800 байт, с чексуммой.
   Вне Telegram модуль не активен: сайт работает на localStorage. */

import { TOPICS } from "./data.js?v=31";
import { isTelegram } from "./telegram.js?v=31";

export { isTelegram };

const META_KEY = "jq:meta";
const CHUNK_PREFIX = "jq:c";
const CHUNK_BYTES = 3000;
const FORMAT_VERSION = 1;
const SAVE_DELAY = 2500;
const CALL_TIMEOUT = 8000;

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
  const app = typeof window !== "undefined" && window.Telegram && window.Telegram.WebApp;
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

/* iOS-клиент часто записывает значение, но не вызывает колбэк.
   Поэтому не ждём подтверждения, а проверяем результат чтением. */
const fireSet = (key, value) =>
  new Promise((resolve) => {
    let finished = false;
    const finish = (outcome) => {
      if (finished) return;
      finished = true;
      resolve(outcome);
    };

    const timer = setTimeout(() => finish("timeout"), 700);

    try {
      cloudStorage().setItem(key, value, () => {
        clearTimeout(timer);
        finish("ok");
      });
    } catch (error) {
      clearTimeout(timer);
      finish("error");
    }
  });

const writeMeta = (text, chunks) =>
  JSON.stringify({
    v: FORMAT_VERSION,
    chunks,
    checksum: checksum(text),
    updatedAt: new Date().toISOString(),
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const saveCloud = async (snapshot) => {
  if (!isTelegram()) throw new Error("not-telegram");

  const text = JSON.stringify(snapshot);
  const chunks = chunkString(text);
  const expected = checksum(text);

  let previous = null;
  try {
    previous = parseMeta((await getItems([META_KEY]))[META_KEY]);
  } catch (error) {
    /* старых данных нет или чтение не удалось — не критично */
  }

  for (let index = 0; index < chunks.length; index += 1) {
    await fireSet(`${CHUNK_PREFIX}${index + 1}`, chunks[index]);
  }

  await fireSet(META_KEY, writeMeta(text, chunks.length));

  /* проверяем чтением: запись могла пройти без колбэка */
  for (const delay of [300, 900, 1800]) {
    await sleep(delay);
    try {
      const stored = parseMeta((await getItems([META_KEY]))[META_KEY]);
      if (stored && stored.checksum === expected) {
        if (previous && previous.chunks > chunks.length) {
          const extra = Array.from(
            { length: previous.chunks - chunks.length },
            (_, index) => `${CHUNK_PREFIX}${chunks.length + index + 1}`
          );
          removeItems(extra).catch(() => {});
        }
        return { chunks: chunks.length, bytes: text.length, verified: true };
      }
    } catch (error) {
      /* пробуем ещё раз */
    }
  }

  throw new Error("verify-failed");
};

/* ---------- Диагностика ---------- */

export const probeCloud = async () => {
  if (!isTelegram()) return { error: "not-telegram" };

  const key = "jq:probe";
  const value = String(Date.now());

  const write = await fireSet(key, value);
  await sleep(900);

  let readValue = "";
  let readError = "";
  try {
    const values = await getItems([key]);
    readValue = values[key] || "";
  } catch (error) {
    readError = error.message || String(error);
  }

  return { write, value, read: readValue, match: readValue === value, readError };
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
