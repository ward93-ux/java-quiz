/* Связка #47: читает прогресс/контент и собирает план и модель карточки.
   Все решения — в чистых модулях (daily-plan, daily-series, daily-plan-state,
   repeat-choice); здесь только адаптеры storage/lecture-state и запуск
   генерации на новый МСК-день. */

import { TOPICS } from "./data.js?v=0.274";
import { EXPLANATION_CODE_EXERCISES } from "./explanation-code-content.js?v=0.274";
import { EXPLANATION_TERMS } from "./explanation-content.js?v=0.274";
import { explanationCodeQuestion } from "./explanation-code-state.js?v=0.274";
import { explanationUnlocked } from "./explanation-state.js?v=0.274";
import { explanationSrsQuestion } from "./explanation-srs-state.js?v=0.274";
import { lectureStates } from "./lecture-state.js?v=0.274";
import {
  applyAvailability,
  buildPlan,
  mskDayKey,
  normalizePlan,
  planTotals,
} from "./daily-plan.js?v=0.274";
import { computeCurrent, dayStatus, recordDay } from "./daily-series.js?v=0.274";
import { planState } from "./daily-plan-state.js?v=0.274";
import {
  dueEntries,
  explanationSrsDue,
  loadExamBest,
  loadExplanationCode,
  loadPlan,
  loadProgress,
  loadSeries,
  savePlan,
  saveSeries,
} from "./storage.js?v=0.274";

export const planContent = () => ({
  terms: EXPLANATION_TERMS,
  topics: TOPICS,
  exercises: EXPLANATION_CODE_EXERCISES,
});

const firstOpenLectureId = (lectures) => {
  const open = lectures.find((lecture) => lecture.unlocked && !lecture.complete);
  return open ? open.id : null;
};

export const planInputs = (now = Date.now(), content = planContent()) => {
  const progress = loadProgress();
  const lectures = lectureStates();
  const code = loadExplanationCode();
  const codeOk = {};
  Object.entries(code.exercises || {}).forEach(([id, record]) => {
    codeOk[id] = Math.max(0, Number(record && record.ok) || 0);
  });

  return {
    termsDue: explanationSrsDue(now).filter((entry) => entry.bucket === "terms"),
    quizDue: dueEntries(now),
    topics: progress.topics,
    lectures,
    currentLectureId: firstOpenLectureId(lectures),
    codeOk,
    explanationUnlocked: explanationUnlocked(loadExamBest()),
    content,
  };
};

/* Rollover: финализировать вчерашний план → новый план на сегодня.
   Возвращает день, который закрылся неполным (для листа «День не засчитан»). */
export const ensureDailyPlan = ({ now = Date.now(), content = planContent() } = {}) => {
  const today = mskDayKey(now);
  let plan = loadPlan();
  let series = loadSeries();
  let missed = null;

  if (plan && plan.day < today) {
    const status = dayStatus(plan);
    const { done, total } = planTotals(plan);
    if (status) {
      series = recordDay(series, plan, now);
      series = saveSeries(series);
      const record = series.days[plan.day];
      if (
        status === "partial" &&
        done > 0 &&
        done < total &&
        record &&
        !record.notified
      ) {
        missed = { day: plan.day, done, total };
      }
    }
    plan = null;
  }

  if (plan && (plan.status === "failed" || planTotals(plan).total === 0)) {
    /* Провал генерации ретраится в тот же день, пока контент не появится. */
    plan = null;
  }

  if (plan) {
    const available = applyAvailability(plan, content);
    if (available !== plan) plan = savePlan(available);
    return { plan, series, missed, today };
  }

  const generated = buildPlan({
    day: today,
    now: Number(now) || 0,
    ...planInputs(now, content),
  });
  plan = savePlan(generated);
  return { plan, series, missed, today };
};

const freeReasonFor = (lectures) => {
  const allComplete = lectures.length > 0 && lectures.every((lecture) => lecture.complete);
  return allComplete ? "всё пройдено" : "мало данных";
};

export const dailyView = ({ now = Date.now() } = {}) => {
  const { plan, series, missed, today } = ensureDailyPlan({ now });
  const termDue = explanationSrsDue(now).filter((entry) => entry.bucket === "terms");
  const questionDue = dueEntries(now);
  const lectures = lectureStates();
  return {
    plan,
    series,
    today,
    missed,
    current: computeCurrent(series.days, today),
    dueTerms: termDue.length,
    dueQuestions: questionDue.length,
    freeReason: freeReasonFor(lectures),
  };
};

export const planCardModel = ({ now = Date.now(), offline = false, syncing = false, error = false } = {}) => {
  const view = dailyView({ now });
  return {
    ...view,
    card: planState({
      plan: view.plan,
      series: view.series,
      today: view.today,
      current: view.current,
      dueTerms: view.dueTerms,
      dueQuestions: view.dueQuestions,
      offline,
      syncing,
      error,
      freeReason: view.freeReason,
    }),
  };
};

/* ---------- экран плана ---------- */

const TOPIC_BY_ID = new Map(TOPICS.map((topic) => [topic.id, topic]));
const EXERCISE_BY_ID = new Map(EXPLANATION_CODE_EXERCISES.map((exercise) => [exercise.id, exercise]));

export const planItemMeta = (item) => {
  if (!item) return "";
  if (item.type === "term") return "термин · Разбор";
  if (item.type === "question") {
    const [topicId] = String(item.ref).split(":");
    const topic = TOPIC_BY_ID.get(topicId);
    return `вопрос · ${topic ? topic.title : topicId}`;
  }
  const exercise = EXERCISE_BY_ID.get(item.ref);
  const setNumber = exercise && exercise.setId ? String(exercise.setId).replace(/\D+/g, "") : "";
  return `код · набор ${setNumber || "1"}`;
};

export const planItemStatus = (item) => {
  if (!item) return "";
  if (item.status === "done") return "готово";
  if (item.status === "unavailable") return "недоступно";
  return "ждёт";
};

export const nextPendingItem = (plan) => {
  if (!plan || !Array.isArray(plan.items)) return null;
  return plan.items.find((item) => item.status === "pending") || null;
};

export const planCodeSetId = (ref) => {
  const exercise = EXERCISE_BY_ID.get(ref);
  return exercise && exercise.setId ? exercise.setId : EXPLANATION_CODE_EXERCISES[0]?.setId || null;
};

export const planItemQuestion = (item) => {
  if (!item) return null;
  if (item.type === "term") return explanationSrsQuestion("terms", item.ref);
  if (item.type === "code") {
    const exercise = EXERCISE_BY_ID.get(item.ref);
    return exercise ? explanationCodeQuestion(exercise, EXPLANATION_CODE_EXERCISES) : null;
  }
  return null;
};

export const planDayForSession = () => {
  const plan = loadPlan();
  return plan ? plan.day : null;
};

export { buildPlan, normalizePlan, planState, computeCurrent, mskDayKey, dayStatus };
