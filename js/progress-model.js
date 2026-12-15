/* Чистая модель экрана «Мой прогресс»: без DOM, без записи в storage.
   Вход — уже прочитанные объекты; `due` приходит числом из экрана (F04). */

import { LESSONS, TOPICS } from "./data.js?v=0.308";
import { PRACTICE_TASKS } from "./practice.js?v=0.308";
import { GOAL_PERCENT } from "./lecture-state.js?v=0.308";
import { dayKey } from "./storage.js?v=0.308";
import { mskDayKey, seriesCalendar } from "./daily-series.js?v=0.308";
import { levelProgress } from "./xp.js?v=0.308";
import { plural } from "./util.js?v=0.308";

const WINDOW_DAYS = 14;
const WEEK_DAYS = 7;
const BAR_MAX_HEIGHT = 34;
const BAR_MIN_HEIGHT = 8;

/* ---------- нормализация входа ---------- */

const asInt = (value, fallback = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(0, Math.trunc(number));
};

const recordOf = (progress, topicId) =>
  progress && progress.topics && Object.prototype.hasOwnProperty.call(progress.topics, topicId)
    ? progress.topics[topicId]
    : null;

const bestOf = (progress, topicId) => {
  const record = recordOf(progress, topicId);
  if (!record) return null;
  const best = Number(record.best);
  if (!Number.isFinite(best)) return null;
  return Math.max(0, Math.min(100, Math.round(best)));
};

const attemptsOf = (progress, topicId) => {
  const record = recordOf(progress, topicId);
  return record ? asInt(record.attempts) : 0;
};

/* ---------- активность ---------- */

const buildDays = (daily, now) => {
  const anchor = new Date(now);
  anchor.setHours(12, 0, 0, 0);
  const source = daily && typeof daily === "object" ? daily : {};

  return Array.from({ length: WINDOW_DAYS }, (_, offset) => {
    const date = new Date(anchor);
    date.setDate(anchor.getDate() - (WINDOW_DAYS - 1 - offset));
    const key = dayKey(date);
    return {
      key,
      label: date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
      count: asInt(source[key]),
    };
  });
};

const sumDays = (days) => days.reduce((sum, day) => sum + day.count, 0);

const sumQuiz = (days, quizDaily) =>
  days.reduce(
    (acc, day) => {
      const record = quizDaily && typeof quizDaily === "object" ? quizDaily[day.key] : null;
      if (!record || typeof record !== "object") return acc;
      const n = asInt(record.n);
      const c = Math.min(asInt(record.c), n);
      return { n: acc.n + n, c: acc.c + c };
    },
    { n: 0, c: 0 }
  );

const accuracyLine = (week, prevWeek) => {
  if (!week.n) return "за неделю: нет ответов";
  const weekAccuracy = Math.round((week.c / week.n) * 100);
  if (!prevWeek.n) return `за неделю ${weekAccuracy}%`;
  const prevAccuracy = Math.round((prevWeek.c / prevWeek.n) * 100);
  const delta = weekAccuracy - prevAccuracy;
  return `за неделю ${weekAccuracy}% (${delta >= 0 ? "+" : ""}${delta})`;
};

const dayAgoLabel = (days) => {
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (!days[index].count) continue;
    const ago = days.length - 1 - index;
    if (ago === 0) return "сегодня";
    if (ago === 1) return "вчера";
    return `${ago} ${plural(ago, "день", "дня", "дней")} назад`;
  }
  return "—";
};

const buildActivity = (daily, quizDaily, now) => {
  const days = buildDays(daily, now);
  const max = Math.max(1, ...days.map((day) => day.count));
  const total = sumDays(days);
  const week = sumDays(days.slice(-WEEK_DAYS));
  const today = days[days.length - 1].count;

  let streak = 0;
  for (let index = days.length - 1; index >= 0; index -= 1) {
    if (!days[index].count) break;
    streak += 1;
  }

  const enriched = days.map((day) => ({
    ...day,
    isOn: day.count > 0,
    height: day.count ? Math.max(BAR_MIN_HEIGHT, Math.round((day.count / max) * BAR_MAX_HEIGHT)) : 0,
  }));

  /* «Серия» больше не про ответы: единственная серия — план (#47 §4.4). */
  const daysWithAnswers = days.filter((day) => day.count > 0).length;

  return {
    days: enriched,
    max,
    total,
    week,
    today,
    streak,
    daysWithAnswers,
    aria: `Активность за 14 дней: ${total} ${plural(total, "ответ", "ответа", "ответов")}, сегодня ${today}`,
  };
};

/* ---------- «Следующие шаги» ---------- */

const buildSteps = (progress, topics = TOPICS) => {
  const weak = topics.filter((topic) => {
    const best = bestOf(progress, topic.id);
    return best === null || best < GOAL_PERCENT;
  });
  const started = weak
    .filter((topic) => recordOf(progress, topic.id))
    .sort((a, b) => bestOf(progress, a.id) - bestOf(progress, b.id));
  const notStarted = weak.filter((topic) => !recordOf(progress, topic.id));

  const steps = [...started, ...notStarted].slice(0, 3).map((topic) => {
    const best = bestOf(progress, topic.id);
    if (best === null) {
      return {
        topicId: topic.id,
        title: topic.title,
        best: null,
        note: `не начато · цель ${GOAL_PERCENT}%`,
        cta: "начать →",
      };
    }
    const gap = Math.max(
      1,
      Math.ceil((topic.questions.length * (GOAL_PERCENT - best)) / 100)
    );
    return {
      topicId: topic.id,
      title: topic.title,
      best,
      note: `${best}% · до цели ${gap} ${plural(gap, "вопрос", "вопроса", "вопросов")}`,
      cta: "тренировать →",
    };
  });

  return { steps, weakCount: weak.length, allPassed: weak.length === 0 };
};

/* ---------- «Темы по лекциям» ---------- */

const topicSrsStats = (srs, topic, now = Date.now()) => {
  let scheduled = 0;
  let due = 0;
  let streakSum = 0;

  (topic.questions || []).forEach((question, index) => {
    const record = srs && srs[`${topic.id}:${index}`];
    if (!record) return;
    scheduled += 1;
    streakSum += Number(record.streak) || 0;
    if (typeof record.due === "number" && record.due <= now) due += 1;
  });

  return { scheduled, due, avgStreak: scheduled ? streakSum / scheduled : 0 };
};

const topicLevel = (best) => {
  if (best === null) return "none";
  if (best < 50) return "low";
  if (best < GOAL_PERCENT) return "warm";
  return "goal";
};

const buildGroups = (progress, srs, now, { lessons = LESSONS, topics: courseTopics = TOPICS } = {}) =>
  lessons.map((lesson) => {
    const topics = courseTopics.filter((topic) => topic.lesson === lesson.id);
    if (!topics.length) return null;

    const rows = topics.map((topic, index) => {
      const best = bestOf(progress, topic.id);
      const attempts = attemptsOf(progress, topic.id);
      const stats = topicSrsStats(srs, topic, now);
      const repeatNote = stats.due
        ? `повторить: ${stats.due}`
        : stats.scheduled
          ? `в повторении: ${stats.scheduled}`
          : "без повторений";

      return {
        topicId: topic.id,
        num: String(index + 1).padStart(2, "0"),
        title: topic.title,
        best,
        level: topicLevel(best),
        meta:
          attempts && best !== null
            ? `${best}% · ${attempts} ${plural(attempts, "попытка", "попытки", "попыток")} · ${repeatNote}`
            : "нажми, чтобы начать",
        right: best === null ? "—" : `${best}%`,
        percent: best === null ? 0 : best,
      };
    });

    const passed = rows.filter((row) => row.best !== null && row.best >= GOAL_PERCENT).length;
    return {
      lessonId: lesson.id,
      title: lesson.title,
      passed,
      total: rows.length,
      right: `${passed} / ${rows.length}`,
      note: `${passed} из ${rows.length} на пороге ${GOAL_PERCENT}%`,
      topics: rows,
    };
  }).filter(Boolean);

/* ---------- баннер ---------- */

/* Человеческая причина вместо технического кода: иначе «Облако недоступно»
   не отличить от «подпись истекла» и от «нет связи». */
const CLOUD_REASON_RULES = [
  [/timeout|deadline/i, "нет ответа от облака"],
  [/http-40[13]|unauthorized|expired|forbidden/i, "облако отклонило подпись"],
  [/http-5\d\d/i, "сбой на сервере облака"],
  [/load failed|failed to fetch|network|offline/i, "нет связи"],
  [/too-large|слишком большой/i, "прогресс больше лимита облака"],
];

const cloudReason = (error) => {
  const text = String(error || "");
  const rule = CLOUD_REASON_RULES.find(([pattern]) => pattern.test(text));
  return rule ? rule[1] : "";
};

/* Техническая деталь для разбора: код ошибки и время, без адресов и данных.
   Нужна, чтобы «нет ответа от облака» отличать от «ответ пришёл поздно». */
const cloudDetail = (error) => {
  const text = String(error || "").trim().replace(/[<>]/g, "");
  if (!text || text.length > 48) return "";
  return text;
};

const DIAG_MAX = 64;

/* Строка диагностики синхронизации (§3.1/§6.10.3): одна фраза ≤64 симв.,
   уже безопасная (числа, фиксированные слова, ASCII-имена секций). */
const cloudDiag = (value) => {
  const text = typeof value === "string" ? value.trim().replace(/[<>]/g, "") : "";
  if (!text) return "";
  return text.length > DIAG_MAX ? `${text.slice(0, DIAG_MAX - 1)}…` : text;
};

const buildBanner = (cloud) => {
  const config = cloud || {};
  if (config.online === false) return null;
  if (!config.telegram || !config.error) return null;
  const reason = cloudReason(config.error);
  const detail = cloudDetail(config.error);
  const diag = cloudDiag(config.diag);
  return {
    kind: "cloud",
    title: "Облако недоступно",
    text: `Прогресс сохранён на устройстве. Синхронизируем позже.${
      reason ? ` Причина: ${reason}` : ""
    }${detail ? ` (${detail})` : ""}.${diag ? ` ${diag}` : ""}`,
  };
};

/* ---------- серия плана и уровень (#47) ---------- */

const todayLine = (series, plan, today) => {
  const record = series && series.days ? series.days[today] : null;
  if (record) {
    if (record.status === "done") return `Сегодня: ${record.done} из ${record.total}`;
    if (record.status === "partial") {
      return `Сегодня: ${record.done} из ${record.total} — день не засчитан`;
    }
    if (record.status === "missed") return `Сегодня: 0 из ${record.total} — день не засчитан`;
    return "Сегодня: плана нет";
  }
  if (plan && plan.day === today) {
    const items = Array.isArray(plan.items) ? plan.items.filter((item) => item.status !== "unavailable") : [];
    const done = items.filter((item) => item.status === "done").length;
    if (!items.length) return "Сегодня: плана нет";
    if (done === items.length) return `Сегодня: ${done} из ${items.length}`;
    return `Сегодня: ${done} из ${items.length} — день не засчитан`;
  }
  return "Сегодня: плана нет";
};

const buildSeries = ({ series = null, plan = null, today }) => {
  const calendar = seriesCalendar(series, today, 14);
  const legend = [
    { key: "done", mark: "✓", label: "план" },
    { key: "partial", mark: "·", label: "часть" },
    { key: "missed", mark: "", label: "пропуск" },
    { key: "neutral", mark: "—", label: "без плана" },
  ];
  return {
    ...calendar,
    todayText: todayLine(series, plan, today),
    legend,
    hasData: calendar.empty === false,
  };
};

const levelLine = (xp) => {
  const progress = levelProgress(xp);
  return {
    xp: progress.xp,
    level: progress.level,
    text: `До уровня ${progress.level + 1}: ${progress.toNext} XP`,
    aria: `Уровень ${progress.level}, до следующего ${progress.toNext} XP`,
  };
};

/* ---------- сборка модели ---------- */

const buildProgressModel = ({
  progress = {},
  srs = {},
  practice = {},
  daily = {},
  quizDaily = {},
  due = 0,
  now = Date.now(),
  plan = null,
  series = null,
  xp = 0,
  cloud = { telegram: false, error: "", online: true },
  lessons = LESSONS,
  topics = TOPICS,
  practiceTasks = PRACTICE_TASKS,
} = {}) => {
  const attempts = asInt(progress.attempts);
  const correct = Math.min(asInt(progress.correct), attempts);
  const solved = practiceTasks.filter((task) => practice && practice[task.id]?.solved).length;
  const dueTotal = asInt(due);

  const activity = buildActivity(daily, quizDaily, now);
  const ourSeries = buildSeries({ series, plan, today: mskDayKey(now) });
  const xpLine = levelLine(xp);
  const quizWeek = sumQuiz(activity.days.slice(-WEEK_DAYS), quizDaily);
  const quizPrevWeek = sumQuiz(activity.days.slice(0, WEEK_DAYS), quizDaily);
  const { steps, weakCount, allPassed } = buildSteps(progress, topics);
  const examRecord = recordOf(progress, "exam");
  const examBest = examRecord && Number.isFinite(Number(examRecord.best)) ? Number(examRecord.best) : null;

  return {
    empty: attempts === 0 && solved === 0 && dueTotal === 0,
    head: { meta: dayAgoLabel(activity.days) },
    summary: {
      accuracy: attempts ? `${Math.round((correct / attempts) * 100)}%` : "—",
      accuracyLine: accuracyLine(quizWeek, quizPrevWeek),
      attempts,
      attemptsLabel: plural(attempts, "ответ", "ответа", "ответов"),
      tasks: { solved, total: practiceTasks.length },
      due: dueTotal,
    },
    activity,
    series: ourSeries,
    xp: xpLine,
    steps,
    weakCount,
    allPassed,
    groups: buildGroups(progress, srs, now, { lessons, topics }),
    more: { examBest },
    banner: buildBanner(cloud),
  };
};

export {
  buildProgressModel,
  topicSrsStats,
  buildActivity as activityWindow,
  buildSteps,
  buildGroups,
  buildBanner,
};
