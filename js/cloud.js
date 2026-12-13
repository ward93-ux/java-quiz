/* Синхронизация прогресса через Cloudflare Worker + D1.
   Работает только внутри Telegram: Worker проверяет подпись initData. */

import { TOPICS } from "./data.js?v=0.297";
import { API } from "./config.js?v=0.297";
import { isTelegram } from "./telegram.js?v=0.297";
import {
  isStorageWriteFailed,
  isStorageCorrupted,
  isAllowEmptyPush,
  consumeAllowEmptyPush,
  mergeTheory,
} from "./storage.js?v=0.297";
import { mergePlan } from "./daily-plan.js?v=0.297";
import { mergeSeries, normalizeSeries } from "./daily-series.js?v=0.297";

export { isTelegram };

const API_URL = API.progress;
const REMIND_URL = API.remind;
const PENDING_KEY = "java-quiz.pending.v1";
const REMIND_CACHE_KEY = "java-quiz.remind.v1";
/* Пауза перед отправкой: серия быстрых изменений схлопывается в одну
   запись. На медленном канале каждая секунда ожидания заметна, поэтому 0,8 с. */
const SAVE_DELAY = 800;
/* Канал может быть медленным: мелкий запрос уходит одним пакетом мгновенно,
   а 6 КБ с повторами доезжают за ~10 с — ровно к нашему прежнему сроку.
   Поэтому срок с запасом: обрывать запрос, который вот-вот дойдёт, нельзя. */
const REQUEST_TIMEOUT = 30000;
/* Отправка в фоне (keepalive) не может ждать ответа вечно: iOS усыпляет
   WebView, запрос доходит, а ответа клиент не получает. Без срока попытка
   висит, `saving` не снимается, и все следующие сохранения встают в очередь
   навсегда — значок при этом залипает. Поэтому у фоновой попытки есть срок:
   по нему очередь освобождается, а статус не красится (см. cloud-setup).
   Пять секунд: обычная запись укладывается в 40–100 мс, а если ответа
   нет — лучше освободить очередь раньше и повторить, чем держать снимок. */
const BACKGROUND_DEADLINE = 20000;
const RETRY_DELAYS = [2000, 10000, 60000];
const REMIND_TTL = 30 * 1000;
const REMIND_RETRY_DELAYS = [1000, 3000];

const initData = () => {
  try {
    return (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || "";
  } catch (error) {
    return "";
  }
};

/* Страница в фоне: iOS усыпляет WebView сразу после hidden, поэтому
   собственный abort по таймауту здесь вреден — он даёт 499 и ложный
   «Load failed». В фоне запрос не обрываем. */
const isHidden = () => {
  try {
    return typeof document !== "undefined" && document.visibilityState === "hidden";
  } catch (error) {
    return false;
  }
};

const requestHost = () => {
  try {
    return new URL(API_URL).host;
  } catch (error) {
    return "unknown";
  }
};

const request = async (payload, { keepalive = false, deadlineMs } = {}) => {
  const startedAt = Date.now();
  /* keepalive — чтобы браузер не рвал запрос вместе со страницей. Сигнал
     совместим с keepalive (проверено: AbortError приходит), поэтому фоновая
     попытка тоже обрывается по сроку. Иначе зависший фоновый запрос висит
     вечно, занимает соединение, и следующие запросы к тому же хосту встают
     в очередь и истекают по 10 с — ровно «красное облако при живом сервере». */
  const persistent = Boolean(keepalive) || isHidden();
  const limit = persistent
    ? Number(deadlineMs) > 0
      ? Number(deadlineMs)
      : BACKGROUND_DEADLINE
    : REQUEST_TIMEOUT;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);

  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ ...payload, initData: initData() }),
      keepalive: persistent,
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = new Error(`http-${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (error && error.name === "AbortError") {
      if (persistent) {
        const deadline = new Error("deadline");
        deadline.code = "deadline";
        deadline.background = true;
        throw deadline;
      }
      const timeout = new Error(`timeout ${requestHost()} ${Date.now() - startedAt}ms`);
      timeout.code = "timeout";
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};
const remindRequest = async (payload) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(REMIND_URL, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ ...payload, initData: initData() }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const error = new Error(`http-${response.status}`);
      error.status = response.status;
      throw error;
    }
    return await response.json();
  } catch (error) {
    if (error && error.name === "AbortError") {
      const timeout = new Error("timeout");
      timeout.code = "timeout";
      throw timeout;
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
};

/* ---------- Напоминания: кэш + ретраи ---------- */

/* Последнее успешное состояние напоминаний. Нужен, чтобы при сетевой
   ошибке показывать известное состояние, а не «недоступно». */
export const readRemindCache = () => {
  try {
    const raw = localStorage.getItem(REMIND_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    return {
      enabled: Boolean(data.enabled),
      due: Number(data.due) || 0,
      checkedAt: Number(data.checkedAt) || 0,
    };
  } catch (error) {
    return null;
  }
};

const writeRemindCache = (settings) => {
  try {
    localStorage.setItem(
      REMIND_CACHE_KEY,
      JSON.stringify({
        enabled: Boolean(settings.enabled),
        due: Number(settings.due) || 0,
        checkedAt: Number(settings.checkedAt) || Date.now(),
      })
    );
  } catch (error) {
    /* приватный режим или переполнение — живём без кэша */
  }
};

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const fetchReminders = async (retryDelays) => {
  let lastError = null;

  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      const data = await remindRequest({ mode: "get" });
      const settings = {
        enabled: Boolean(data.enabled),
        due: Number(data.due) || 0,
        checkedAt: Date.now(),
      };
      writeRemindCache(settings);
      return settings;
    } catch (error) {
      lastError = error;
      const retriable = !error || error.status === undefined || error.status >= 500 || error.code === "timeout";
      if (!retriable) break;
      if (attempt < retryDelays.length) await delay(retryDelays[attempt]);
    }
  }

  const error = lastError instanceof Error ? lastError : new Error("remind-failed");
  error.cached = readRemindCache();
  throw error;
};

let remindInFlight = null;

/* getReminders: свежий кэш (<30 с) отдаётся мгновенно; при промахе — один
   запрос с двумя ретраями (1/3 с). Параллельные вызовы делят in-flight. */
export const getReminders = (options = {}) => {
  if (!isTelegram()) return Promise.reject(new Error("not-telegram"));

  const { useCache = true, retryDelays = REMIND_RETRY_DELAYS } = options;
  const cached = readRemindCache();
  if (useCache && cached && Date.now() - cached.checkedAt < REMIND_TTL) {
    return Promise.resolve({ ...cached, cached: true });
  }

  if (remindInFlight) return remindInFlight;

  const task = fetchReminders(retryDelays);
  remindInFlight = task;
  const clear = () => {
    if (remindInFlight === task) remindInFlight = null;
  };
  task.then(clear, clear);
  return task;
};

export const setReminders = async (enabled) => {
  if (!isTelegram()) throw new Error("not-telegram");
  const data = await remindRequest({ mode: "set", enabled: Boolean(enabled) });
  const known = readRemindCache();
  writeRemindCache({
    enabled: Boolean(data.enabled),
    due: known ? known.due : 0,
    checkedAt: Date.now(),
  });
  return { enabled: Boolean(data.enabled) };
};

/* Сброс на другом устройстве важнее старых локальных данных. */
export const shouldTakeRemoteReset = (local, remote) => {
  /* resetAt — это поколение сброса, а не дата правки. Сравниваем его с
     локальным resetAt: updatedAt офлайн-устройства не должно отменять reset. */
  const remoteReset = Number(remote && remote.resetAt) || 0;
  const localReset = Number(local && local.resetAt) || 0;
  return remoteReset > 0 && remoteReset > localReset;
};

/* ---------- Слияние ---------- */

const mergeExplanationRecord = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return {
    ok: Math.max(Number(a.ok) || 0, Number(b.ok) || 0),
    bad: Math.max(Number(a.bad) || 0, Number(b.bad) || 0),
    lastAt: Math.max(Number(a.lastAt) || 0, Number(b.lastAt) || 0),
  };
};

const mergePhraseRecord = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return {
    ok: Math.max(Number(a.ok) || 0, Number(b.ok) || 0),
    bad: Math.max(Number(a.bad) || 0, Number(b.bad) || 0),
    known: Math.max(Number(a.known) || 0, Number(b.known) || 0),
    again: Math.max(Number(a.again) || 0, Number(b.again) || 0),
    lastAt: Math.max(Number(a.lastAt) || 0, Number(b.lastAt) || 0),
  };
};

const newer = (local, remote) =>
  (Number(remote && remote.updatedAt) || 0) > (Number(local && local.updatedAt) || 0) ? remote : local;

const mergeRecordMap = (local, remote, mergeOne) => {
  const result = { ...(remote || {}) };
  for (const [id, record] of Object.entries(local || {})) {
    result[id] = mergeOne(record, result[id]);
  }
  return result;
};

const mergeExplanationSrsBucket = (local, remote) => {
  const result = { ...(remote || {}) };
  for (const [id, record] of Object.entries(local || {})) {
    result[id] = mergeSrsRecord(record, result[id]);
  }
  return result;
};

const mergeExplanationSrs = (local, remote) => {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  return {
    v: 1,
    terms: mergeExplanationSrsBucket(local.terms, remote.terms),
    code: mergeExplanationSrsBucket(local.code, remote.code),
    phrases: mergeExplanationSrsBucket(local.phrases, remote.phrases),
    updatedAt: Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0),
  };
};

const mergeExplanation = (local, remote) => {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  const lead = newer(local, remote);
  return {
    v: 1,
    terms: mergeRecordMap(local.terms, remote.terms, mergeExplanationRecord),
    lastSetId: lead.lastSetId || null,
    updatedAt: Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0),
  };
};

const mergeExplanationCode = (local, remote) => {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  const lead = newer(local, remote);
  return {
    v: 1,
    exercises: mergeRecordMap(local.exercises, remote.exercises, mergeExplanationRecord),
    lastSetId: lead.lastSetId || null,
    updatedAt: Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0),
  };
};

const mergeExplanationPhrase = (local, remote) => {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  const lead = newer(local, remote);
  return {
    v: 2,
    situations: mergeRecordMap(local.situations, remote.situations, mergePhraseRecord),
    cards: mergeRecordMap(local.cards, remote.cards, mergePhraseRecord),
    lastSetId: lead.lastSetId || null,
    updatedAt: Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0),
  };
};

const mergeTopic = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  return { best: Math.max(a.best, b.best), attempts: Math.max(a.attempts, b.attempts) };
};

const mergeSrsRecord = (a, b) => {
  if (!a) return b;
  if (!b) return a;

  const streak = Math.max(a.streak, b.streak);

  let leader;
  if (a.streak > b.streak) leader = a;
  else if (b.streak > a.streak) leader = b;
  else leader = (a.due || 0) >= (b.due || 0) ? a : b;

  return {
    streak,
    due: leader.due,
    seen: Math.max(a.seen || 0, b.seen || 0),
  };
};

const dailyCount = (value) => {
  const count = Number(value);
  return Number.isFinite(count) && count > 0 ? count : 0;
};

/* Суммировать нельзя: один и тот же ответ приходит и локально, и из облака. */
const mergeDaily = (local, remote) => {
  const daily = {};
  for (const [day, count] of Object.entries(remote || {})) {
    daily[day] = dailyCount(count);
  }
  for (const [day, count] of Object.entries(local || {})) {
    daily[day] = Math.max(daily[day] || 0, dailyCount(count));
  }
  return daily;
};

const practiceTime = (value) => (Number.isFinite(value) ? value : 0);

/* Практика в снимке — только solved/solvedAt (AC-56). Слияние собирает запись
   из трёх полей снимка и никогда не переносит srs/code (AC-57/AC-72/AC-73). */
const mergePracticeRecord = (local, remote) => {
  const record = { code: local.code || remote.code || "" };
  if (local.solved === true || remote.solved === true) record.solved = true;
  const solvedAt = Math.max(practiceTime(local.solvedAt), practiceTime(remote.solvedAt));
  if (solvedAt > 0) record.solvedAt = solvedAt;
  return record;
};

const mergePractice = (local, remote) => {
  const result = {};
  const ids = new Set([...Object.keys(remote || {}), ...Object.keys(local || {})]);
  for (const id of ids) {
    const localRecord = (local && local[id]) || {};
    const remoteRecord = (remote && remote[id]) || {};
    result[id] = mergePracticeRecord(localRecord, remoteRecord);
  }
  return result;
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

  const practice = mergePractice(local.practice, remote.practice);

  const daily = mergeDaily(local.daily, remote.daily);

  const lectures = { ...(remote.lectures || {}) };
  for (const [id, record] of Object.entries(local.lectures || {})) {
    const readAt = Math.max(Number(record && record.readAt) || 0, Number(lectures[id] && lectures[id].readAt) || 0);
    if (readAt) lectures[id] = { readAt };
  }

  const exams = { ...(remote.exams || {}) };
  for (const [id, value] of Object.entries(local.exams || {})) {
    exams[id] = Math.max(Number(exams[id]) || 0, Number(value) || 0);
  }

  const quizDaily = { ...(remote.quizDaily || {}) };
  for (const [day, record] of Object.entries(local.quizDaily || {})) {
    const other = quizDaily[day] || { n: 0, c: 0 };
    quizDaily[day] = {
      n: Math.max(other.n || 0, record.n || 0),
      c: Math.max(other.c || 0, record.c || 0),
    };
  }

  const result = {
    progress: {
      topics,
      attempts: Math.max(local.progress.attempts || 0, remote.progress.attempts || 0),
      correct: Math.max(local.progress.correct || 0, remote.progress.correct || 0),
    },
    srs,
    practice,
    daily,
    quizDaily,
    lectures,
    exams,
    /* поколение сброса переживает обычный merge между устройствами */
    resetAt: Math.max(Number(local.resetAt) || 0, Number(remote.resetAt) || 0),
  };
  /* #47: план на день сливается по §5.5, журнал — по приоритету статусов.
     Старый снимок без полей не стирает локальные значения (M2/AC-38). */
  const dailyPlan = mergePlan(local.dailyPlan, remote.dailyPlan);
  if (dailyPlan) result.dailyPlan = dailyPlan;
  const localSeries = normalizeSeries(local.series);
  const remoteSeries = normalizeSeries(remote.series);
  if (localSeries && remoteSeries) result.series = mergeSeries(localSeries, remoteSeries);
  else if (localSeries || remoteSeries) result.series = localSeries || remoteSeries;

  const explanation = mergeExplanation(local.explanation, remote.explanation);
  const explanationCode = mergeExplanationCode(local.explanationCode, remote.explanationCode);
  const explanationPhrase = mergeExplanationPhrase(local.explanationPhrase, remote.explanationPhrase);
  const explanationSrs = mergeExplanationSrs(local.explanationSrs, remote.explanationSrs);
  if (explanation) result.explanation = explanation;
  if (explanationCode) result.explanationCode = explanationCode;
  if (explanationPhrase) result.explanationPhrase = explanationPhrase;
  if (explanationSrs) result.explanationSrs = explanationSrs;
  /* #126: отсутствующее поле старого снимка не стирает локальную теорию;
     при наличии обеих сторон — max/OR и лидер по srs (см. mergeTheory). */
  const theory = mergeTheory(local.theory, remote.theory);
  if (theory) result.theory = theory;
  return result;
};

export { mergeTheory };

/* ---------- API ---------- */

export const loadCloud = async () => {
  if (!isTelegram()) throw new Error("not-telegram");

  const data = await request({ mode: "load" });
  return data && data.progress ? data.progress : null;
};

const MAX_SNAPSHOT_BYTES = 60 * 1024;

/* «Пустой» — ровно те три раздела, ради которых облако и нужно. Остальные
   поля (отметки лекций, дневная активность) сами по себе не повод затирать
   облако: без тем, SRS и практики снимок считается пустым. */
export const isSnapshotEmpty = (snap) => {
  if (!snap) return true;
  const topics = snap.progress && snap.progress.topics;
  const hasTopics = topics && typeof topics === "object" && Object.keys(topics).length > 0;
  const hasSrs = snap.srs && typeof snap.srs === "object" && Object.keys(snap.srs).length > 0;
  const hasPractice =
    snap.practice && typeof snap.practice === "object" && Object.keys(snap.practice).length > 0;
  /* #126: пользователь, прошедший только теорию, тоже должен синкаться. */
  const hasTheory =
    snap.theory &&
    snap.theory.cards &&
    typeof snap.theory.cards === "object" &&
    Object.values(snap.theory.cards).some((record) => record && record.done === true);
  return !hasTopics && !hasSrs && !hasPractice && !hasTheory;
};

/* Причина, по которой снимок нельзя отправлять. Код используется и как
   error.code, чтобы интерфейс показал нужный статус. */
export const cloudPushBlockedReason = (snap, allowEmpty = false) => {
  if (isStorageWriteFailed() || isStorageCorrupted()) return "storage-broken";
  if (isSnapshotEmpty(snap) && !allowEmpty && !isAllowEmptyPush()) return "empty-snapshot";
  return "";
};

/* На мобильных сетях теряются большие POST-тела: 19 КБ уходят, 6 КБ проходят
   заметно стабильнее. Поэтому крупный снимок едет сжатым (gzip + base64) в том
   же text/plain теле — без заголовка Content-Encoding, чтобы не поднимать CORS
   preflight, который в WebView не проходит. */
const COMPRESS_ABOVE = 4096;

const toBase64 = (bytes) => {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
};

const encodeSavePayload = async (snapshot) => {
  const json = JSON.stringify(snapshot);
  if (json.length <= COMPRESS_ABOVE || typeof CompressionStream === "undefined") {
    return { progress: snapshot };
  }
  try {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
    const buffer = await new Response(stream).arrayBuffer();
    return { gz: toBase64(new Uint8Array(buffer)) };
  } catch (error) {
    return { progress: snapshot };
  }
};

export const saveCloud = async (snapshot, options = {}) => {
  if (!isTelegram()) throw new Error("not-telegram");

  const bytes = new TextEncoder().encode(JSON.stringify(snapshot)).length;
  if (bytes > MAX_SNAPSHOT_BYTES) {
    const error = new Error("Слишком большой прогресс для облака");
    error.code = "too-large";
    error.bytes = bytes;
    throw error;
  }

  const payload = await encodeSavePayload(snapshot);
  await request({ mode: "save", ...payload }, options);
  return true;
};

/* ---------- Очередь и повторы ---------- */

let saveTimer = null;
let retryTimer = null;
let retryIndex = 0;
let saving = false;
/* Один слот «что отправить после текущего запроса». Не список снимков:
   снимок полный, поэтому при завершении берём самый свежий через getSnapshot. */
let queued = null;

const setPending = (value) => {
  try {
    localStorage.setItem(PENDING_KEY, value ? "1" : "0");
  } catch (error) {
    /* приватный режим — работаем без пометки */
  }
};

export const hasPending = () => {
  try {
    return localStorage.getItem(PENDING_KEY) === "1";
  } catch (error) {
    return false;
  }
};

/* Диагностика без ответа: код ошибки уходит обычным запросом, который
   долетает до Worker'а даже когда ответ клиенту не возвращается. Воркер
   пишет mode в sync-лог, поэтому код виден в хвосте без изменений воркера. */
/* Замер канала: после первого таймаута записи отправляем запросы-зонды
   разного размера. Ответы не нужны — важно, какие из них долетят до
   Cloudflare: это видно в sync-логе по mode. Так мы узнаём, при каком размере
   тела рвётся канал, не трогая владельца. */
let transportProbed = false;
const probeTransport = () => {
  if (transportProbed || !isTelegram()) return;
  transportProbed = true;
  [1024, 4096, 16384].forEach((size, index) => {
    setTimeout(() => {
      try {
        const body = JSON.stringify({
          mode: `diag-size-${size}`,
          initData: initData(),
          junk: "x".repeat(size),
        });
        fetch(API_URL, {
          method: "POST",
          headers: { "content-type": "text/plain;charset=UTF-8" },
          body,
          keepalive: true,
        }).catch(() => {});
      } catch (error) {
        /* зонд не должен ничего ломать */
      }
    }, index * 400);
  });
};

const reportedProblems = new Set();
export const reportCloudProblem = (kind, code) => {
  if (kind === "save" && String(code) === "timeout") probeTransport();
  try {
    if (!isTelegram()) return;
    const reason = String(code === undefined || code === null ? "unknown" : code).replace(/[^a-z0-9]+/gi, "").slice(0, 24) || "unknown";
    const tag = `${kind}-${reason}`;
    if (reportedProblems.has(tag)) return;
    reportedProblems.add(tag);
    fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ mode: `diag-${tag}`, initData: initData() }),
      keepalive: true,
    }).catch(() => {});
  } catch (error) {
    /* диагностика не должна ломать синхронизацию */
  }
};

/* Запись подтверждена чтением: снимок в облаке, очередь можно снимать.
   Нужно для случая «ответ потерялся» — сервер сохранил, а клиент этого не
   узнал и держал красный значок. */
export const markSynced = () => {
  queued = null;
  retryIndex = 0;
  setPending(false);
};

const clearTimers = () => {
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  saveTimer = null;
  retryTimer = null;
};

const queueAttempt = (getSnapshot, onDone, timings) => {
  queued = { getSnapshot, onDone, timings };
  setPending(true);
};

const attemptSave = async (getSnapshot, onDone, timings) => {
  if (saving) {
    queueAttempt(getSnapshot, onDone, timings);
    return;
  }
  saving = true;
  let queuedAfter = false;

  try {
    const payload = getSnapshot();
    const blocked = cloudPushBlockedReason(payload, Boolean(timings && timings.allowEmpty));
    if (blocked) {
      const error = new Error(blocked);
      error.code = blocked;
      /* Битое хранилище оставляем в очереди: после восстановления отправим.
         Пустой снимок отправлять нечего — снимаем пометку. */
      setPending(blocked !== "empty-snapshot");
      if (blocked === "empty-snapshot") queued = null;
      if (onDone) onDone(error);
      return;
    }

    await saveCloud(payload, {
      keepalive: Boolean(timings && timings.keepalive),
      deadlineMs: timings && timings.deadlineMs,
    });
    if (queued) {
      /* Новый снимок появился, пока шёл запрос. Этот уже в облаке — сообщаем
         успех, иначе значок остаётся красным после удачной записи, хотя
         следующий attempt уйдёт из finally. */
      queuedAfter = true;
      setPending(true);
      if (onDone) onDone(null);
    } else {
      setPending(false);
      consumeAllowEmptyPush();
      retryIndex = 0;
      if (onDone) onDone(null);
    }
  } catch (error) {
    /* Отправка в фоне не подтвердилась — это не повод красить значок:
       WebView мог уснуть, а запрос при этом дошёл. Помечаем, чтобы
       интерфейс отличил «не знаем» от «точно не сохранили». */
    if (error && typeof error === "object" && (Boolean(timings && timings.keepalive) || isHidden())) {
      error.background = true;
    }

    if (error && error.code === "too-large") {
      queued = null;
      setPending(false);
      retryIndex = 0;
      if (onDone) onDone(error);
      return;
    }

    if (error && error.status === 409) {
      /* облако сброшено с другого устройства — не перезаписываем и не повторяем */
      queued = null;
      setPending(false);
      retryIndex = 0;
      if (onDone) onDone(error);
      return;
    }

    setPending(true);
    if (onDone) onDone(error);

    /* Если появился новый снимок, finally отправит его сразу; отдельный
       retry для устаревшего не нужен. Иначе повторяем текущий. */
    if (queued) {
      queuedAfter = true;
    } else {
      const delays = timings.retryDelays;
      if (retryIndex < delays.length) {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          /* Повтор из фона — уже обычная отправка: keepalive не наследуем.
             Иначе зависший фоновый запрос повторяется с тем же keepalive
             и навсегда держит очередь сохранений. */
          attemptSave(getSnapshot, onDone, { ...timings, keepalive: false });
        }, delays[retryIndex]);
        retryIndex += 1;
      }
    }
  } finally {
    saving = false;
    if (queuedAfter && queued) {
      const next = queued;
      queued = null;
      attemptSave(next.getSnapshot, next.onDone, next.timings);
    }
  }
};
const schedule = (getSnapshot, onDone, timings) => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    attemptSave(getSnapshot, onDone, timings);
  }, timings.saveDelay);
};

const defaultTimings = { saveDelay: SAVE_DELAY, retryDelays: RETRY_DELAYS };

const normalizeTimings = (timings) => ({ ...defaultTimings, ...(timings || {}) });

export const scheduleSave = (getSnapshot, onDone, timings) => {
  if (!isTelegram()) return;
  const config = normalizeTimings(timings);
  setPending(true);
  if (saving) {
    queueAttempt(getSnapshot, onDone, config);
    return;
  }
  schedule(getSnapshot, onDone, config);
};

/* Немедленная отправка: при уходе в фон, при возврате сети, при старте.
   На hidden браузер может усыпить WebView сразу после запроса, поэтому
   шлём с keepalive и без abort: иначе Cloudflare пишет 499. */
export const flushCloud = (getSnapshot, onDone, timings) => {
  if (!isTelegram() || !hasPending()) return;
  const config = normalizeTimings(timings);
  const keepalive = config.keepalive !== undefined ? Boolean(config.keepalive) : isHidden();
  const merged = { ...config, keepalive };
  clearTimers();
  retryIndex = 0;
  if (saving) {
    queueAttempt(getSnapshot, onDone, merged);
    return;
  }
  attemptSave(getSnapshot, onDone, merged);
};
