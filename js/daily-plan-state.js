/* Состояния карточки дня (#47): 3 plan + 3 fallback + наложения O1/O2 +
   переходы T1–T4. Чистая модель без DOM и storage: всё приходит аргументами. */

import { isPlanComplete, planComposition, planTotals } from "./daily-plan.js?v=0.314";
import { planOutcomeStats } from "./plan-run.js?v=0.314";
import { computeCurrent, dayLabel } from "./daily-series.js?v=0.314";
import { fallbackMode, leftovers, repeatRowModel } from "./repeat-choice.js?v=0.314";
import { plural } from "./util.js?v=0.314";

export const PLAN_CARD_STATES = [
  "plan-idle",
  "plan-active",
  "plan-complete",
  "review-questions",
  "review-terms",
  "free",
];

const count = (value) => Math.max(0, Math.trunc(Number(value) || 0));

const journalSize = (series) => (series && series.days ? Object.keys(series.days).length : 0);

const pluralMinutes = (n) => plural(n, "минуту", "минуты", "минут");
const pluralPoints = (n) => plural(n, "пункт", "пункта", "пунктов");
const pluralDays = (n) => plural(n, "день", "дня", "дней");

const planCard = ({ plan, series, today, current, extra }) => {
  const { total, done, pending } = planTotals(plan);
  const complete = isPlanComplete(plan);
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  const journal = journalSize(series);
  const seriesState = current > 0 ? "active" : journal > 0 ? "broken" : "none";
  const state = complete ? "plan-complete" : done > 0 ? "plan-active" : "plan-idle";
  const seriesText =
    current > 0 ? `серия ${current} ${pluralDays(current)}` : "серия —";

  const base = {
    mode: "plan",
    state,
    overlay: complete && extra ? "complete-extra" : null,
    kicker: `План · ${dayLabel(today)} · МСК`,
    title: "План на сегодня",
    count: `${done} из ${total}`,
    total,
    done,
    need: total,
    pending,
    percent,
    composition: planComposition(plan),
    meter: { value: percent },
    seriesText,
    seriesState,
    series: current,
    note: null,
    banner: null,
    extra: complete ? extra : null,
    primary: null,
    secondary: null,
    link: null,
  };

  if (complete) {
    /* #128 (правка владельца): карточка выполненного плана не ведёт в итог.
       Итог открывается только сразу после сессии; здесь — факт и повтор. */
    const stats = planOutcomeStats(plan);
    return {
      ...base,
      meta: stats.known > 0
        ? `${done} из ${total} · верно ${stats.ok} · ошибки ${stats.bad}`
        : `${done} из ${total}`,
      remaining: null,
      banner: "✓ План выполнен",
      extra,
      primary: null,
      secondary: null,
      aria: `План на сегодня: ${done} из ${total}, выполнен`,
    };
  }

  return {
    ...base,
    meta: null,
    remaining: `осталось ${pending} ${pluralPoints(pending)}`,
    note:
      state === "plan-idle" && current === 0 && journal > 0
        ? "Серия прервана — закрой весь план"
        : null,
    primary:
      state === "plan-idle"
        ? { label: `Начать ${total} ${pluralMinutes(total)}`, action: "plan-start" }
        : { label: "Продолжить", action: "plan-start" },
    aria: `План на сегодня: ${done} из ${total}`,
  };
};

const reviewCard = (mode, { dueTerms, dueQuestions, today }) => {
  const questions = count(dueQuestions);
  const terms = count(dueTerms);
  const isQuestions = mode === "review-questions";
  const amount = isQuestions ? questions : terms;
  const label = isQuestions ? plural(amount, "вопрос", "вопроса", "вопросов") : plural(amount, "термин", "термина", "терминов");

  return {
    mode,
    state: mode,
    overlay: null,
    kicker: `Повторение · ${dayLabel(today)} · МСК`,
    title: "Повторить",
    count: `${amount} ${label}`,
    total: amount,
    done: 0,
    need: amount,
    pending: amount,
    percent: 0,
    composition: null,
    meter: null,
    meta: `Пора повторить: ${amount} ${label}. Интервалы 1 → 3 → 7 → 21 день.`,
    seriesText: null,
    seriesState: "none",
    series: 0,
    note: null,
    banner: null,
    extra: null,
    primary: { label: "Повторить", action: isQuestions ? "plan-review-questions" : "plan-review-terms" },
    secondary:
      isQuestions && terms > 0
        ? { label: `Термины · ${terms}`, action: "plan-review-terms" }
        : null,
    link: null,
    aria: `Повторить ${amount} ${label}`,
  };
};

const freeCard = ({ freeReason }) => ({
  mode: "free",
  state: "free",
  overlay: null,
  kicker: null,
  title: "Свободный день",
  count: "",
  total: 0,
  done: 0,
  need: 0,
  pending: 0,
  percent: 0,
  composition: null,
  meter: null,
  meta: null,
  seriesText: null,
  seriesState: "none",
  series: 0,
  note: null,
  banner: null,
  extra: null,
  primary: null,
  secondary: null,
  link: { label: "Прогресс", action: "nav-progress" },
  reason: freeReason,
  aria: `Свободный день: ${freeReason}`,
});

export const planState = ({
  plan = null,
  series = null,
  today,
  current = null,
  dueTerms = 0,
  dueQuestions = 0,
  loading = false,
  syncing = false,
  error = false,
  rollover = false,
  offline = false,
  freeReason = "мало данных",
} = {}) => {
  if (loading) {
    return {
      mode: "loading",
      state: "loading",
      offline: Boolean(offline),
      syncing: false,
      error: false,
      rollover: false,
      visible: true,
      skeleton: true,
      aria: "План на сегодня загружается",
    };
  }

  const seriesCurrent =
    current === null || current === undefined
      ? computeCurrent(series && series.days, today)
      : Math.max(0, Math.trunc(Number(current) || 0));
  const left = leftovers({ dueTerms, dueQuestions });

  let model;
  if (plan && planTotals(plan).total > 0) {
    model = planCard({ plan, series, today, current: seriesCurrent, extra: repeatRowModel(left) });
  } else {
    const mode = fallbackMode({ dueTerms, dueQuestions });
    model =
      mode === "free"
        ? freeCard({ freeReason })
        : reviewCard(mode, { dueTerms, dueQuestions, today });
  }

  return {
    ...model,
    offline: Boolean(offline),
    syncing: Boolean(syncing),
    error: Boolean(error),
    rollover: Boolean(rollover),
    visible: model.mode !== "free",
    leftovers: left,
  };
};
