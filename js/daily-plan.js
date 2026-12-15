/* Дневной план (#47): чистые функции генерации и отметки выполнения.
   Без DOM, без storage, без Date.now()/Math.random() по умолчанию:
   день и время приходят аргументами, контент — параметром content. */

import { TOPICS } from "./data.js?v=0.308";
import { EXPLANATION_CODE_EXERCISES } from "./explanation-code-content.js?v=0.308";
import { EXPLANATION_TERMS } from "./explanation-content.js?v=0.308";
import { GOAL_PERCENT } from "./lecture-state.js?v=0.308";
import { MSK_OFFSET_MS, mskDayKey } from "./daily-series.js?v=0.308";
import { plural } from "./util.js?v=0.308";

export { MSK_OFFSET_MS, mskDayKey };

export const PLAN_VERSION = 1;
export const PLAN_SIZE = 5;
export const PLAN_TERM_SLOTS = 2;
export const PLAN_QUESTION_SLOTS = 2;
export const PLAN_CODE_SLOTS = 1;
export const PLAN_STATUSES = ["pending", "done", "unavailable"];
/* #128: исход пункта. null — старый план/данных нет; он не считается ошибкой. */
export const PLAN_OUTCOMES = ["ok", "bad"];

export const normalizeOutcome = (value) =>
  PLAN_OUTCOMES.includes(value) ? value : null;

export const needFor = (total) => Math.max(0, Math.trunc(Number(total) || 0));

export const planItemId = (type, ref) => `${type}:${ref}`;

/* Детерминированный хеш: «при равенстве — хеш(day + id)» (§6.2). */
export const hash = (value) => {
  const text = String(value);
  let result = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    result ^= text.charCodeAt(index);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
};

/* ---------- нормализация и счётчики ---------- */

export const planTotals = (plan) => {
  const items = plan && Array.isArray(plan.items) ? plan.items : [];
  const active = items.filter((item) => item && item.status !== "unavailable");
  const done = active.filter((item) => item.status === "done").length;
  const total = active.length;
  return {
    total,
    done: Math.min(done, total),
    pending: total - done,
    unavailable: items.length - total,
  };
};

/* Пункт выполнен, если он есть в плане и не снят как unavailable. */
export const isPlanComplete = (plan) => {
  const { total, done } = planTotals(plan);
  return total > 0 && done === total;
};

export const planComposition = (plan) => {
  const items = plan && Array.isArray(plan.items) ? plan.items : [];
  const active = items.filter((item) => item.status !== "unavailable");
  const terms = active.filter((item) => item.type === "term").length;
  const questions = active.filter((item) => item.type === "question").length;
  const code = active.filter((item) => item.type === "code").length;
  const parts = [
    terms
      ? `${terms} ${plural(terms, "повторение", "повторения", "повторений")}`
      : "повторений нет",
  ];
  if (questions) parts.push(`${questions} ${plural(questions, "вопрос", "вопроса", "вопросов")}`);
  if (code) parts.push(`${code} ${plural(code, "код", "кода", "кодов")}`);
  return parts.join(" · ");
};

/* Заголовок пункта — снимок на день (§6.2 п.5): при обновлении контента
   план не переписывается, а при удалении пункт становится unavailable. */
const termItem = (term) => ({
  id: planItemId("term", term.id),
  type: "term",
  ref: term.id,
  title: term.title,
  status: "pending",
  doneAt: null,
  outcome: null,
});

const questionItem = (topic, index) => ({
  id: planItemId("question", `${topic.id}:${index}`),
  type: "question",
  ref: `${topic.id}:${index}`,
  title: topic.questions[index].q,
  status: "pending",
  doneAt: null,
  outcome: null,
});

const codeItem = (exercise) => ({
  id: planItemId("code", exercise.id),
  type: "code",
  ref: exercise.id,
  title: `Разбор кода · ${exercise.title}`,
  status: "pending",
  doneAt: null,
  outcome: null,
});

/* ---------- генерация ---------- */

const themeBest = (topics, topicId) => {
  const record = topics && topics[topicId];
  if (!record) return null;
  const best = Number(record.best);
  return Number.isFinite(best) ? best : null;
};

const isWeak = (topics, topicId) => {
  const best = themeBest(topics, topicId);
  return best === null || best < GOAL_PERCENT;
};

const allowedLectures = (lectures) => {
  const list = Array.isArray(lectures) ? lectures : [];
  if (!list.length) return null;
  const unlocked = new Set(list.filter((lecture) => lecture && lecture.unlocked).map((lecture) => Number(lecture.id)));
  return unlocked;
};

const isAllowedTopic = (topic, unlocked) => !unlocked || unlocked.has(Number(topic.lesson));

/* Пул вопросов: слабые темы открытых лекций, приоритет SRS → best → хеш. */
const questionPool = ({ day, topics, lectures, currentLectureId, content, quizDue }) => {
  const unlocked = allowedLectures(lectures);
  const dueSet = new Set((quizDue || []).map((entry) => `${entry.topicId}:${entry.index}`));
  const pool = [];
  const catalog = Array.isArray(content.topics) ? content.topics : TOPICS;

  catalog.forEach((topic) => {
    if (!isAllowedTopic(topic, unlocked)) return;
    if (!isWeak(topics, topic.id)) return;
    const best = themeBest(topics, topic.id);
    topic.questions.forEach((question, index) => {
      pool.push({
        topic,
        index,
        current: topic.lesson === currentLectureId,
        srs: dueSet.has(`${topic.id}:${index}`),
        best: best === null ? -1 : best,
        hash: hash(`${day}|${topic.id}|${index}`),
      });
    });
  });

  pool.sort((a, b) => {
    if (a.srs !== b.srs) return a.srs ? -1 : 1;
    if (a.best !== b.best) return a.best - b.best;
    return a.hash - b.hash;
  });
  return pool;
};

const anyQuestionPool = ({ day, content, lectures, currentLectureId, used }) => {
  const unlocked = allowedLectures(lectures);
  const catalog = Array.isArray(content.topics) ? content.topics : TOPICS;
  const pool = [];
  catalog.forEach((topic) => {
    if (!isAllowedTopic(topic, unlocked)) return;
    topic.questions.forEach((question, index) => {
      if (used.has(planItemId("question", `${topic.id}:${index}`))) return;
      pool.push({
        topic,
        index,
        current: topic.lesson === currentLectureId,
        hash: hash(`${day}|${topic.id}|${index}`),
      });
    });
  });
  return pool.sort((a, b) => a.hash - b.hash);
};

export const buildPlan = ({
  day = mskDayKey(0),
  now = 0,
  termsDue = [],
  quizDue = [],
  topics = {},
  lectures = [],
  currentLectureId = null,
  codeOk = {},
  explanationUnlocked = true,
  content = {},
  size = PLAN_SIZE,
} = {}) => {
  const catalog = {
    terms: Array.isArray(content.terms) ? content.terms : EXPLANATION_TERMS,
    topics: Array.isArray(content.topics) ? content.topics : TOPICS,
    exercises: Array.isArray(content.exercises) ? content.exercises : EXPLANATION_CODE_EXERCISES,
  };
  const termById = new Map(catalog.terms.map((term) => [term.id, term]));
  const exerciseById = new Map(catalog.exercises.map((exercise) => [exercise.id, exercise]));

  const items = [];
  const used = new Set();
  const push = (item) => {
    if (!item || used.has(item.id) || items.length >= size) return false;
    used.add(item.id);
    items.push(item);
    return true;
  };

  /* 1. Два термина: самые просроченные (§6.2 п.1). */
  const dueTerms = (termsDue || [])
    .filter((entry) => entry && entry.bucket === "terms")
    .slice()
    .sort((a, b) => (Number(a.due) || 0) - (Number(b.due) || 0));
  dueTerms.slice(0, PLAN_TERM_SLOTS).forEach((entry) => {
    const term = termById.get(entry.id);
    if (term) push(termItem(term));
  });

  /* 2. Два вопроса: слабые темы открытых лекций, текущая лекция — только
     если без неё пул не набирает 2 (AC-04). */
  const pool = questionPool({
    day,
    topics,
    lectures,
    currentLectureId,
    content: catalog,
    quizDue,
  });
  const outside = pool.filter((entry) => !entry.current);
  const basePool = outside.length >= PLAN_QUESTION_SLOTS ? outside : pool;
  basePool.slice(0, PLAN_QUESTION_SLOTS).forEach((entry) => {
    push(questionItem(entry.topic, entry.index));
  });

  /* 3. Один код: упражнение с минимальным ok, при равенстве — хеш (§6.2 п.3). */
  if (explanationUnlocked && catalog.exercises.length) {
    const ranked = catalog.exercises
      .map((exercise) => ({
        exercise,
        ok: Math.max(0, Math.trunc(Number(codeOk[exercise.id]) || 0)),
        hash: hash(`${day}|${exercise.id}`),
      }))
      .sort((a, b) => (a.ok !== b.ok ? a.ok - b.ok : a.hash - b.hash));
    if (ranked[0]) push(codeItem(ranked[0].exercise));
  }

  /* 4. Добор до 5: вопросы слабых тем вне текущей лекции → вопросы любых тем
     → оставшиеся термины → второй код, только если иначе пунктов < 5. */
  let guard = 0;
  while (items.length < size && guard < size * 4) {
    guard += 1;
    const before = items.length;

    const weakOutside = pool.filter((entry) => !entry.current && !used.has(planItemId("question", `${entry.topic.id}:${entry.index}`)));
    if (weakOutside.length) {
      const entry = weakOutside[0];
      push(questionItem(entry.topic, entry.index));
    }

    if (items.length === before) {
      const any = anyQuestionPool({ day, content: catalog, lectures, currentLectureId, used });
      const anyOutside = any.filter((entry) => !entry.current);
      const pick = anyOutside[0] || any[0];
      if (pick) push(questionItem(pick.topic, pick.index));
    }

    if (items.length === before) {
      const extraTerm = dueTerms
        .map((entry) => termById.get(entry.id))
        .find((term) => term && !used.has(planItemId("term", term.id)));
      if (extraTerm) push(termItem(extraTerm));
    }

    if (items.length === before) {
      const usedCode = items.some((item) => item.type === "code");
      if (!usedCode && explanationUnlocked) {
        const exercise = catalog.exercises
          .filter((item) => !used.has(planItemId("code", item.id)))
          .map((item) => ({ item, hash: hash(`${day}|${item.id}`) }))
          .sort((a, b) => a.hash - b.hash)[0];
        if (exercise) push(codeItem(exercise.item));
      }
    }

    if (items.length === before) break;
  }

  const total = items.length;
  return {
    v: PLAN_VERSION,
    day,
    generatedAt: Number(now) || 0,
    total,
    items,
    status: total > 0 ? "ok" : "failed",
    seriesCounted: false,
    celebrated: false,
    updatedAt: Number(now) || 0,
  };
};

/* ---------- нормализация хранимого плана ---------- */

export const normalizePlan = (raw) => {
  if (!raw || typeof raw !== "object" || Number(raw.v) !== PLAN_VERSION) return null;
  if (typeof raw.day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw.day)) return null;
  if (!Array.isArray(raw.items)) return null;

  const seen = new Set();
  const items = [];
  raw.items.forEach((item) => {
    if (!item || typeof item !== "object") return;
    if (!["term", "question", "code"].includes(item.type)) return;
    if (typeof item.ref !== "string" || !item.ref) return;
    const id = planItemId(item.type, item.ref);
    if (seen.has(id)) return;
    seen.add(id);
    const status = PLAN_STATUSES.includes(item.status) ? item.status : "pending";
    items.push({
      id,
      type: item.type,
      ref: item.ref,
      title: typeof item.title === "string" ? item.title : item.ref,
      status,
      doneAt: Number.isFinite(Number(item.doneAt)) && Number(item.doneAt) > 0 ? Number(item.doneAt) : null,
      outcome: normalizeOutcome(item.outcome),
    });
  });

  return {
    v: PLAN_VERSION,
    day: raw.day,
    generatedAt: Math.max(0, Number(raw.generatedAt) || 0),
    total: items.filter((item) => item.status !== "unavailable").length,
    items,
    status: raw.status === "failed" && !items.length ? "failed" : "ok",
    seriesCounted: raw.seriesCounted === true,
    celebrated: raw.celebrated === true,
    updatedAt: Math.max(0, Number(raw.updatedAt) || 0),
  };
};

/* Пункты, контент которых удалён, снимаются из total и need (§5.6, AC-19). */
export const applyAvailability = (plan, content = {}) => {
  if (!plan) return plan;
  const catalog = {
    terms: Array.isArray(content.terms) ? content.terms : EXPLANATION_TERMS,
    topics: Array.isArray(content.topics) ? content.topics : TOPICS,
    exercises: Array.isArray(content.exercises) ? content.exercises : EXPLANATION_CODE_EXERCISES,
  };
  const termIds = new Set(catalog.terms.map((term) => term.id));
  const exerciseIds = new Set(catalog.exercises.map((exercise) => exercise.id));
  const topicById = new Map(catalog.topics.map((topic) => [topic.id, topic]));

  let changed = false;
  const items = plan.items.map((item) => {
    let exists = true;
    if (item.type === "term") exists = termIds.has(item.ref);
    else if (item.type === "code") exists = exerciseIds.has(item.ref);
    else {
      const [topicId, index] = item.ref.split(":");
      const topic = topicById.get(topicId);
      exists = Boolean(topic && topic.questions[Number(index)]);
    }
    if (exists) return item;
    changed = true;
    return { ...item, status: "unavailable" };
  });

  if (!changed) return plan;
  const total = items.filter((item) => item.status !== "unavailable").length;
  return { ...plan, items, total };
};

/* Идемпотентная отметка: любой ответ (верный/неверный) закрывает пункт,
   skip не закрывает. День сессии важнее «сегодня» (AC-37/AC-41).
   #128: outcome пишется вместе с done; повторный вызов ничего не меняет. */
export const markItemDone = (plan, type, ref, at = 0, planDay = null, outcome = null) => {
  if (!plan || !Array.isArray(plan.items)) return null;
  const day = planDay || plan.day;
  if (!day || plan.day !== day) return null;
  const id = planItemId(type, ref);
  const index = plan.items.findIndex((item) => item.id === id);
  if (index < 0) return null;
  const item = plan.items[index];
  if (item.status !== "pending") return null;

  const items = plan.items.slice();
  items[index] = {
    ...item,
    status: "done",
    doneAt: Number(at) || 0,
    outcome: normalizeOutcome(outcome),
  };
  const total = items.filter((entry) => entry.status !== "unavailable").length;
  return {
    ...plan,
    items,
    total,
    updatedAt: Math.max(Number(plan.updatedAt) || 0, Number(at) || 0),
  };
};

export const setPlanFlag = (plan, flag, value = true) => {
  if (!plan || !Object.prototype.hasOwnProperty.call(plan, flag)) return plan;
  if (plan[flag] === value) return plan;
  return { ...plan, [flag]: value };
};

/* ---------- слияние двух устройств (§5.5) ---------- */

const idsKey = (plan) =>
  plan.items
    .map((item) => item.id)
    .sort()
    .join(",");

const canonicalPlan = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  if (a.day !== b.day) return a.day > b.day ? a : b;
  if (a.generatedAt !== b.generatedAt) return a.generatedAt < b.generatedAt ? a : b;
  const { done: doneA } = planTotals(a);
  const { done: doneB } = planTotals(b);
  if (doneA !== doneB) return doneA > doneB ? a : b;
  return idsKey(a) <= idsKey(b) ? a : b;
};

/* Канонический план — ранний на день. Done объединяется по id (OR),
   чужие пункты не засчитываются; seriesCounted/celebrated — OR (M7). */
export const mergePlan = (local, remote) => {
  const a = normalizePlan(local);
  const b = normalizePlan(remote);
  if (!a) return b;
  if (!b) return a;

  const winner = canonicalPlan(a, b);
  const loser = winner === a ? b : a;
  if (winner.day !== loser.day) return winner;

  const sources = [...winner.items, ...loser.items];
  const doneById = new Set(
    sources.filter((item) => item && item.status === "done").map((item) => item.id)
  );
  /* #128: outcome — приоритет ok > bad > null; старый снимок без поля
     не затирает локальный исход. */
  const outcomeById = new Map();
  sources.forEach((entry) => {
    if (!entry) return;
    const current = outcomeById.get(entry.id) || null;
    if (entry.outcome === "ok") outcomeById.set(entry.id, "ok");
    else if (entry.outcome === "bad" && current !== "ok") outcomeById.set(entry.id, "bad");
  });
  const items = winner.items.map((item) => {
    if (item.status === "unavailable") return item;
    const outcome = outcomeById.get(item.id) || item.outcome || null;
    if (item.status === "done") return { ...item, outcome };
    if (!doneById.has(item.id)) return { ...item, outcome };
    const source = sources.find((entry) => entry.id === item.id && entry.status === "done");
    return {
      ...item,
      status: "done",
      doneAt: source ? source.doneAt : item.doneAt,
      outcome: outcome || (source ? source.outcome : null),
    };
  });

  return {
    ...winner,
    items,
    total: items.filter((item) => item.status !== "unavailable").length,
    seriesCounted: winner.seriesCounted || loser.seriesCounted,
    celebrated: winner.celebrated || loser.celebrated,
  };
};
