/* Кодирование прогресса в ссылку и обратно. */
import { TOPICS } from "./data.js?v=0.155";
import { ALL_PRACTICE_TASKS } from "./practice-blocks.js?v=0.155";

/* ---------- Перенос прогресса ссылкой ---------- */

const MAX_CODE_CHARS = 400;
const MAX_TOTAL_CODE = 2000;

const solvedTaskEntries = (practice) => {
  const solved = ALL_PRACTICE_TASKS.filter(
    (task) => practice && practice[task.id] && practice[task.id].solved
  );

  const withCode = solved.map((task) => {
    const code = typeof practice[task.id].code === "string" ? practice[task.id].code : "";
    return { id: task.id, code: code.slice(0, MAX_CODE_CHARS) };
  });

  const total = withCode.reduce((sum, entry) => sum + entry.code.length, 0);
  return total <= MAX_TOTAL_CODE ? withCode : withCode.map(({ id }) => ({ id }));
};

const encodeProgress = (progress, practice = {}) => {
  const payload = JSON.stringify({
    v: 1,
    topics: progress.topics,
    attempts: progress.attempts,
    correct: progress.correct,
    practice: solvedTaskEntries(practice),
  });
  const bytes = new TextEncoder().encode(payload);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const decodeProgress = (code) => {
  try {
    const normalized = code.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data !== "object" || data.v !== 1) return null;

    const topics = {};
    for (const [id, record] of Object.entries(data.topics || {})) {
      if (!TOPICS.some((topic) => topic.id === id)) continue;
      const best = Number(record && record.best);
      if (!Number.isFinite(best)) continue;
      topics[id] = {
        best: Math.max(0, Math.min(100, Math.round(best))),
        attempts: Math.max(0, Math.round(Number(record && record.attempts) || 0)),
      };
    }

    const knownTasks = new Set(ALL_PRACTICE_TASKS.map((task) => task.id));
    const practice = Array.isArray(data.practice)
      ? data.practice
          .map((entry) =>
            typeof entry === "string"
              ? { id: entry, code: "" }
              : entry && typeof entry.id === "string"
                ? { id: entry.id, code: typeof entry.code === "string" ? entry.code.slice(0, MAX_CODE_CHARS) : "" }
                : null
          )
          .filter((entry) => entry && knownTasks.has(entry.id))
      : [];

    return {
      topics,
      attempts: Math.max(0, Math.round(Number(data.attempts) || 0)),
      correct: Math.max(0, Math.round(Number(data.correct) || 0)),
      practice,
    };
  } catch (error) {
    return null;
  }
};

/* Объединяем снимки: лучший результат и максимум попыток,
   чтобы повторный импорт одной и той же ссылки не раздувал статистику. */
const mergeProgress = (local, incoming) => {
  const topics = { ...local.topics };
  for (const [id, record] of Object.entries(incoming.topics)) {
    const current = topics[id];
    topics[id] = current
      ? {
          best: Math.max(current.best, record.best),
          attempts: Math.max(current.attempts, record.attempts),
        }
      : { ...record };
  }
  return {
    topics,
    attempts: Math.max(local.attempts, incoming.attempts),
    correct: Math.max(local.correct, incoming.correct),
  };
};

export { encodeProgress, decodeProgress, mergeProgress };
